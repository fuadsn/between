import { compareAt, fieldValue, labels, status, traceSegments, trips } from "./comparison.js";
import { writeLink } from "./link.js";
import cohort from "../data/cohort.json" with { type: "json" };
import { bands, compareDepartures, compareMonths, monthName, number, outcomes, percent } from "./months.js";
import { ceiling, clocks, dayReading, drawDays, sameColor } from "./days.js";
import { perEnding, side, total } from "./fields.js";
import { drawDots } from "./extra.js";
import { returnSteps } from "./history.js";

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

/** The same print size, masthead and source line for every screen size. */
async function sheet(title) {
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
  write(`X’s Community Notes  /  ${title}`, RIGHT, 76, sans(23, 600), MUTED, "right", -.6);
  rule(LEFT, 114, RIGHT);
  return { ctx, ...tools };
}

function finish({ ctx, rule, write }, url) {
  rule(LEFT, 927, RIGHT);
  write("Independent research by Fuad · No affiliation with X", LEFT, 971, sans(19), MUTED);
  write(`fuadsn.github.io/between/${url}`, RIGHT, 970, mono(18), WHITE, "right");
  return new Promise((resolve, reject) => {
    ctx.canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("PNG export failed")), "image/png");
  });
}

export async function comparisonPrint(a, b, step = a.length) {
  const tale = compareAt(a, b, step);
  const url = writeLink({ section: "lab", a, b, step });
  const tools = await sheet("History lab");
  const { ctx, write } = tools;

  let size = 84;
  ctx.font = sans(size, 850);
  ctx.letterSpacing = `${-size * .037}px`;
  ctx.wordSpacing = `${size * .037 * 1.65}px`;
  const longest = Math.max(...tale.head.map(line => ctx.measureText(line).width));
  size = Math.floor(size * Math.min(1, 742 / longest));
  tale.head.forEach((line, i) =>
    write(line, LEFT - 3, 219 + i * 88, sans(size, 850), i ? GOLD : WHITE, "left", -size * .037));
  const histories = a === b ? "One invented history" : "Two invented histories, each";
  const summary = step === a.length ? `${histories} with ${a.length} scoring ${a.length === 1 ? "run" : "runs"}.`
    : `Invented histories through scoring step ${step} of ${a.length}.`;
  write(summary, LEFT, 360, sans(22), MUTED);
  write("Gold circles mark returns to Helpful.", LEFT, 393, sans(22), MUTED);

  history(ctx, tools, "A", a.slice(0, step), tale.steps[0], 456);
  history(ctx, tools, "B", b.slice(0, step), tale.steps[1], 704);
  fields(ctx, tools, tale);
  return finish(tools, url);
}

/** A day within its creation month. Snapshot the committed selection before
 * waiting for fonts, so a hover or another edit can't change the export. */
export async function dayPrint({ month, clock: key, day }) {
  const row = cohort.months.find(m => m.month === month);
  const clock = clocks[key];
  const selected = dayReading(month, row.days[day - 1], clock);
  const url = writeLink({ section: "data", month, clock: key, day });
  const tools = await sheet("30 Dec 2026 export");
  const { ctx, write, rule } = tools;
  write(`Written in ${monthName(month)}`, LEFT, 200, sans(55, 810), WHITE, "left", -2.2);
  write("One mark per note with Helpful at both ends, by day written in UTC.", LEFT, 246, sans(23), MUTED, "left", -.4);
  write(clock.label, RIGHT, 198, sans(40, 740), clock.color, "right", -1.5);
  for (const [x, color, label] of [[1055, clock.color, "Later than first Helpful"], [1380, sameColor, "Same time"]]) {
    ctx.fillStyle = color;
    ctx.fillRect(x, 233, 20, color === sameColor ? 7 : 11);
    write(label, x + 30, 246, sans(21), MUTED);
  }
  const left = 135, top = 286, width = RIGHT - left, height = 405;
  const cell = width / row.days.length;
  for (let n = 0; n < ceiling; n += 100) {
    const y = top + height * (1 - n / ceiling);
    write(n, left - 18, y + 6, mono(18), MUTED, "right");
    rule(left, y, RIGHT);
  }
  ctx.save();
  ctx.translate(left, top);
  drawDays(ctx, width, height, row.days, clock, day);
  ctx.restore();
  ctx.fillStyle = clock.color;
  ctx.fillRect(left + cell * (day - 1), top + height, cell, 5);
  for (const d of row.days) {
    write(d.day, left + cell * (d.day - .5), 725, mono(19), d.day === day ? clock.color : MUTED, "center");
  }
  const read = (x, label, share, count) => {
    write(share, x, 829, sans(69, 820), clock.color, "left", -3);
    write(label, x + 264, 792, sans(28, 700), WHITE, "left", -.7);
    write(count, x + 264, 829, sans(23), MUTED, "left", -.4);
  };
  const n = clock.count(row);
  read(LEFT, "Whole month", percent(n, row.bothHelpful), `${number(n)} of ${number(row.bothHelpful)} ${clock.caption}`);
  read(840, selected.when, selected.share, selected.count);
  write(clock.detail, LEFT, 892, sans(22), WHITE, "left", -.4);
  return finish(tools, url);
}

