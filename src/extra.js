import { example, experiment, inspect, perEnding, side, total, traceAt } from "./fields.js";
import { status, trips } from "./comparison.js";
import { returnSteps } from "./history.js";
import { writeLink } from "./link.js";
import { number } from "./months.js";

// The larger dots mark histories that still allow different return counts.
export function drawDots(ctx, marks, left, top, pitch) {
  ctx.save();
  ctx.translate(left, top);
  ctx.scale(pitch, pitch);
  for (const open of [0, 1]) {
    const radius = open ? .42 : .285;
    ctx.fillStyle = open ? "#ffbd6b" : "#8193b7";
    ctx.beginPath();
    for (let i = 0; i < marks.length; i++) {
      if (marks[i] !== open) continue;
      const x = i % side + .5, y = Math.floor(i / side) + .5;
      ctx.moveTo(x + radius, y);
      ctx.arc(x, y, radius, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  ctx.restore();
}

// Below about two physical pixels per step, downsampling circles creates
// false bands across the chart. Give each history one pixel instead.
function pixels(ctx, marks) {
  const image = ctx.createImageData(side, side);
  const gold = [244, 177, 93, 255], blue = [77, 97, 138, 255];
  marks.forEach((open, i) => image.data.set(open ? gold : blue, i * 4));
  ctx.putImageData(image, 0, 0);
}

const spoken = trace => [...trace].map(c => status[c]).join(", ");
const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -side, ArrowDown: side, PageUp: -perEnding, PageDown: perEnding };
const inRange = index => index >= 0 && index < total;

function sample({ trace, label, steps }) {
  const row = document.createElement("p");
  const name = document.createElement("span");
  const code = document.createElement("code");
  const count = document.createElement("strong");
  name.textContent = label;
  const scores = document.createElement("span");
  scores.className = "visually-hidden";
  scores.textContent = spoken(trace);
  code.setAttribute("aria-hidden", "true");
  [...trace].forEach((letter, j) => {
    if (!steps.includes(j + 1)) code.append(letter);
    else {
      const mark = document.createElement("b");
      mark.textContent = letter;
      code.append(mark);
    }
  });
  count.textContent = trips(steps.length);
  row.append(name, scores, code, count);
  return row;
}

// The example opens as A. Compare it with the inspected dot, or with a
// different match if the dot itself is the only example of that count.
function showGroups({ a, b, fits, distribution }) {
  const list = document.getElementById("match-groups");
  list.parentElement.hidden = fits === 1;
  if (fits === 1) return list.replaceChildren();
  document.getElementById("matches-heading").textContent = `${number(fits)} histories match A`;
  list.replaceChildren(...distribution.map(({ returns, count, example }) => {
    const row = document.createElement("li");
    const link = document.createElement("a");
    const quantity = count === 1 ? "1 history" : `${number(count)} histories`;
    link.href = writeLink({ section: "lab", a: example, b: example === a ? b : a });
    link.style.setProperty("--share", `${100 * count / fits}%`);
    link.setAttribute("aria-description", "Replay an example as History A in the lab.");
    link.innerHTML = `<b>${trips(returns)}</b> <i></i> <span>${quantity}</span><svg class="up" aria-hidden="true"><use href="#arrow"/></svg>`;
    row.append(link);
    return row;
  }));
}

export function bindExtra(edited) {
  const panel = document.getElementById("extra");
  const options = document.getElementById("extra-options");
  const cursor = document.getElementById("dot-index");
  const link = document.getElementById("extra-play");
  const reset = document.getElementById("extra-reset");
  const four = document.getElementById("extra-four");
  const controls = [...panel.querySelectorAll("[data-move]")];
  const canvases = [...panel.querySelectorAll("canvas")];
  const state = () => ({ field: options.querySelector(":checked").value, trace: choice?.a });
  const cache = new Map();
  const painted = new WeakMap();
  let current, choice;

  function select(trace) {
    choice = inspect(current.field, trace);
    const { a, b, index, detail } = choice;
    const histories = [a, b].filter(Boolean).map((trace, i) => ({
      trace, label: i ? "B" : "A", steps: returnSteps(trace),
    }));
    const cell = index % perEnding;
    cursor.valueAsNumber = index + 1;
    cursor.setAttribute("aria-valuetext", `${spoken(a)}. ${trips(histories[0].steps.length)}.`);
    for (const button of controls) {
      button.setAttribute("aria-disabled", String(!inRange(index + moves[button.dataset.move])));
    }
    for (const canvas of canvases) {
      const map = canvas.parentElement;
      const selected = a[8] === canvas.id.at(-1);
      map.toggleAttribute("data-chosen", selected);
      if (selected) {
        map.style.setProperty("--x", `${100 * (cell % side + .5) / side}%`);
        map.style.setProperty("--y", `${100 * (Math.floor(cell / side) + .5) / side}%`);
      }
    }
    panel.querySelector(".sample").replaceChildren(...histories.map(sample));
    // The explanation can stay identical when the selection changes.
    // Include both counts in its spoken update, even on a numeric slider.
    const summary = document.createElement("span");
    summary.className = "visually-hidden";
    summary.textContent = histories.map(({ label, steps }) => `${label}: ${trips(steps.length)}. `).join("");
    document.getElementById("extra-why").replaceChildren(summary, detail);
    link.href = writeLink({ section: "lab", a, b: b ?? a });
    link.querySelector("span").textContent = b ? "Try this pair in the lab" : "Edit A in the lab";
    reset.disabled = a === example[0];
    four.hidden = four.hash === writeLink({ section: "extra", field: current.field, trace: a });
    showGroups(choice);
  }

  function paint(canvas) {
    if (canvas.hidden) return;
    const ctx = canvas.getContext("2d");
    canvas.hidden = !ctx || !!ctx.isContextLost?.();
    if (canvas.hidden) return;
    const width = Math.round(canvas.getBoundingClientRect().width * devicePixelRatio);
    if (!width) return;
    const size = width < side * 2.4 ? side : Math.min(width, 10 * side);
    // A field may change while the maps are hidden (print, forced colors or
    // a lost context). The dimensions alone can't tell us the image is fresh.
    if (painted.get(canvas) === current && size === canvas.width) return;
    if (size !== canvas.width) canvas.width = canvas.height = size;
    else ctx.clearRect(0, 0, size, size);
    const { marks } = current.plots[canvas.id.at(-1)];
    if (size === side) pixels(ctx, marks);
    else drawDots(ctx, marks, 0, 0, size / side);
    painted.set(canvas, current);
  }

  function render({ field, trace = example[0] }) {
    if (current?.field !== field) {
      if (!cache.has(field)) cache.set(field, experiment(field));
      current = cache.get(field);
      document.getElementById("unknown-count").textContent = number(current.histories);
      for (const canvas of canvases) {
        const { count } = current.plots[canvas.id.at(-1)];
        canvas.closest("figure").querySelector("b").textContent = number(count);
        paint(canvas);
      }
    } else if (choice?.a === trace) {
      return;
    }
    select(trace);
  }
  function change(trace) {
    const { field } = state();
    render({ field, trace });
    edited({ section: "extra", field, trace });
  }
  // A tap addresses a cell directly. The single native range traverses all
  // three squares, and stays usable even if the drawings are unavailable.
  const observer = new ResizeObserver(entries => {
    for (const { target, contentRect } of entries) {
      if (current && contentRect.width) paint(target);
    }
  });
  for (const [i, canvas] of canvases.entries()) {
    observer.observe(canvas);
    canvas.addEventListener("contextlost", () => {
      painted.delete(canvas);
      canvas.hidden = true;
    });
    canvas.addEventListener("contextrestored", () => {
      canvas.hidden = false;
      if (current) paint(canvas);
    });
    canvas.onclick = event => {
      const { left, top, width, height } = canvas.getBoundingClientRect();
      const cell = fraction => Math.max(0, Math.min(side - 1, Math.floor(fraction * side)));
      const x = cell((event.clientX - left) / width), y = cell((event.clientY - top) / height);
      cursor.focus({ preventScroll: true });
      change(traceAt(i * perEnding + y * side + x));
    };
  }
  // On focus, show the explanation if it fits. While moving, keep A and
  // the ring together after rotation, without chasing each line of text.
  function reveal(moving = false) {
    if (!cursor.matches(":focus-visible")) return;
    const top = cursor.parentElement.getBoundingClientRect().top - 12;
    const below = selector => panel.querySelector(selector).getBoundingClientRect().bottom - innerHeight + 8;
    let bottom = below(moving ? ".sample p" : "#extra-why");
    if (!moving && bottom > top) bottom = below(".sample");
    const delta = Math.min(top, Math.max(0, bottom));
    if (delta) window.scrollBy({ top: delta, behavior: "instant" });
  }
  let frame;
  function move(index) {
    change(traceAt(index));
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => reveal(true));
  }
  cursor.oninput = () => move(cursor.valueAsNumber - 1);
  cursor.onkeydown = event => {
    if (!Object.hasOwn(moves, event.key) || event.metaKey || event.altKey || event.ctrlKey) return;
    event.preventDefault();
    const next = choice.index + moves[event.key];
    if (inRange(next)) move(next);
  };
  // A dot can be just one pixel wide. The same increments work by touch,
  // without dragging or losing focus at either end of the range.
  for (const button of controls) {
    button.onclick = () => {
      const next = choice.index + moves[button.dataset.move];
      if (inRange(next)) change(traceAt(next));
    };
  }
  reset.onclick = () => {
    cursor.focus({ preventScroll: true });
    change(example[0]);
  };
  // Only enumerate the nine-step histories if someone opens the experiment.
  panel.ontoggle = () => { if (panel.open) render(state()); };
  options.onchange = () => change(choice?.a);
  function set(field, trace) {
    options.querySelector(`[value="${field}"]`).checked = true;
    panel.open = true;
    render({ field, trace });
  }
  return { set, state, reveal, result: () => ({ ...current, choice }) };
}
