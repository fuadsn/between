import { edgeAt, FAN_START, layOut } from "./threads.js";

// All the arcs pass through both poles. One number (the horizontal position of
// the circle's center) identifies each arc. Sum their light once, then look up
// the interval crossing each pixel. This avoids stroking 6,345 paths per frame.
const SAMPLES = 8192;
const MID = 3 * SAMPLES; // The fan keeps the centers within three half-chords.
const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

/** Add the points marking notes that end in Needs More Ratings. */
function points(image, gone, fan, stray, scale, cx, cy, half, clearance, fade) {
  const { width, height, data } = image;
  for (let i = 0; i < gone.length; i += 4) {
    const phi = FAN_START + (fan - FAN_START) * gone[i];
    const radius = half / Math.sin(phi);
    const end = (.13 + .37 * gone[i + 2]) * stray;
    const q = phi * (2 * end - 1);
    const y = cy + radius * Math.sin(q);
    const dx = radius * (Math.cos(q) - Math.cos(phi));
    const c = clearance(y);
    const x = cx + (dx < 2 * c ? c + dx * dx / (4 * c) : dx);
    const power = 255 * (.35 + .65 * gone[i + 1]) * fade(y) * stray * stray;
    const size = scale * (.85 + .85 * gone[i + 1] ** 2);
    for (let row = Math.max(0, Math.floor(y - size - .5)); row < Math.min(height, y + size + .5); row++) {
      for (let col = Math.max(0, Math.floor(x - size - .5)); col < Math.min(width, x + size + .5); col++) {
        const value = power * smooth(size + .5 - Math.hypot(col + .5 - x, row + .5 - y));
        if (value <= 0) continue;
        const j = (row * width + col) * 4;
        data[j] += value * .66;
        data[j + 1] += value * .79;
        data[j + 2] += value;
        data[j + 3] = 255;
      }
    }
  }
}

