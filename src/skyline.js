import { random } from "./threads.js";
import { number, percent } from "./months.js";

// One arch per month, as tall as the share of its notes that left Helpful and
// came back. The canvas is a picture of the month table, and a second way to
// use the month menu below it.
const get = id => document.getElementById(id);
const HEADROOM = 6;

function paint(canvas, months, highest) {
  const { width, height } = canvas;
  const context = canvas.getContext("2d");
  const next = random(11);
  const scale = Math.min(2, devicePixelRatio || 1);
  const cell = width / months.length, foot = height - scale;
  const notesPerThread = width / scale > 700 ? 8 : 18;
  context.clearRect(0, 0, width, height);
  context.globalCompositeOperation = "lighter";
  context.lineWidth = .7 * scale;
  months.forEach(({ laterChange, bothHelpful }, i) => {
    const middle = cell * (i + .5), half = cell * .465;
    const tall = laterChange / bothHelpful / highest * (foot - HEADROOM * scale);
    const color = context.createLinearGradient(middle - half, 0, middle + half, 0);
    [[0, "#fff"], [.12, "#6e96ff"], [.42, "#3b75ff"], [.58, "#ff9e33"], [.88, "#ffc882"], [1, "#fff"]]
      .forEach(stop => color.addColorStop(...stop));
    context.strokeStyle = color;
    const arch = (h, alpha) => {
      context.globalAlpha = alpha;
      context.beginPath();
      context.ellipse(middle, foot, half, h, 0, Math.PI, 0);
      context.stroke();
    };
    for (let n = laterChange / notesPerThread; n > 0; n--) arch(tall * (.06 + .94 * next() ** .8), .05 + .4 * next() ** 4);
    arch(tall, .9);
  });
}

/**
 * @param {{month: string, bothHelpful: number, laterChange: number}[]} months
 * @param {{name: (month: string) => string, pick: (month: string) => void}} options
 */
export function bindSkyline(months, { name, pick }) {
  const box = get("skyline");
  const control = get("arch");
  const canvas = box.querySelector("canvas");
  const label = box.querySelector(".peek");
  const rates = months.map(m => m.laterChange / m.bothHelpful);
  const highest = Math.max(...rates);
  const peak = rates.indexOf(highest);
  const art = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context || !art.getContext("2d")) return null;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let selected = 0, pointed = -1, active, frame, began = 0, seen = false;
  const shareOf = m => percent(m.laterChange, m.bothHelpful);
  const countOf = m => `${number(m.laterChange)} of ${number(m.bothHelpful)}`;
  const center = i => (i + .5) / months.length;
  // Keep the fixed high point tied to the headline while the reader
  // moves the white marker. Both follow the canvas's actual scale.
  box.style.setProperty("--peak", center(peak));
  box.style.setProperty("--headroom", `${HEADROOM}px`);
  box.querySelector(".arch-peak span").textContent = `${name(months[peak].month)} · ${shareOf(months[peak])}`;

  function draw(now) {
    frame = 0;
    const { width, height } = canvas, cell = width / months.length;
    context.clearRect(0, 0, width, height);
    if (!seen || !width || !height) return;
    let growing = false;
    months.forEach((_, i) => {
      const t = reduced.matches ? 1 : Math.min(1, Math.max(0, (now - began - i * 24) / 800));
      const grown = 1 - (1 - t) ** 4;
      growing ||= t < 1;
      if (!grown) return;
      context.globalAlpha = pointed < 0 || pointed === i ? 1 : .34;
      context.drawImage(art, cell * i, 0, cell, height, cell * i, height * (1 - grown), cell, height * grown);
    });
    box.toggleAttribute("data-ready", !growing);
    if (growing) refresh();
  }
  function refresh() {
    if (!box.hidden) frame ||= requestAnimationFrame(draw);
  }
  function describe() {
    const i = pointed < 0 ? selected : pointed;
    const row = months[i];
    const share = document.createElement("b");
    share.textContent = shareOf(row);
    label.replaceChildren(`${name(row.month)} `, share);
    const preview = i !== selected;
    get("arch-mode").textContent = preview ? "Preview" : "Selected";
    get("arch-count").textContent = countOf(row);
    box.toggleAttribute("data-preview", preview);
    box.toggleAttribute("data-peak", i === peak);
    box.style.setProperty("--at", center(i));
    box.style.setProperty("--level", rates[i] / highest);
    refresh();
  }
  function point(event) {
    if (!event.isPrimary) return;
    const { left, width, top, bottom } = canvas.getBoundingClientRect();
    const i = Math.floor((event.clientX - left) / width * months.length);
    const next = i >= 0 && i < months.length && event.clientY >= top && event.clientY <= bottom ? i : -1;
    if (next === pointed) return;
    pointed = next;
    describe();
  }
  function release() {
    active = undefined;
    if (pointed < 0) return;
    pointed = -1;
    describe();
  }

  // The range is the keyboard and assistive-technology equivalent of the
  // canvas. Hover previews never change its value; release commits a pick.
  control.max = months.length - 1;
  control.onfocus = release;
  control.onkeydown = event => {
    release();
    if (event.key === "Enter" && !event.repeat) {
      event.preventDefault();
      get("arch-days").click();
    }
  };
  control.oninput = () => pick(months[control.valueAsNumber].month);
  canvas.onpointermove = point;
  canvas.onpointerdown = event => {
    if (!event.isPrimary || event.button) return;
    active = event.pointerId;
    point(event);
  };
  canvas.onpointerleave = canvas.onpointercancel = event => {
    if (event.isPrimary) release();
  };
  canvas.onpointerup = event => {
    if (event.pointerId !== active || event.button) return;
    point(event);
    const choice = months[pointed];
    release();
    if (choice) pick(choice.month);
  };
  function resize() {
    if (!seen || box.hidden) return;
    const scale = Math.min(2, devicePixelRatio || 1);
    const width = Math.round(canvas.clientWidth * scale), height = Math.round(canvas.clientHeight * scale);
    if (art.width === width && art.height === height) return;
    canvas.width = art.width = width;
    canvas.height = art.height = height;
    if (!art.width || !art.height) return;
    paint(art, months, highest);
    // Resizing clears the bitmap. Repaint before the browser composites it.
    cancelAnimationFrame(frame);
    draw(performance.now());
  }
  // The cached artwork and the visible canvas can lose their pixels separately.
  // Rebuild both from the data once they are ready, even at the same size.
  const lost = new Set();
  for (const surface of [art, canvas]) {
    surface.addEventListener("contextlost", () => {
      lost.add(surface);
      box.hidden = true;
      cancelAnimationFrame(frame);
      frame = 0;
      release();
    });
    surface.addEventListener("contextrestored", () => {
      lost.delete(surface);
      if (lost.size) return;
      box.hidden = false;
      art.width = 0;
      resize();
    });
  }
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry], observer) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    seen = true;
    began = performance.now();
    resize();
  }, { rootMargin: "80px" }).observe(canvas);

  return {
    select(month) {
      selected = months.findIndex(m => m.month === month);
      control.value = selected;
      control.setAttribute("aria-valuetext", `${name(month)}, ${shareOf(months[selected])} with a later change, ${countOf(months[selected])}`);
      pointed = -1;
      describe();
    },
  };
}
