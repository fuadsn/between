import { compareHistories, fieldValue, labels, status, traceSegments, trips } from "./comparison.js";

const W = 1600, H = 1000, LEFT = 72, RIGHT = W - LEFT;
const WHITE = "#fff", BLUE = "#86a9ff", GOLD = "#ffbd6b", RED = "#ff8f86";
const MUTED = "#bdc3d0", LINE = "#353944", PANEL = "#0e1016";
const sans = (size, weight = 500) => `${weight} ${size}px Schibsted, "Helvetica Neue", sans-serif`;
const mono = size => `500 ${size}px Plex, monospace`;

function pen(ctx) {
  function write(text, x, y, font, color = WHITE, align = "left", tracking = 0) {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.letterSpacing = `${tracking}px`;
    ctx.wordSpacing = `${Math.max(0, -tracking * 1.65)}px`;
    ctx.fillText(text, x, y);
  }
  function wrap(text, x, y, width, font, leading) {
    ctx.font = font;
    ctx.letterSpacing = "0px";
    ctx.wordSpacing = "0px";
    let line = "";
    for (const word of text.split(" ")) {
      if (line && ctx.measureText(`${line} ${word}`).width > width) {
        write(line, x, y, font, MUTED);
        y += leading;
        line = word;
      } else line = line ? `${line} ${word}` : word;
    }
    write(line, x, y, font, MUTED);
  }
  function rule(x, y, end) {
    ctx.fillStyle = LINE;
    ctx.fillRect(x, y, end - x, 1.5);
  }
  return { write, wrap, rule };
}

/** Scale the lab's curves to the image, keeping the weight of the lines constant. */
function history(ctx, { write, rule }, name, trace, steps, top) {
  const left = 248, right = 818, cell = (right - left) / trace.length;
  const x = i => left + i * cell, y = level => top + 18 + level * 54;
  write(`History ${name}`, LEFT, top, sans(26, 700), WHITE, "left", -.8);
  write(trips(steps.length), right, top, sans(26, 750), GOLD, "right", -.8);
  Object.values(status).forEach((label, i) => {
    write(label, LEFT, y(i + .5) + 6, sans(17), MUTED, "left", -.3);
    rule(left, y(i + .5), right);
  });
  const segments = traceSegments(trace, steps);
  for (const { x0, y0, x1, y1, midpoint, kind } of segments) {
    ctx.beginPath();
    ctx.moveTo(x(x0), y(y0));
    ctx.bezierCurveTo(x(midpoint), y(y0), x(midpoint), y(y1), x(x1), y(y1));
    ctx.lineWidth = 4;
    ctx.setLineDash(kind === "before" ? [3, 6] : []);
    ctx.strokeStyle = { on: WHITE, out: BLUE, back: GOLD, before: MUTED }[kind];
    ctx.stroke();
  }
  ctx.setLineDash([]);
  for (const { to, x1, y1, kind } of segments) {
    const cx = x(x1), cy = y(y1);
    const color = { H: kind === "back" ? GOLD : WHITE, R: BLUE, N: RED }[to];
    ctx.fillStyle = to === "H" ? color : "#000";
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 20, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
    if (to === "N" || kind === "back") {
      ctx.beginPath();
      ctx.arc(cx, cy, 16, 0, 2 * Math.PI);
      ctx.strokeStyle = to === "N" ? RED : "#000";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    write(to, cx, cy + 7, sans(20, 750), to === "H" ? "#000" : color, "center");
    write(x1 + .5, cx, top + 198, mono(15), MUTED, "center");
  }
}

function fields(ctx, { write, wrap, rule }, tale) {
  const left = 918, right = RIGHT - 38, middle = right - 190;
  ctx.fillStyle = PANEL;
  ctx.beginPath();
  ctx.roundRect(left - 38, 150, RIGHT - left + 38, 730, 28);
  ctx.fill();
  write("What the file saves", left, 212, sans(24, 650), WHITE, "left", -.7);
  write(tale.verdict, left, 277, sans(47, 820), tale.changed.length ? RED : WHITE, "left", -1.8);
  wrap(tale.detail, left, 319, right - left, sans(20), 28);
  write("A", middle, 405, mono(17), MUTED, "right");
  write("B", right, 405, mono(17), MUTED, "right");
  Object.keys(labels).forEach((key, i) => {
    const top = 420 + i * 48, changed = tale.changed.includes(key);
    const color = changed ? RED : WHITE;
    rule(left, top, right);
    if (changed) {
      ctx.fillStyle = color;
      ctx.fillRect(left - 16, top + 8, 3, 32);
    }
    write(labels[key], left, top + 31, sans(19, changed ? 650 : 500), changed ? color : MUTED, "left", -.3);
    write(fieldValue(tale.first[key]), middle, top + 31, sans(18, 620), color, "right", -.4);
    write(fieldValue(tale.second[key]), right, top + 31, sans(18, 620), color, "right", -.4);
  });
  rule(left, 756, right);
  wrap("First and latest decisions skip Needs More Ratings. A dash means there’s no entry.", left, 806, right - left, sans(18), 25);
}

/** Save the selected pair, with its own share link, independently of screen size. */
export async function comparisonPrint(a, b) {
  const tale = compareHistories(a, b);
  const fonts = [sans(20), sans(80, 850), mono(17)];
  await Promise.all(fonts.map(font => document.fonts.load(font))).catch(() => {});
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  const tools = pen(ctx), { write, rule } = tools;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.translate(LEFT, 50);
  const gradient = ctx.createLinearGradient(0, 4, 0, 28);
  gradient.addColorStop(.2, BLUE);
  gradient.addColorStop(.8, GOLD);
  ctx.strokeStyle = gradient;
  ctx.lineWidth = 3;
  ctx.stroke(new Path2D("M5 4.5A11.9 11.9 0 1 1 5 27.5"));
  ctx.strokeStyle = ctx.fillStyle = WHITE;
  ctx.fillRect(3.5, 5, 3, 22);
  for (const y of [4.5, 27.5]) {
    ctx.beginPath();
    ctx.arc(5, y, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  write("Between", LEFT + 33, 78, sans(32, 800), WHITE, "left", -1.9);
  write("X’s Community Notes  /  History lab", RIGHT, 76, sans(23, 600), MUTED, "right", -.6);
  rule(LEFT, 114, RIGHT);

  let size = 84;
  ctx.font = sans(size, 850);
  ctx.letterSpacing = `${-size * .037}px`;
  ctx.wordSpacing = `${size * .037 * 1.65}px`;
  const longest = Math.max(...tale.head.map(line => ctx.measureText(line).width));
  size = Math.floor(size * Math.min(1, 742 / longest));
  tale.head.forEach((line, i) =>
    write(line, LEFT - 3, 219 + i * 88, sans(size, 850), i ? GOLD : WHITE, "left", -size * .037));
  const histories = a === b ? "One invented history" : "Two invented histories, each";
  write(`${histories} with ${a.length} scoring ${a.length === 1 ? "run" : "runs"}.`, LEFT, 360, sans(22), MUTED);
  write("Gold circles mark returns to Helpful.", LEFT, 393, sans(22), MUTED);

  history(ctx, tools, "A", a, tale.steps[0], 456);
  history(ctx, tools, "B", b, tale.steps[1], 704);
  fields(ctx, tools, tale);
  rule(LEFT, 927, RIGHT);
  write("Independent research by Fuad · No affiliation with X", LEFT, 971, sans(19), MUTED);
  write(`fuadsn.github.io/between/#lab/${a}/${b}`, RIGHT, 970, mono(18), WHITE, "right");
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("PNG export failed")), "image/png");
  });
}
