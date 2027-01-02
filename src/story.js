import cohort from "../data/cohort.json" with { type: "json" };
import { writeLink } from "./link.js";
import { project } from "./history.js";
import { angle, bandAt, BANDS, edgeAt, ROWS } from "./threads.js";
import { createThreads } from "./raster.js";

const { month, days, firstHelpful, bothHelpful, laterChange } = cohort.months.find(m => m.month === "2024-09");
const number = n => n.toLocaleString("en-US");
const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
const ease = (from, to, x) => {
  const t = clamp((x - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

const clocks = {
  latest: "It skips Needs More Ratings.",
  change: "Only this clock tracks every status change.",
  score: "Scores can repeat the same status.",
};

// Turn the printed example into a replay. This is one invented history,
// independent of the September totals and the two histories in the lab.
function bindExample(figure) {
  const timeline = figure.querySelector(".timeline");
  const times = [...timeline.querySelectorAll("time")].map(time => time.textContent);
  const steps = [...timeline.querySelectorAll("li")];
  const arcs = timeline.querySelectorAll("path");
  const result = figure.querySelector(".clock-times");
  const readings = result.querySelectorAll("dd");
  const event = result.querySelector("#score-event");
  const notes = [
    "All three clocks start at 09:00.",
    "Left Helpful. Decision time: still 09:00.",
    "Back to Helpful. Decision time: still 09:00.",
    "Still Helpful. Only the score time changes.",
  ];
  function show(index) {
    const { latestAt, changedAt, currentAt } = project("HRHH".slice(0, index + 1));
    for (const [i, at] of [latestAt, changedAt, currentAt].entries()) {
      readings[i].textContent = times[at - 1];
      readings[i].dataset.at = at;
    }
    steps.forEach((step, i) => step.toggleAttribute("data-future", i > index));
    arcs.forEach((arc, i) => arc.toggleAttribute("data-future", i >= index));
    event.textContent = notes[index];
  }
  timeline.setAttribute("role", "radiogroup");
  timeline.setAttribute("aria-labelledby", "example-name");
  timeline.querySelector("ol").setAttribute("role", "presentation");
  figure.querySelector(".time-hint").textContent = "Pick a time";
  for (const [i, step] of steps.entries()) {
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "score-time";
    input.value = times[i];
    input.checked = i === steps.length - 1;
    input.onchange = () => show(i);
    const label = document.createElement("label");
    label.append(input, ...step.childNodes);
    step.setAttribute("role", "presentation");
    step.append(label);
  }
  show(steps.length - 1);
  result.setAttribute("role", "status");
  result.setAttribute("aria-atomic", "true");
}

/**
 * Tie the pinned threads to the text that scrolls between their two poles.
 * Everything they show is also written out in the text.
 */
export function bindStory() {
  const story = document.getElementById("record");
  const stage = story.querySelector(".stage");
  const canvas = stage.querySelector("canvas");
  const [first, last] = stage.querySelectorAll(".knot");
  const label = stage.querySelector(".pole");
  const captionBox = stage.querySelector(".caption");
  const preview = story.querySelector("#thread-day");
  const dayLink = document.createElement("a");
  dayLink.id = "thread-link";
  const [tally, meaning] = stage.querySelector(".tally").children;
  const beats = [...story.querySelectorAll(".beat")];
  const clock = story.querySelector(".tell");
  bindExample(story.querySelector(".clock-example"));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const small = matchMedia("(max-width: 700px), (max-height: 500px)");
  const paper = matchMedia("print");
  const captions = {
    fan: captionBox.textContent,
    line: "All 6,345 on the line.",
    lift: "All 6,345 scored again.",
    out: "One point per note still out.",
  };
  const draw = createThreads(canvas, { days, out: firstHelpful - bothHelpful });
  const still = () => reduced.matches || canvas.hidden;
  preview.hidden = captionBox.hidden = canvas.hidden = !draw;

  const opening = new Float32Array(BANDS), openingSpeed = new Float32Array(BANDS);
  const ringing = new Float32Array(BANDS), ringingSpeed = new Float32Array(BANDS);
  const outline = new Float32Array(ROWS), row = new Float32Array(ROWS);
  const state = { opening, ringing, outline, lift: 0, stray: 0, focus: 0, day: -1 };
  // Outer days answer a little later, so a change runs through them as a wave.
  const past = new Float32Array(240);
  let head = 0, frame, fine, before;
  let width, height, top, travel, poles, words = [], centers = [], kernel = [1];
  let pointed = -1, step = 0, caption = "fan";

  /** One box per line of text, in document coordinates. */
  function lines(element) {
    const boxes = [], range = document.createRange();
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (!walker.currentNode.data.trim()) continue;
      range.selectNodeContents(walker.currentNode);
      boxes.push(...range.getClientRects());
    }
    for (const control of element.querySelectorAll("fieldset, a, figure, .addition")) boxes.push(control.getBoundingClientRect());
    return boxes.filter(box => box.width > 1);
  }

  function measure() {
    width = stage.clientWidth;
    height = stage.clientHeight;
    if (!width || !height) return;
    poles = { x: first.offsetLeft, first: first.offsetTop, last: last.offsetTop };
    const box = story.getBoundingClientRect();
    top = box.top + scrollY;
    travel = box.height - height;
    words = beats.flatMap(beat => lines(beat).map(line => ({
      top: line.top + scrollY, bottom: line.bottom + scrollY, right: line.right,
    })));
    centers = beats.map(beat => {
      const { top, height } = beat.firstElementChild.getBoundingClientRect();
      return top + scrollY + height / 2;
    });
    // Send the last day just past the edge, whatever the shape of the screen. Where a
    // label sits on the threads' side of its pole, none may rise far enough to touch it.
    const half = (poles.last - poles.first) / 2;
    const room = label.offsetLeft + label.offsetWidth > poles.x ? poles.first - label.offsetTop - label.offsetHeight - 3 : Infinity;
    state.fan = Math.min(clamp(2 * Math.atan(1.12 * (width - poles.x) / half), 1.6, 2.78),
      Math.PI - Math.asin(half / (half + Math.max(0, room))));
    const spread = clamp(height * .033, 11, 33) / height * (ROWS - 1);
    const reach = Math.ceil(spread * 2.6);
    kernel = Array.from({ length: 2 * reach + 1 }, (_, i) => Math.exp(-(((i - reach) / spread) ** 2) / 2));
    const sum = kernel.reduce((a, b) => a + b);
    kernel = kernel.map(weight => weight / sum);
    wake();
  }

  /** How far the words reach from the line at each height. The threads go around. */
  function trace() {
    const shift = clamp(scrollY, top, top + travel);
    const gap = clamp(width * .024, 14, 40), pad = clamp(height * .033, 11, 33) * 1.63;
    const toRow = y => y / height * (ROWS - 1);
    row.fill(0);
    for (const line of words) {
      const from = line.top - shift - pad, to = line.bottom - shift + pad;
      for (let i = Math.max(0, Math.ceil(toRow(from))); i <= Math.min(ROWS - 1, toRow(to)); i++) {
        row[i] = Math.max(row[i], line.right + gap - poles.x);
      }
    }
    // Keep clear of the text as it fades. Return to the line at either pole.
    const edge = clamp(height * .06, 16, 60);
    const reach = (kernel.length - 1) / 2;
    for (let i = 0; i < ROWS; i++) {
      let sum = 0;
      for (let k = -reach; k <= reach; k++) sum += kernel[k + reach] * row[clamp(i + k, 0, ROWS - 1)];
      const y = i / (ROWS - 1) * height;
      const beyond = Math.max(poles.first - y, y - poles.last);
      outline[i] = sum * ease(0, -edge, beyond);
    }
  }

  /** Which beat is in the middle of the stage, with fractions on the way to the next. */
  function position() {
    const middle = clamp(scrollY, top, top + travel) + (poles.first + poles.last) / 2;
    let i = 0;
    while (i < centers.length - 2 && middle > centers[i + 1]) i++;
    return clamp(i + (middle - centers[i]) / (centers[i + 1] - centers[i]), 0, centers.length - 1);
  }

  function describe() {
    if (pointed >= 0) return;
    captionBox.setAttribute("aria-hidden", "true");
    captionBox.textContent = small.matches && caption === "fan" ? "One thread per note. Tap to pin its day." : captions[caption];
  }

  /** What the threads should be doing here. */
  function aim() {
    const here = position();
    const chosen = here > 2.5 ? "change" : clock.querySelector(":checked").value;
    // Threads lean with the scroll, then let go all at once, so none is left lying across the words.
    const slack = here < 1 ? here < .42 && 1 - .3 * here / .42 : here > 1.5 && .7 + .3 * ease(1.5, 1.85, here);
    const taken = still() ? Number(slack > 0) : Number(slack);
    const open = chosen === "change" || here < 1 ? taken : 0;
    const lift = chosen === "score" && here > 1 ? taken : 0;
    const stray = Number(here > 2.45);
    const now = Math.round(here);
    if (now !== step) story.dataset.step = step = now;
    const taut = lift > .5 ? 0 : open > .5 ? bothHelpful - laterChange : bothHelpful;
    if (tally.textContent !== number(taut)) {
      tally.textContent = number(taut);
      meaning.textContent = lift > .5 ? "same score time" : open > .5 ? "no later change" : "same decision time";
    }
    const next = stray > .5 ? "out" : lift > .5 ? "lift" : open > .5 ? "fan" : "line";
    if (next !== caption) {
      caption = next;
      pointed = -1;
      describe();
    }
    return { open, lift, stray };
  }

  function settle({ open, lift, stray }) {
    before = undefined;
    opening.fill(open, 0, days.length);
    openingSpeed.fill(0);
    ringing.fill(0);
    ringingSpeed.fill(0);
    past.fill(open);
    Object.assign(state, { lift, stray, focus: Number(pointed >= 0) });
  }

  /** Advance the springs. True while anything is still moving. */
  function advance(target, seconds) {
    const { open, lift, stray } = target;
    let motion = 0;
    // Catch up on slow displays, but bound the work after a suspended tab.
    for (let left = Math.min(.25, seconds); left > 1e-4; left -= 1 / 120) {
      const dt = Math.min(left, 1 / 120);
      head = (head + 1) % past.length;
      past[head] = open;
      for (let band = 0; band < days.length; band++) {
        const wanted = past[(head - band * 2 + past.length) % past.length];
        openingSpeed[band] += ((wanted - opening[band]) * 150 - openingSpeed[band] * 15) * dt;
        const next = opening[band] + openingSpeed[band] * dt;
        if (next < 0) openingSpeed[band] *= -.2;
        opening[band] = Math.max(0, next);
        motion += Math.abs(openingSpeed[band]) + Math.abs(wanted - opening[band]);
      }
      for (let band = 0; band < BANDS; band++) {
        ringingSpeed[band] += (-ringing[band] * 900 - ringingSpeed[band] * 5.5) * dt;
        ringing[band] += ringingSpeed[band] * dt;
        motion += Math.abs(ringing[band]) * .02 + Math.abs(ringingSpeed[band]) * .001;
      }
      const glide = 1 - Math.exp(-dt * 7);
      state.lift += (lift - state.lift) * glide;
      state.stray += (stray - state.stray) * glide * .7;
      state.focus += (Number(pointed >= 0) - state.focus) * glide * 1.6;
      motion += Math.abs(lift - state.lift) + Math.abs(stray - state.stray)
        + Math.abs(Number(pointed >= 0) - state.focus);
    }
    return motion > .004;
  }

  function render(now) {
    frame = 0;
    if (!poles) return;
    const target = aim();
    if (canvas.hidden || scrollY >= top + travel + height || !canvas.clientWidth ||
        getComputedStyle(stage).visibility === "hidden") return settle(target);
    // Use only frame timestamps. A delayed callback can predate the input
    // that woke the drawing, and two callbacks can share a timestamp.
    const seconds = before !== undefined && now > before ? (now - before) / 1000 : 1 / 60;
    const moving = !still() && advance(target, seconds);
    // A spring below the motion threshold can still paint thousands of faint
    // threads. Draw the exact selection on the last frame and the finer pass.
    if (!moving) settle(target);
    else before = now;
    trace();
    const view = { ...state, width, height, poles };
    const refine = draw(view);
    if (moving) wake();
    else if (refine) fine = setTimeout(() => draw(view, true), 150);
  }

  function wake() {
    clearTimeout(fine);
    frame ||= requestAnimationFrame(render);
  }

  function release() {
    if (pointed < 0) return;
    pointed = -1;
    describe();
    wake();
  }

  function inspect(day, movement = 4) {
    if (day === pointed) return;
    if (!still()) ringingSpeed[day] += clamp(movement * 26, -260, 260);
    pointed = state.day = day;
    const { bothHelpful, laterChange } = days[day];
    captionBox.setAttribute("aria-hidden", "true");
    captionBox.replaceChildren(
      Object.assign(document.createElement("b"), { textContent: `${day + 1} September` }),
      `${laterChange} of ${bothHelpful} returned`,
    );
    wake();
  }

  // A click holds the reading in place so the pointer can travel to it.
  // Keep the slider as the one keyboard stop; Enter follows the same link.
  function pin() {
    if (pointed < 0 || dayLink.isConnected) return;
    const day = pointed + 1;
    dayLink.href = writeLink({ section: "data", month, day });
    dayLink.setAttribute("aria-label", `Open ${day} September in the chart. ${captionBox.lastChild.textContent}.`);
    dayLink.tabIndex = document.activeElement === preview ? -1 : 0;
    dayLink.replaceChildren(...captionBox.childNodes);
    captionBox.removeAttribute("aria-hidden");
    captionBox.append(dayLink);
  }

  /** Find the day whose threads pass under the pointer, and pluck them. */
  function touch(event) {
    if (!event.isPrimary || document.activeElement === preview) return;
    if (dayLink.contains(event.target) || (dayLink.isConnected && event.type === "pointermove")) return;
    if (!poles || canvas.hidden || caption !== "fan" || event.target.closest("a, button, input, label")) return release();
    const { left, top } = stage.getBoundingClientRect();
    const x = event.clientX - left, y = event.clientY - top;
    const phi = angle(poles, x, y, edgeAt(outline, y / height));
    const day = bandAt(phi, state.fan, days.length);
    if (opening[0] < .6 || day < 0) return release();
    inspect(day, event.movementX || 4);
    if (event.type === "pointerdown" && !event.button) pin();
  }

  function readDay() {
    const { day, laterChange, bothHelpful } = days[preview.valueAsNumber - 1];
    preview.setAttribute("aria-valuetext", `${day} September, ${laterChange} of ${bothHelpful} had a later status change`);
    if (document.activeElement === preview) {
      inspect(day - 1);
      pin();
    }
  }

  /** Keep keyboard focus inside the readable part of the pinned drawing. */
  function reveal({ target }) {
    if (!target.matches("a:focus-visible, input:focus-visible, .timeline input:focus")) return;
    const beat = target.closest(".beat");
    if (!beat) return; // The pinned link already sits at the bottom pole.
    requestAnimationFrame(() => {
      if (!poles || document.activeElement !== target || getComputedStyle(stage).visibility === "hidden") return;
      const rect = (target === preview ? beat : target.closest(".clock-example") ?? target).getBoundingClientRect();
      if (rect.top < poles.first + 12 || rect.bottom > poles.last - 12) go(beats.indexOf(beat));
      if (target === preview) readDay();
    });
  }

  /** Bring a beat to the middle of the stage, or start at its heading if enlarged. */
  function go(target) {
    measure();
    if (!target) return scrollTo({ top: 0, behavior: "instant" });
    const words = beats[target].firstElementChild;
    if (!poles || getComputedStyle(stage).visibility === "hidden") {
      return words.scrollIntoView({ block: "start", behavior: "instant" });
    }
    const middle = (poles.first + poles.last) / 2;
    // On very short screens the whole example may need a scroll. Keep
    // the heading below the top fade even if the last score is farther down.
    const start = words.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(beats[target]).paddingTop);
    scrollTo({ top: Math.min(start, centers[target] - middle), behavior: "instant" });
  }

  story.dataset.step = 0;
  describe();
  readDay();
  small.addEventListener("change", describe);
  preview.addEventListener("input", readDay);
  preview.addEventListener("keydown", event => {
    if (event.key === "Enter" && dayLink.isConnected) dayLink.click();
  });
  // Hiding the drawing for print also blurs the link. Keep it in the
  // document so the reader can return to the same pin and follow it.
  function unpin(event) {
    if (!paper.matches && event.relatedTarget !== dayLink) release();
  }
  preview.addEventListener("blur", unpin);
  dayLink.addEventListener("blur", unpin);
  story.addEventListener("keydown", event => {
    if (event.key === "Escape") release();
  });
  story.addEventListener("focusin", reveal);
  clock.addEventListener("change", () => {
    story.querySelector("#tell-note").textContent = clocks[clock.querySelector(":checked").value];
    measure();
  });
  story.addEventListener("pointermove", touch);
  story.addEventListener("pointerdown", touch);
  // A touchscreen sends pointerleave immediately after a tap. Keep that
  // reading until the next tap or scroll; a cancelled gesture never sticks.
  story.addEventListener("pointerleave", event => {
    if (event.pointerType === "mouse" && !dayLink.isConnected && document.activeElement !== preview) release();
  });
  story.addEventListener("pointercancel", release);
  canvas.addEventListener("contextlost", () => {
    preview.hidden = captionBox.hidden = canvas.hidden = true;
    release();
    clearTimeout(fine);
  });
  canvas.addEventListener("contextrestored", () => {
    preview.hidden = captionBox.hidden = canvas.hidden = !draw;
    wake();
  });
  addEventListener("scroll", () => {
    if (document.activeElement !== preview && document.activeElement !== dayLink) release();
    wake();
  }, { passive: true });
  reduced.addEventListener("change", wake);
  // The type can reflow inside a full-height beat without resizing the stage.
  const resize = new ResizeObserver(measure);
  resize.observe(story);
  resize.observe(stage);
  for (const beat of beats) resize.observe(beat.firstElementChild);
  document.fonts.ready.then(measure);
  measure();
  // Start partway open, so the first paint already shows both groups.
  if (poles) settle(!still() && scrollY < height / 2 ? { open: .72, lift: 0, stray: 0 } : aim());

  return { go };
}
