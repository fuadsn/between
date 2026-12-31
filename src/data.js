import cohort from "../data/cohort.json" with { type: "json" };
import { save } from "./download.js";
import { bindSkyline } from "./skyline.js";

const { months } = cohort;
// Fix the vertical scale across months. Round up to a whole block of marks.
const largestDay = Math.max(...months.flatMap(m => m.days.map(d => d.bothHelpful)));
const ceiling = 50 * Math.ceil(largestDay / 50);
const number = n => n.toLocaleString("en-US");
const percent = (n, total) => `${(n / total * 100).toFixed(1)}%`;
const monthName = (month, size = "long") => new Date(`${month}-01T00:00:00Z`)
  .toLocaleDateString("en-US", { month: size, year: "numeric", timeZone: "UTC" });
const get = id => document.getElementById(id);
const forcedColors = matchMedia("(forced-colors: active)");
const paper = matchMedia("print");

// tools/inspect_times.py checked all 202,709 matching endpoints. Every row
// has first = latest < current score. A build test guards both identities.
const clocks = {
  latest: {
    count: () => 0,
    caption: "had a later decision",
    detail: "This clock skips Needs More Ratings. It advances only on a flip between Helpful and Not Helpful, so a trip through Needs More Ratings can leave it untouched.",
  },
  change: {
    count: day => day.laterChange,
    color: "#ffbd6b",
    caption: "changed later",
    detail: "The last switch came after the first Helpful. Under the published rules, those notes must have left Helpful and returned.",
  },
  score: {
    count: day => day.bothHelpful,
    color: "#fff",
    caption: "were scored again",
    detail: "This clock moves at every scoring update, even when the label stays the same. A later score alone tells us nothing about a return.",
  },
};

function download() {
  const header = ["written_utc", "total", "firstHelpful", "bothHelpful", "laterChange",
    "samePair", "withinHour", "atLeastDay", "missingChange"];
  const rows = months.map(m => [m.month, ...header.slice(1).map(key => m[key])]);
  const csv = [header, ...rows].map(row => row.join(",")).join("\r\n") + "\r\n";
  save(new Blob([csv], { type: "text/csv;charset=utf-8" }), `between-months-${cohort.snapshot}.csv`);
}

function plot(canvas, days, clock, selection, printing = paper.matches) {
  if (canvas.hidden) return;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!height || !width) return;
  const scale = Math.min(3, Math.max(2, devicePixelRatio));
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const context = canvas.getContext("2d");
  const highContrast = forcedColors.matches || printing;
  const highlight = printing ? "#8d4300" : highContrast ? "Highlight" : clock.color;
  const base = printing ? "#62708a" : highContrast ? "CanvasText" : "#5e6c92";
  const cell = w / days.length;
  // Each row contains five notes. Keep all marks inside their creation day.
  const dx = cell * .86 / 5;
  const dy = h / (ceiling / 5);
  context.clearRect(0, 0, w, h);
  for (const day of days) {
    const x = cell * (day.day - 1);
    const selected = day.day === selection;
    const count = clock.count(day);
    if (selected) {
      context.fillStyle = printing ? "#e8eaf2" : "#ffffff1f";
      context.fillRect(x, 0, cell, h);
    }
    for (let i = 0; i < day.bothHelpful; i++) {
      const marked = i < count;
      const cx = x + cell * .07 + dx * (i % 5 + .5);
      const cy = h - (Math.floor(i / 5) + .5) * dy;
      // A broad bright dash against a smaller, dimmer one survives grayscale.
      const sw = Math.max(1, dx * (marked ? .82 : .7));
      const sh = Math.max(1, dy * (marked ? .76 : highContrast ? .27 : .53));
      context.fillStyle = marked ? highlight : base;
      context.fillRect(cx - sw / 2, cy - sh / 2, sw, sh);
    }
  }
}

