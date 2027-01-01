import cohort from "../data/cohort.json" with { type: "json" };
import { monthName, number, percent } from "./months.js";

// Keep the vertical scale fixed across months, devices and downloads.
const largestDay = Math.max(...cohort.months.flatMap(m => m.days.map(d => d.bothHelpful)));
export const ceiling = 50 * Math.ceil(largestDay / 50);
export const sameColor = "#5e6c92";

// tools/inspect_times.py checked every matching Helpful endpoint. For all
// 202,709 the first and latest times agree, and the last score is later.
export const clocks = {
  latest: {
    label: "Latest decision", color: "#bdc3d0",
    count: () => 0,
    caption: "had a later decision",
    detail: "After the first decision, this clock moves only on a flip between Helpful and Not Helpful. It skips Needs More Ratings.",
  },
  change: {
    label: "Last change", color: "#ffbd6b",
    count: day => day.laterChange,
    caption: "changed later",
    detail: "The last switch came after the first Helpful. Under the published rules, those notes must have left Helpful and returned.",
  },
  score: {
    label: "Last score", color: "#fff",
    count: day => day.bothHelpful,
    caption: "were scored again",
    detail: "This clock moves at every scoring update, even when the label stays the same. A later score alone tells us nothing about a return.",
  },
};

export function dayReading(month, day, clock) {
  const when = `${monthName(month).split(" ")[0]} ${day.day}`;
  const n = clock.count(day);
  const count = `${number(n)} of ${number(day.bothHelpful)} ${clock.caption}`;
  return { when, count, share: percent(n, day.bothHelpful) };
}

/** One mark per note. Draw relative to the plot origin so the saved image
 * can put exactly the same marks inside its own axes and margins. */
export function drawDays(context, w, h, days, clock, selection, { printing = false, forced = false } = {}) {
  const highContrast = forced || printing;
  const highlight = printing ? "#8d4300" : forced ? "Highlight" : clock.color;
  const base = printing ? "#62708a" : forced ? "CanvasText" : sameColor;
  const cell = w / days.length;
  // Each row contains five notes. Keep all marks inside their creation day.
  const dx = cell * .86 / 5;
  const dy = h / (ceiling / 5);
  for (const day of days) {
    const x = cell * (day.day - 1);
    const count = clock.count(day);
    if (day.day === selection) {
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