/** Create a frame painter, or return null if the browser can't draw. */
export function createThreads(canvas, data) {
  const context = canvas.getContext("2d");
  if (!context) return null;
  const [taut, returned, gone] = layOut(data);
  const light = new Float32Array(2 * MID + 1);
  let image;
  // Return true if a finer pass would help at rest.
  return ({ width, height, poles, fan, lift, stray, opening, ringing, outline, focus, day }, fine = false) => {
    // Keep scrolling affordable, including on phones with three device pixels
    // per CSS pixel. Once still, use a larger budget for the finest threads.
    const area = width * height;
    if (!area) return false;
    const full = Math.min(2, devicePixelRatio || 1, Math.sqrt(3_200_000 / area));
    const ratio = fine ? full : Math.min(1.4, full, Math.sqrt(1_350_000 / area));
    const gain = 1.05 * ratio * (1 + .35 * smooth((width - 700) / 800));
    if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio);
    if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio);
    const w = canvas.width, h = canvas.height, scale = w / width;
    const cx = poles.x * scale, top = poles.first * scale, bottom = poles.last * scale;
    const cy = (top + bottom) / 2, half = (bottom - top) / 2;
    if (half <= 0 || (lift < .001 && !opening.some(x => x > .001) && stray < .001)) {
      context.clearRect(0, 0, w, h);
      return false; // All threads coincide with the vertical line drawn by CSS.
    }
    const fade = y => (.1 + .9 * smooth((y / top - .18) / .7)) * smooth((1 - y / h) / .14);
    const clearance = y => scale * edgeAt(outline, y / h);

    // Accumulate subpixel weights, including every note in the selected group.
    light.fill(0);
    const crowd = .22 + .68 * smooth((width - 400) / 1000);
    function add(rows) {
      for (let i = 0; i < rows.length; i += 4) {
        const band = rows[i + 3];
        const open = Math.min(1, Math.max(lift, opening[band]));
        if (open < .001) continue;
        const wave = ringing[band] * (.3 + .7 * rows[i + 1]) * scale / half;
        const phi = FAN_START + (fan - FAN_START) * rows[i] * (.58 + .42 * open) + wave;
        const bin = MID - SAMPLES / Math.tan(Math.min(fan, Math.max(FAN_START, phi)));
        const random = rows[i + 2] ** 4;
        const alpha = rows === taut ? (.012 + .078 * random) * crowd * lift
          : (.05 + .22 * random) * open * (1 + focus * (band === day ? 1.6 : -.7))
            * (1 - .66 * stray) * (1 - lift * (1 - .4 * crowd));
        const at = Math.floor(bin);
        light[at] += alpha * (1 + at - bin);
        light[at + 1] += alpha * (bin - at);
      }
    }
    add(returned);
    if (lift > .001) add(taut);
    for (let i = 1; i < light.length; i++) light[i] += light[i - 1];

    if (image?.width !== w || image.height !== h) image = context.createImageData(w, h);
    const pixels = image.data;
    pixels.fill(0);
    const size = SAMPLES / (2 * half);
    const inside = -half / Math.tan(FAN_START), outside = -half / Math.tan(fan);
    for (let row = 0; row < h; row++) {
      const y = row + .5, dy = y - cy, edge = clearance(y);
      const derivative = clearance(y + .5) - clearance(y - .5);
      const strength = fade(y) * gain * (219 - 73 * lift);
      const level = dy * dy - half * half;
      // Only shade the span between the innermost and outermost circles.
      if (level > outside * outside) continue;
      const bendX = x => x < 2 * edge ? edge + x * x / (4 * edge) : x;
      const reach = Math.sqrt(outside * outside - level);
      const from = bendX(level > 0 ? outside - reach : inside + Math.sqrt(inside * inside - level));
      const to = Math.min(w, Math.ceil(cx + bendX(outside + reach) + 2));
      const tint = smooth(.5 + dy / (1.25 * half));
      const red = (1 - tint) * .79, green = .57 - tint * .19, blue = tint * .81;
      const soft = Math.sqrt(1 + derivative * derivative);
      for (let col = Math.floor(cx + from); col < to; col++) {
        const dx = col + .5 - cx;
        if (dx <= edge) continue;
        const bend = dx < 2 * edge;
        const x = bend ? 2 * Math.sqrt(edge * (dx - edge)) : dx;
        // Undo the bend, then solve (x - center)² + dy² = half² + center².
        const offset = level / x;
        const bin = MID + size * (x + offset);
        if (bin < 0 || bin > 2 * MID) continue;
        // Use the gradient of the center coordinate as the pixel's footprint.
        // A narrow bright core and a wider halo soften diagonal lines.
        const slope = 1 - offset / x;
        const rx = bend ? slope * 2 * edge / x : slope;
        const ry = 2 / x * (dy + (bend ? slope * derivative * (dx - 2 * edge) : 0));
        const range = size * Math.sqrt(rx * rx + ry * ry);
        const outer = range * .85, inner = range * .285;
        const a = light[Math.min(2 * MID, Math.floor(bin + outer))] - light[Math.max(0, Math.floor(bin - outer))];
        const b = light[Math.min(2 * MID, Math.floor(bin + inner))] - light[Math.max(0, Math.floor(bin - inner))];
        const power = (.4 * a + .6 * b) * strength;
        if (power < .8) continue;
        const far = (1 - lift) * smooth(dx / (.84 * half));
        const index = (row * w + col) * 4;
        pixels[index] = power * (1 - red * far);
        pixels[index + 1] = power * (1 - green * far);
        pixels[index + 2] = power * (1 - blue * far);
        pixels[index + 3] = 255 * Math.min(1, (dx - from) / (bend ? soft : 1) + .42);
      }
    }
    if (stray > .001) points(image, gone, fan, stray, scale, cx, cy, half, clearance, fade);
    context.putImageData(image, 0, 0);
    return ratio < full * .93;
  };
}