/** Exact counts beside the two slopes. Both use the same 0–100% scale. */
export async function monthPrint(a, b) {
  const pair = compareMonths(a, b);
  const url = writeLink({ section: "compare", left: a.month, right: b.month });
  const tools = await sheet("30 Dec 2026 export");
  const { ctx, write, rule } = tools;
  const values = 552, x0 = 815, x1 = 1265, center = (x0 + x1) / 2;
  const y = rate => 790 - 530 * rate;
  write("Written in", LEFT, 202, sans(36, 700), MUTED, "left", -1.3);
  write(pair.end.left.month, values, 202, sans(44, 750), WHITE, "left", -1.7);
  write(pair.end.right.month, RIGHT, 202, sans(44, 750), WHITE, "right", -1.7);
  for (let tenth = 0; tenth <= 10; tenth++) {
    const top = y(tenth / 10);
    rule(x0, top, x1);
    if (tenth % 5 === 0) {
      ctx.fillStyle = "#000";
      ctx.fillRect(center - 38, top - 14, 76, 28);
      write(`${10 * tenth}%`, center, top + 6, mono(18), MUTED, "center");
    }
  }
  for (const x of [x0, x1]) {
    ctx.fillStyle = LINE;
    ctx.fillRect(x, y(1), 1.5, y(0) - y(1));
  }
  function measure({ left, right, heading, group, gap }, color, middle) {
    write(heading, LEFT, middle - 35, sans(39, 750), color, "left", -1.6);
    write(group, LEFT, middle + 6, sans(24), MUTED, "left", -.5);
    write(gap, LEFT, middle + 64, sans(23, 650), color, "left", -.45);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x0, y(left.rate));
    ctx.lineTo(x1, y(right.rate));
    ctx.lineWidth = 3;
    ctx.shadowBlur = 15;
    ctx.strokeStyle = ctx.shadowColor = color;
    ctx.stroke();
    ctx.stroke();
    ctx.restore();
    function reading(d, x, label, align) {
      const top = y(d.rate);
      for (const [radius, fill] of [[14, color], [12, "#000"], [9, color]]) {
        ctx.beginPath();
        ctx.arc(x, top, radius, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
      }
      write(d.share, label, top + 7, sans(74, 820), color, align, -3.3);
      write(d.count, label, top + 52, sans(25), MUTED, align, -.5);
    }
    reading(left, x0, values, "left");
    reading(right, x1, RIGHT, "right");
  }
  measure(pair.end, WHITE, y(.75));
  measure(pair.return, GOLD, y(.25));
  write("Under X’s published rules, a later status change ending in Helpful implies a return. Newer notes had less time to change.",
    LEFT, 859, sans(23), WHITE, "left", -.4);
  write("Creation months in UTC. Differences use unrounded shares. The file can’t tell us why the rates differ.",
    LEFT, 895, sans(21), MUTED, "left", -.35);
  return finish(tools, url);
}

