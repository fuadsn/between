import { analyse, returns } from "./history.js";
import { compareHistories, fieldValue, labels, status, traceSegments, trips } from "./comparison.js";
import { family } from "./count.js";
import { compatible } from "./compatible.js";

const get = id => document.getElementById(id);
const number = n => n.toLocaleString("en-US");
const plural = (n, one, many = `${one}s`) => `${number(n)} ${n === 1 || n === 1n ? one : many}`;
const original = ["HHHRH", "HRHRH"];

function element(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

function renderFields({ first, second, changed, verdict, detail }) {
  get("fields").replaceChildren(...Object.keys(labels).map(key => {
    const row = document.createElement("div");
    row.append(element("dt", labels[key]));
    if (changed.includes(key)) {
      row.className = "different";
      row.append(element("dd", `A: ${fieldValue(first[key])}`), element("dd", `B: ${fieldValue(second[key])}`));
    } else {
      row.append(element("dd", fieldValue(first[key])));
    }
    return row;
  }));
  get("match-title").textContent = verdict;
  get("match-detail").textContent = detail;
  get("verdict").toggleAttribute("data-different", changed.length > 0);
  const shortcut = get("view-fields");
  shortcut.querySelector("strong").textContent = verdict;
  shortcut.toggleAttribute("data-different", changed.length > 0);
}

/** One radio per level, so a step moves by tapping where it should go. */
function stepControl(row, i, edit) {
  const step = document.createElement("div");
  step.setAttribute("role", "radiogroup");
  step.setAttribute("aria-label", `History ${row}, step ${i + 1}`);
  for (const [key, name] of Object.entries(status)) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = `${row}${i + 1}`;
    input.value = key;
    input.setAttribute("aria-label", name);
    input.onchange = () => edit(i, key);
    label.append(input, element("b", key));
    step.append(label);
  }
  step.append(element("span", i + 1));
  return step;
}

const svg = (tag, attributes) => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
};

/** The note's thread, drawn behind its steps. One unit is one step, or one level. */
function thread(trace, returnsAt) {
  const drawing = svg("svg", { viewBox: `0 0 ${trace.length} 3`, preserveAspectRatio: "none", "aria-hidden": "true" });
  for (const y of [.5, 1.5, 2.5]) drawing.append(svg("path", { class: "level", d: `M0 ${y}H${trace.length}` }));
  for (const { kind, x0, y0, midpoint, x1, y1 } of traceSegments(trace, returnsAt)) {
    drawing.append(svg("path", {
      class: kind,
      d: `M${x0} ${y0}C${midpoint} ${y0} ${midpoint} ${y1} ${x1} ${y1}`,
    }));
  }
  return drawing;
}

function showTrace(row, trace, returnsAt, edit) {
  const group = get(`trace-${row.toLowerCase()}`);
  const steps = group.querySelector(".steps");
  group.querySelector("p span").textContent = trips(returnsAt.length);
  const n = trace.length;
  steps.style.setProperty("--n", n);
  steps.querySelector("svg")?.remove();
  while (steps.childElementCount > n) steps.lastChild.remove();
  for (let i = 0; i < n; i++) {
    if (!steps.children[i]) steps.append(stepControl(row, i, edit));
    const step = steps.children[i];
    step.dataset.status = trace[i];
    const back = returnsAt.includes(i + 1);
    step.toggleAttribute("data-return", back);
    for (const input of step.querySelectorAll("input")) {
      input.checked = input.value === trace[i];
      if (back && input.checked) input.setAttribute("aria-description", "Return to Helpful");
      else input.removeAttribute("aria-description");
    }
  }
  steps.append(thread(trace, returnsAt));
}