export function bindData(edited) {
  const month = get("month");
  const day = get("day");
  const canvas = get("marks");
  const prev = get("prev-month");
  const next = get("next-month");
  const result = get("day-result");
  const fieldset = document.querySelector(".clocks");
  const axis = document.querySelector(".axis");
  const plotBox = canvas.parentElement;
  // Hovering moves the slider. Only a click, drag or key moves the selection.
  let current, selected, clock = clocks.change;
  let frame, mouse, beforeTouch;
  for (let count = 100; count < ceiling; count += 100) {
    const line = document.createElement("span");
    line.textContent = count;
    line.style.bottom = `${100 * count / ceiling}%`;
    plotBox.querySelector(".scale").append(line);
  }

  function updateDay() {
    const d = current.days[day.valueAsNumber - 1];
    const point = axis.children[d.day - 1];
    if (!point.classList.contains("selected")) {
      for (const label of axis.children) {
        label.classList.toggle("selected", label === point);
        label.classList.toggle("adjacent", Math.abs(Number(label.textContent) - d.day) === 1);
      }
    }
    const when = `${monthName(current.month).split(" ")[0]} ${d.day}`;
    const line = `${when} · ${number(clock.count(d))} of ${number(d.bothHelpful)} ${clock.caption}`;
    result.textContent = line;
    day.setAttribute("aria-valuetext", line);
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => plot(canvas, current.days, clock, d.day));
  }

  function updateClock() {
    const { value } = fieldset.querySelector(":checked");
    clock = clocks[value];
    fieldset.parentElement.dataset.clock = value;
    const n = clock.count(current);
    get("chart-rate").textContent = percent(n, current.bothHelpful);
    get("chart-current").textContent = number(n);
    get("chart-total").textContent = number(current.bothHelpful);
    get("clock-caption").textContent = clock.caption;
    get("clock-note").textContent = clock.detail;
    updateDay();
  }

  const state = () => ({
    month: current.month, clock: fieldset.querySelector(":checked").value, day: selected,
  });
  const share = () => edited({ section: "data", ...state() });

  function showMonth(key) {
    const index = months.findIndex(m => m.month === key);
    const focus = document.activeElement;
    current = months[index];
    month.value = key;
    prev.disabled = !index;
    next.disabled = index === months.length - 1;
    if ((focus === prev || focus === next) && focus.disabled) month.focus({ preventScroll: true });
    get("month-label").textContent = monthName(key);
    skyline?.select(key);
    const [total, first, both] = get("funnel").querySelectorAll("b");
    total.textContent = number(current.total);
    first.textContent = number(current.firstHelpful);
    both.textContent = number(current.bothHelpful);
    const days = current.days.length;
    day.max = days;
    day.value = selected = Math.min(selected, days);
    plotBox.style.setProperty("--days", days);
    axis.replaceChildren(...current.days.map(({ day }) => {
      const point = document.createElement("span");
      point.textContent = day;
      return point;
    }));
    updateClock();
  }

  // Restore a whole view without reporting it as an edit.
  function set(key, clock = "change", n = 1) {
    if (!months.some(m => m.month === key)) return;
    get(`clock-${clock}`).checked = true;
    selected = n;
    showMonth(key);
  }

  function changeMonth(key) {
    showMonth(key);
    share();
  }

  function endHover() {
    if (day.valueAsNumber === selected) return;
    day.value = selected;
    updateDay();
  }

  // Canvas can be unavailable even when scripts run. Keep the same day
  // control, readings, table and CSV in that case, without an empty plot.
  const skyline = bindSkyline(months, {
    name: key => monthName(key, "short"),
    pick(key) {
      get("clock-change").checked = true;
      changeMonth(key);
    },
  });
  if (!skyline) get("skyline").hidden = true;
  canvas.hidden = !canvas.getContext("2d");
  if (canvas.hidden && !document.createElement("canvas").getContext("2d")) get("save-print").hidden = true;
  canvas.addEventListener("contextlost", () => {
    canvas.hidden = true;
    endHover();
  });
  canvas.addEventListener("contextrestored", () => {
    canvas.hidden = false;
    updateDay();
  });
  month.replaceChildren(...months.map(({ month }) => new Option(monthName(month), month)));
  month.onchange = () => changeMonth(month.value);
  prev.onclick = () => changeMonth(months[month.selectedIndex - 1].month);
  next.onclick = () => changeMonth(months[month.selectedIndex + 1].month);
  fieldset.onchange = () => {
    updateClock();
    share();
  };
  day.oninput = () => {
    selected = day.valueAsNumber;
    updateDay();
  };
  // Browsers limit URL updates. Save a drag once, when it ends.
  day.onchange = share;
  day.onpointerdown = e => {
    if (!e.isPrimary || e.button) return;
    if (e.pointerType !== "mouse") {
      beforeTouch = selected;
      return endHover();
    }
    // The slider is already at a hovered day, so clicking it fires no input.
    if (day.valueAsNumber === selected) return;
    selected = day.valueAsNumber;
    share();
  };
  // Chromium moves a range thumb on first touch, before it knows whether
  // the user intends to scroll past. Restore the value before `change`.
  day.onpointercancel = e => {
    if (!e.isPrimary || e.pointerType === "mouse" || beforeTouch == null) return;
    selected = beforeTouch;
    endHover();
  };
  day.onpointerleave = day.onkeydown = endHover;
  get("data").querySelector("[data-share]").addEventListener("click", endHover);
  day.addEventListener("pointermove", e => {
    if (canvas.hidden || e.pointerType !== "mouse" || e.buttons) return;
    // Safari repeats the last move when the page scrolls under a still mouse.
    if (!mouse || (e.clientX === mouse.clientX && e.clientY === mouse.clientY)) return;
    const r = day.getBoundingClientRect();
    const value = Math.floor((e.clientX - r.left) / r.width * current.days.length) + 1;
    if (value !== day.valueAsNumber) {
      day.value = value;
      updateDay();
    }
  });
  window.addEventListener("pointermove", e => { mouse = e; }); // Runs after the slider's.
  for (const target of document.querySelectorAll("[data-month]")) {
    target.onclick = event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      get("clock-change").checked = true;
      changeMonth(target.dataset.month);
      month.focus({ preventScroll: true });
      month.closest(".calendar").scrollIntoView({ block: "start" });
    };
  }
  get("download").onclick = download;
  set("2024-09");
  new ResizeObserver(updateDay).observe(canvas);
  forcedColors.addEventListener("change", updateDay);
  // Printing can snapshot before the next animation frame. Draw immediately,
  // using the committed selection even if the pointer is previewing another day.
  window.addEventListener("beforeprint", () => {
    endHover();
    cancelAnimationFrame(frame);
    plot(canvas, current.days, clock, selected, true);
  });
  window.addEventListener("afterprint", updateDay);
  paper.addEventListener("change", updateDay);
  return { set, state };
}