/** Two equal-width bases: 100% of each month's first Helpful notes. */
export async function departurePrint(a, b) {
  const { left, right, heading, group, gap } = compareDepartures(a, b);
  const url = writeLink({ section: "compare", left: a.month, right: b.month, view: "departures" });
  const tools = await sheet("30 Dec 2026 export");
  const { ctx, write, wrap, rule } = tools;
  const colors = { out: BLUE, back: GOLD, same: MUTED, n: WHITE };
  const centers = [774, 1296];
  write(heading, LEFT, 229, sans(51, 800), BLUE, "left", -2);
  wrap(group + ".", LEFT, 280, 400, sans(29), 38);
  write(gap, LEFT, 386, sans(23, 650), BLUE, "left", -.45);
  wrap("The widths at the base show how each month’s notes split into three groups.", LEFT, 471, 410, sans(22), 30);

  for (const [i, d] of [left, right].entries()) {
    const x = centers[i];
    write(d.month, x, 191, sans(39, 750), WHITE, "center", -1.4);
    write(d.share, x, 294, sans(88, 820), BLUE, "center", -3.7);
    write(d.count, x, 343, sans(26), MUTED, "center", -.6);
    ctx.save();
    ctx.translate(x - 225, 390);
    ctx.scale(.45, .45);
    for (const { key, start, end, paths } of bands(d)) {
      ctx.strokeStyle = colors[key];
      ctx.lineWidth = key === "same" ? 1.4 : 2.1;
      ctx.stroke(new Path2D(paths.join("")));
      ctx.save();
      ctx.fillStyle = ctx.shadowColor = colors[key];
      ctx.shadowBlur = 10;
      ctx.fillRect(start, 282, end - start, 16);
      ctx.restore();
    }
    ctx.fillStyle = WHITE;
    ctx.beginPath();
    ctx.arc(500, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  function row(key, label, y, prefix = "") {
    rule(LEFT, y - 41, RIGHT);
    const font = sans(26, key === "n" ? 750 : 580);
    write(label, LEFT, y, font, colors[key], "left", -.65);
    for (const [i, d] of [left, right].entries()) {
      write(prefix + number(d[key]), centers[i], y, font, colors[key], "center", -.5);
    }
  }
  row("out", outcomes.out, 621);
  row("back", outcomes.back, 681, "+ ");
  row("n", "At least this many left", 741, "= ");
  row("same", outcomes.same, 801);
  write("The first group ended on Needs More Ratings or Not Helpful. We infer returns under X’s published rules. Each note counts once.",
    LEFT, 859, sans(21), WHITE, "left", -.35);
  write("Creation months in UTC. Differences use unrounded shares. Newer notes had less time to change.",
    LEFT, 895, sans(21), MUTED, "left", -.35);
  return finish(tools, url);
}

export async function extraPrint({ field, label, histories, plots, choice }) {
  const tools = await sheet("Nine scores per invented history");
  const { ctx, write, wrap, rule } = tools;
  const gold = histories ? GOLD : WHITE;
  write("Can we count returns to Helpful?", LEFT, 201, sans(56, 820), WHITE, "left", -2.3);
  const saved = field === "three" ? "Previous status, prior change time and total changes" : "Alongside the seven saved fields";
  write(saved, RIGHT, 157, sans(20), MUTED, "right");
  write(label, RIGHT, 197, sans(30, 650), gold, "right", -.8);
  write(number(histories), LEFT, 343, sans(102, 820), gold, "left", -4);
  write(`of ${number(total)} histories`, LEFT, 394, sans(31, 650), WHITE, "left", -.9);
  wrap("still match another history with a different return count.", LEFT, 444, 345, sans(26), 35);
  wrap("One dot per history. The ring marks A. Each starts in R and counts once.", LEFT, 603, 345, sans(22), 30);
  const pitch = 4, size = side * pitch;
  for (const [i, key] of Object.keys(plots).entries()) {
    const { marks, count } = plots[key];
    const left = RIGHT - size - (size + 38) * (2 - i);
    drawDots(ctx, marks, left, 253, pitch);
    if (key === choice.a[8]) {
      const cell = choice.index % perEnding;
      ctx.beginPath();
      ctx.arc(left + (cell % side + .5) * pitch, 253 + (Math.floor(cell / side) + .5) * pitch, 10, 0, Math.PI * 2);
      for (const [color, width] of [["#000", 8], [WHITE, 4]]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke();
      }
    }
    write(`Ends ${status[key]}`, left + size / 2, 612, sans(23, 650), WHITE, "center", -.5);
    write(`${number(count)} of ${number(perEnding)}`, left + size / 2, 644, sans(21), gold, "center");
  }
  for (const [i, caption] of ["Multiple return counts", "One return count"].entries()) {
    const x = 702 + 334 * i;
    ctx.fillStyle = i ? "#8193b7" : GOLD;
    ctx.beginPath();
    ctx.arc(x, 689, i ? 5 : 7, 0, Math.PI * 2);
    ctx.fill();
    write(caption, x + 18, 696, sans(21), MUTED);
  }
  rule(LEFT, 737, RIGHT);
  for (const [i, trace] of [choice.a, choice.b].filter(Boolean).entries()) {
    const steps = returnSteps(trace);
    const y = choice.b ? 801 + 49 * i : 826;
    write(i ? "B" : "A", LEFT, y, sans(24, 700), MUTED);
    [...trace].forEach((letter, j) => {
      const x = LEFT + 50 + j * 26;
      const returned = steps.includes(j + 1);
      write(letter, x, y, mono(25), returned ? GOLD : WHITE);
      if (returned) ctx.fillRect(x, y + 6, 15, 2);
    });
    write(trips(steps.length), 496, y, sans(24, 650), GOLD, "right", -.5);
  }
  wrap(choice.detail, 582, 799, 930, sans(24), 32);
  write("H = Helpful     R = Needs More Ratings     N = Not Helpful", LEFT, 897, sans(19), MUTED);
  if (choice.fits > 1) {
    const counts = choice.distribution.map(group => `${trips(group.returns)}: ${number(group.count)}`);
    write(`Histories matching A   /   ${counts.join("   ·   ")}`, 582, 897, sans(19, 650), WHITE);
  }
  return finish(tools, writeLink({ section: "extra", field, trace: choice.a }));
}