function returnLocations(record) {
  const { positions, total } = compatible(record, { positions: true });
  const certain = [], possible = [];
  positions.forEach(({ returns }, i) => {
    if (returns === total) certain.push(String(i + 1));
    else if (returns) possible.push({ step: i + 1, count: returns });
  });
  const parts = [];
  if (certain.length) {
    const list = new Intl.ListFormat("en-US").format(certain);
    const where = `at ${certain.length === 1 ? "step" : "steps"} ${list}`;
    parts.push(total === 1n ? `History A returns ${where}.` : `Every match returns ${where}.`);
  }
  if (possible.length === 1) {
    const { step, count } = possible[0];
    parts.push(`At step ${step}, ${number(count)} of ${number(total)} ${count === 1n ? "shows" : "show"} a return.`);
  } else if (possible.length) {
    const counts = possible.map(({ step, count }) => `${step} (${number(count)} of ${number(total)})`);
    parts.push(`Possible return steps: ${counts.join(", ")}.`);
  }
  return parts.join(" ");
}

function matches(load) {
  let page = 0, result, selected;
  const size = 8;
  const alternatives = get("alternatives");
  const previous = get("previous-fits");
  const next = get("next-fits");
  const mark = () => {
    for (const button of alternatives.children) {
      button.setAttribute("aria-pressed", button.value === selected);
    }
  };
  function turn(index) {
    page = index;
    const n = result.paths.length;
    const start = index * size;
    const samples = result.paths.slice(start, start + size);
    alternatives.replaceChildren(...samples.map(trace => {
      const button = document.createElement("button");
      button.type = "button";
      button.value = trace;
      button.append(element("code", trace), element("span", trips(returns(trace))));
      button.onclick = () => load(trace);
      return button;
    }));
    get("pages").hidden = n <= size;
    get("page-number").textContent = `${number(start + 1)}–${number(start + samples.length)} of ${number(n)}`;
    const active = document.activeElement;
    previous.disabled = !page;
    next.disabled = start + size >= n;
    if (!get("pages").hidden && (active === previous || active === next) && active.disabled) {
      (active === previous ? next : previous).focus({ preventScroll: true });
    }
    mark();
  }
  previous.onclick = () => turn(page - 1);
  next.onclick = () => turn(page + 1);
  return (a, b, changed) => {
    selected = b;
    if (!changed) {
      mark();
      return result;
    }
    result = analyse(a);
    const { paths, minReturns, maxReturns } = result;
    const range = minReturns === maxReturns ? trips(minReturns) : `${minReturns}–${maxReturns} returns`;
    get("fit-count").textContent = `At ${plural(a.length, "step")}, ${plural(paths.length, "history fits", "histories fit")} the seven fields of A: ${range}.`;
    const locations = get("fit-returns");
    locations.textContent = returnLocations(result.record);
    locations.hidden = !locations.textContent;
    turn(0);
    return result;
  };
}

function bindGrowth() {
  const runs = get("runs");
  const slider = get("return-count");
  const chart = document.querySelector(".histogram");
  let distribution;
  // Let long integers wrap between thousands groups, keeping the digits intact.
  const grouped = text => text.split(/(?<=,)/).flatMap((part, i) => i ? [document.createElement("wbr"), part] : [part]);
  function inspect() {
    const { returns: r, count, example } = distribution[slider.valueAsNumber - 1];
    get("inspected").textContent = r;
    const detail = `${plural(count, "history has", "histories have")} ${trips(r)}.`;
    get("family-detail").replaceChildren(...grouped(detail));
    slider.setAttribute("aria-valuetext", detail);
    get("witness").textContent = example;
    for (const bar of chart.children) bar.toggleAttribute("data-here", bar.dataset.n === slider.value);
  }
  function draw() {
    const n = runs.valueAsNumber;
    const result = family(n);
    distribution = result.distribution;
    const high = distribution.length;
    const bound = high === 1 ? "Exactly one return." : `At least 1 and at most ${high} returns.`;
    get("run-count").textContent = n;
    get("family-size").replaceChildren(...grouped(number(result.total)));
    get("family-bound").textContent = `${result.total === 1n ? "possible history" : "possible histories"}. ${bound}`;
    runs.setAttribute("aria-valuetext", `${n} steps, ${plural(result.total, "possible history", "possible histories")}. ${bound}`);
    slider.max = high;
    slider.disabled = high === 1;
    slider.style.setProperty("--groups", high);
    const peak = Math.max(...distribution.map(d => Number(d.count)));
    chart.replaceChildren(...distribution.map(d => {
      const bar = document.createElement("i");
      bar.dataset.n = d.returns;
      bar.style.height = `${100 * Number(d.count) / peak}%`;
      return bar;
    }));
    inspect();
  }
  runs.oninput = draw;
  slider.oninput = inspect;
  draw();
}

