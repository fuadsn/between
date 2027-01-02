import cohort from "../data/cohort.json" with { type: "json" };
import { save } from "./download.js";
import { bindSkyline } from "./skyline.js";
import { columns, monthName, number, percent } from "./months.js";
import { ceiling, clocks, dayReading, drawDays } from "./days.js";
import { writeLink } from "./link.js";

const { months } = cohort;
const get = id => document.getElementById(id);
const forcedColors = matchMedia("(forced-colors: active)");
const paper = matchMedia("print");

function csvFile(name, header, rows) {
  const csv = [header, ...rows].map(row => row.join(",")).join("\r\n") + "\r\n";
  save(new Blob([csv], { type: "text/csv;charset=utf-8" }), `between-${name}-${cohort.snapshot}.csv`);
}

function downloadMonths() {
  const header = ["written_utc", "total", "firstHelpful", "bothHelpful", "laterChange",
    "samePair", "withinHour", "atLeastDay", "missingChange"];
  const rows = months.map(m => [m.month, ...header.slice(1).map(key => m[key])]);
  csvFile("months", header, rows);
}

function downloadDays() {
  const header = ["written_utc", "bothHelpful", "laterDecision", "laterChange", "laterScore"];
  const rows = months.flatMap(m => m.days.map(d => [
    `${m.month}-${String(d.day).padStart(2, "0")}`, d.bothHelpful,
    clocks.latest.count(d), clocks.change.count(d), clocks.score.count(d),
  ]));
  csvFile("days", header, rows);
}

function bindTable() {
  const table = get("month-table");
  const body = table.tBodies[0];
  const box = table.parentElement;
  const headers = [...table.tHead.rows[0].cells];
  // Sort a copy of the original order every time. Ties stay chronological
  // and the skyline, month menu, downloads and totals don't move.
  const rows = months.map((month, i) => {
    const row = body.rows[i];
    const link = document.createElement("a");
    link.href = writeLink({ section: "data", month: month.month });
    link.textContent = row.cells[0].textContent;
    link.setAttribute("aria-label", `${link.textContent} returns by day`);
    row.cells[0].replaceChildren(link);
    return { month, row, link };
  });
  let active = headers[0];
  active.setAttribute("aria-sort", "ascending");
  headers.forEach((header, i) => {
    const { label, value, description } = columns[i];
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    if (description) button.setAttribute("aria-description", description);
    header.replaceChildren(button);
    button.onclick = () => {
      const ascending = active === header ? header.getAttribute("aria-sort") === "descending" : i === 0;
      active.removeAttribute("aria-sort");
      active = header;
      header.setAttribute("aria-sort", ascending ? "ascending" : "descending");
      const order = [...rows].sort((a, b) => {
        const x = value(a.month), y = value(b.month);
        return x === y ? 0 : (x < y) === ascending ? -1 : 1;
      });
      body.replaceChildren(...order.map(item => item.row));
      box.scrollTop = 0;
      const first = order[0].row.cells;
      const reading = i ? `${first[0].textContent}, ${first[i].textContent}` : first[0].textContent;
      get("table-order").textContent = `${label}, ${ascending ? "ascending" : "descending"}. First: ${reading}.`;
    };
  });
  get("sort-hint").hidden = false;
  const details = get("all-months");
  const locate = get("locate-month");
  let selected;
  locate.onclick = () => {
    details.open = true;
    selected.focus({ preventScroll: true });
    selected.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
  };
  // A keyboard reader can leave the table without tabbing through 28 months.
  box.setAttribute("aria-description", "Press Escape to close the table.");
  box.onkeydown = event => {
    if (event.key !== "Escape") return;
    details.open = false;
    details.querySelector("summary").focus();
  };
  return index => {
    selected?.removeAttribute("aria-current");
    selected = rows[index].link;
    selected.setAttribute("aria-current", "true");
    locate.setAttribute("aria-label", `Find in table: ${monthName(months[index].month)}`);
  };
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
  context.clearRect(0, 0, w, h);
  drawDays(context, w, h, days, clock, selection, { printing, forced: forcedColors.matches });
}

export function bindData(edited) {
  const month = get("month");
  const day = get("day");
  const canvas = get("marks");
  const prev = get("prev-month");
  const next = get("next-month");
  const earlier = get("prev-day");
  const later = get("next-day");
  const result = get("day-result");
  const mode = get("day-mode");
  const byDay = get("arch-days");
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
    const { when, count, share } = dayReading(current.month, d, clock);
    const preview = d.day !== selected;
    mode.textContent = preview ? "Preview" : "Selected";
    mode.toggleAttribute("data-preview", preview);
    const line = `${when} · ${count}`;
    const rate = document.createElement("b");
    rate.textContent = share;
    result.replaceChildren(`${line} `, rate);
    day.setAttribute("aria-valuetext", `${line}, ${share}`);
    earlier.disabled = selected === 1;
    later.disabled = selected === current.days.length;
    // Arches always describe returns, even when the reader is inspecting
    // another clock below. Their link keeps the selected day, never a hover.
    if (!preview) byDay.href = writeLink({ section: "data", month: current.month, day: selected });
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
    byDay.setAttribute("aria-label", `View by day: ${monthName(key)} returns`);
    const compare = get("compare-month");
    const right = key === "2024-09" ? "2024-12" : "2024-09";
    compare.href = writeLink({ section: "compare", left: key, right });
    compare.querySelector("span span").textContent = `with ${monthName(right, "short")}`;
    skyline?.select(key);
    markRow(index);
    const [total, first, both] = get("funnel").querySelectorAll("b");
    total.textContent = number(current.total);
    first.textContent = number(current.firstHelpful);
    both.textContent = number(current.bothHelpful);
    for (const input of fieldset.querySelectorAll("input")) {
      const reading = clocks[input.value];
      const count = number(reading.count(current));
      input.labels[0].dataset.count = count;
      input.setAttribute("aria-label", `${reading.label}: ${count} of ${number(current.bothHelpful)}`);
    }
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
  // A single day can be less than ten pixels wide on a phone. Let readers
  // move one day at a time without needing a precise tap on the chart.
  function moveDay(delta) {
    selected += delta;
    day.value = selected;
    updateDay();
    share();
    if (earlier.disabled || later.disabled) day.focus({ preventScroll: true });
  }
  earlier.onclick = () => moveDay(-1);
  later.onclick = () => moveDay(1);
  for (const button of [earlier, later]) {
    button.onfocus = () => {
      endHover();
      result.setAttribute("aria-live", "polite");
    };
    button.onblur = () => result.removeAttribute("aria-live");
  }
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
    updateDay();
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
  document.querySelector('[data-share="data"]').addEventListener("click", endHover);
  get("save-day").addEventListener("click", endHover);
  day.addEventListener("pointermove", e => {
    if (canvas.hidden || paper.matches || e.pointerType !== "mouse" || e.buttons) return;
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
  get("download").onclick = downloadMonths;
  get("download-days").onclick = downloadDays;
  const markRow = bindTable();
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
  // Print media can change without beforeprint. Use a separate listener:
  // reading paper.matches during a draw can consume Chromium's change event.
  matchMedia("print").addEventListener("change", ({ matches }) => {
    if (matches) day.value = selected;
    updateDay();
  });
  return { set, state };
}