// Keep the experiment button useful even if A has only one compatible history.
function suggest(a, b, paths, aReturns) {
  if (a === original[0] && b === original[1]) {
    return { label: "Try Not Helpful", hint: "Move step 2 in History B from R to N.", trace: "HNHRH", mark: true };
  }
  if (a === original[0] && b === "HNHRH") {
    return {
      label: "Restore the match", trace: original[1], mark: true,
      hint: "Only the latest decision’s time differs: step 1 in A, step 3 in B.",
    };
  }
  const other = paths.find(path => path !== b && returns(path) !== aReturns);
  const hint = "Load a different history that preserves all seven fields of A.";
  if (other) return { label: "Find another return count", trace: other, hint };
  if (a !== b) return { label: "Match History A", trace: a, hint: "Copy A into B, then try changing one step." };
  if (paths.length > 1) return { label: "Try another match", trace: paths.find(path => path !== a), hint };
  return {
    label: "Change one step", trace: (a[0] === "H" ? "R" : "H") + a.slice(1),
    hint: "Only one history fits. Change the first step in B to see why.",
  };
}

export function bindLab(edited) {
  const lab = get("lab");
  const control = get("try-control");
  const hint = get("lab-hint");
  const fewer = get("shorten");
  const more = get("lengthen");
  const state = () => ({ a: lab.dataset.a, b: lab.dataset.b });
  const compare = matches(trace => set(lab.dataset.a, trace));
  const replace = (s, i, c) => s.slice(0, i) + c + s.slice(i + 1);
  function set(a, b) {
    const active = document.activeElement;
    const initial = !lab.dataset.a;
    const changed = lab.dataset.a !== a;
    lab.dataset.a = a;
    lab.dataset.b = b;
    // The opening question describes just the starting pair. Keep it accurate
    // when someone shares or prints a different experiment.
    const example = a === original[0] && b === original[1];
    get("example-title").hidden = !example;
    get("custom-title").hidden = example;
    const n = a.length;
    fewer.disabled = n === 1;
    more.disabled = n === 9;
    if ((active === fewer || active === more) && active.disabled) {
      (active === fewer ? more : fewer).focus({ preventScroll: true });
    }
    get("step-count").textContent = plural(n, "step");
    const comparison = compareHistories(a, b);
    showTrace("A", a, comparison.steps[0], (i, key) => set(replace(lab.dataset.a, i, key), lab.dataset.b));
    showTrace("B", b, comparison.steps[1], (i, key) => set(lab.dataset.a, replace(lab.dataset.b, i, key)));
    renderFields(comparison);
    const { paths } = compare(a, b, changed);
    const action = suggest(a, b, paths, comparison.steps[0].length);
    control.querySelector("span").textContent = action.label;
    hint.textContent = action.hint;
    control.onclick = () => set(a, action.trace);
    document.querySelector("#trace-b .steps").children[1]?.toggleAttribute("data-try", !!action.mark);
    if (!initial) edited({ section: "lab", a, b });
  }
  get("view-fields").onclick = () => {
    const heading = get("saved-heading");
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "start" });
  };
  get("reset").onclick = () => set(...original);
  fewer.onclick = () => set(state().a.slice(0, -1), state().b.slice(0, -1));
  more.onclick = () => set(state().a + state().a.at(-1), state().b + state().b.at(-1));
  set(...original);
  bindGrowth();
  return { set, state };
}
