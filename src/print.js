import { compareHistories, fieldValue as value, labels, status, trips } from "./comparison.js";

const W = 1600, H = 1000, LEFT = 80, COLUMN = 720;
const INK = "#201d19", BLUE = "#133bc2", RUST = "#9b361c", MUTED = "#4f5663";
const SKY = "#dfe6f1", IVORY = "#fcfaf0", BUTTER = "#f4e1a4", LINE = "#18203138";
const serif = (size, weight = 420, italic = "") => `${italic} ${weight} ${size}px Newsreader, Georgia, serif`;
const sans = (size, weight = 480) => `${weight} ${size}px Schibsted, "Helvetica Neue", sans-serif`;
const mono = size => `500 ${size}px Plex, monospace`;

function pen(ctx) {
  const write = (text, x, y, font, color = INK, align = "left", spacing = 0) => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.letterSpacing = `${spacing}px`;
    ctx.fillText(text, x, y);
    return ctx.measureText(text).width;
  };
  const wrap = (text, x, y, width, leading, font, color) => {
    ctx.font = font;
    ctx.letterSpacing = "0px";
    let line = "";
    for (const word of text.split(" ")) {
      if (line && ctx.measureText(`${line} ${word}`).width > width) {
        write(line, x, y, font, color);
        line = word;
        y += leading;
      } else line = line ? `${line} ${word}` : word;
    }
    write(line, x, y, font, color);
    return y;
  };
  const rule = (x, y, x2, color = LINE, dash = []) => {
    ctx.beginPath();
    ctx.setLineDash(dash);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  return { write, wrap, rule };
}

/** One cobalt tape. Adjacent H cells fuse, so each ivory block is one stay in Helpful. */
function strip(ctx, { write }, name, trace, steps, top) {
  const n = trace.length, cell = COLUMN / Math.max(n, 5), tall = 88, inset = 7;
  write(`Synthetic history ${name}`, LEFT, top - 34, sans(22, 620), INK, "left", -0.5);
  write(trips(steps.length), LEFT + COLUMN, top - 32, serif(34, 440, "italic"), BLUE, "right", -1);
  ctx.fillStyle = BLUE;
  ctx.fillRect(LEFT, top, cell * n, tall);
  for (let i = 0; i < n; i++) {
    const letter = trace[i], x = LEFT + i * cell, opens = trace[i - 1] !== "H", closes = trace[i + 1] !== "H";
    ctx.lineWidth = 1.5;
    if (letter === "H") {
      ctx.fillStyle = IVORY;
      ctx.fillRect(x + (opens ? inset : 0), top + inset, cell - (opens ? inset : 0) - (closes ? inset : 0), tall - 2 * inset);
      const index = steps.indexOf(i + 1);
      if (index !== -1) {
        ctx.fillStyle = BUTTER;
        ctx.fillRect(x + inset, top - 22, cell - 2 * inset, 22);
        write(`RETURN ${index + 1}`, x + cell / 2, top - 6, mono(cell < 90 ? 12 : 13), INK, "center");
      }
    } else if (letter === "N") {
      ctx.fillStyle = IVORY;
      ctx.fillRect(x + inset, top + inset, cell - 2 * inset, tall - 2 * inset);
      ctx.strokeStyle = RUST;
      ctx.strokeRect(x + inset + 5, top + inset + 5, cell - 2 * inset - 10, tall - 2 * inset - 10);
      ctx.strokeRect(x + inset + 9, top + inset + 9, cell - 2 * inset - 18, tall - 2 * inset - 18);
    } else {
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = "#ffffffa6";
      ctx.strokeRect(x + inset + 1, top + inset + 1, cell - 2 * inset - 2, tall - 2 * inset - 2);
      ctx.setLineDash([]);
    }
    write(letter, x + cell / 2, top + tall / 2 + 16, sans(44, 640), { H: BLUE, N: RUST, R: "#dbe4ff" }[letter], "center");
    write(i + 1, x + cell / 2, top + tall + 23, mono(14), MUTED, "center");
  }
}

function receipt(ctx, { write, wrap, rule }, tale) {
  const { first, second, changed, steps } = tale;
  const wide = 640, tall = 750, pad = 40, right = wide - pad, middle = right - 192;
  ctx.save();
  ctx.translate(884, 142);
  ctx.rotate(-0.014);
  ctx.beginPath();
  for (let x = 8; x < wide; x += 12) ctx.arc(x, 0, 3.5, Math.PI, 0, true);
  ctx.lineTo(wide, tall);
  for (let x = wide - 8; x > 0; x -= 12) ctx.arc(x, tall, 3.5, 0, Math.PI, true);
  ctx.closePath();
  ctx.shadowColor = "#0e204d33";
  ctx.shadowBlur = 34;
  ctx.shadowOffsetX = 6;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = IVORY;
  ctx.fill();
  ctx.shadowColor = "transparent";

  write("SAVED FIELDS", pad, 56, mono(15), INK, "left", 1.4);
  ctx.fillStyle = INK;
  for (let i = 0; i < 22; i++) ctx.fillRect(right - 4 * i - 1.5, 43, 1.5, 14);
  write(tale.verdict, pad - 2, 116, serif(47, 440), changed.length ? RUST : BLUE, "left", -1.9);
  wrap(tale.detail, pad, 152, wide - 2 * pad, 25, sans(18.5), INK);

  write("A", middle, 221, mono(15), MUTED, "right");
  write("B", right, 221, mono(15), MUTED, "right");
  rule(pad, 234, right, LINE, [3, 3]);
  Object.keys(labels).forEach((key, i) => {
    const y = 234 + i * 48, differs = changed.includes(key), color = differs ? RUST : INK;
    if (differs) {
      ctx.fillStyle = BUTTER;
      ctx.fillRect(pad - 12, y + 1, wide - 2 * pad + 24, 46);
    }
    write(labels[key], pad, y + 30, sans(18.5, differs ? 620 : 480), color, "left", -0.2);
    write(value(first[key]), middle, y + 30, mono(15.5), color, "right");
    write(value(second[key]), right, y + 30, mono(15.5), color, "right");
    rule(pad, y + 48, right);
  });

  write("Returns to Helpful", pad, 622, sans(18.5, 620), INK, "left", -0.2);
  write("NOT A SAVED FIELD", pad, 648, mono(13), RUST, "left", 1.1);
  steps.forEach((list, i) => write(list.length, i ? right : middle, 652, serif(58, 420), BLUE, "right", -2));
  rule(pad, 676, right, LINE, [3, 3]);
  wrap("First and latest skip Needs More Ratings. A dash means there’s no entry.", pad, 705, wide - 2 * pad, 21, sans(15), MUTED);
  ctx.restore();
}

/**
 * Draw two synthetic histories and the seven fields each would leave behind.
 * @param {string} a History A @param {string} b History B, the same length as A
 * @returns {Promise<Blob>} A 1600 × 1000 PNG
 */
export async function comparisonPrint(a, b) {
  const tale = compareHistories(a, b);
  const fonts = [serif(96), serif(96, 420, "italic"), sans(20), sans(20, 640), mono(15)];
  await Promise.all(fonts.map(font => document.fonts.load(font))).catch(() => {});

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  const tools = pen(ctx), { write, rule } = tools;
  ctx.fillStyle = SKY;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.translate(LEFT - 7, 55);
  ctx.fillStyle = INK;
  ctx.fill(new Path2D("M7 9 18 5v24L7 34zm13-4 5 6v24l-5-6zm7 6 7-4v24l-7 4z"));
  ctx.restore();
  write("Between", LEFT + 39, 86, sans(33, 700), INK, "left", -2.2);
  const tag = "HYPOTHETICAL HISTORIES";
  ctx.font = mono(16);
  ctx.letterSpacing = "1.4px";
  const tagWidth = ctx.measureText(tag).width + 34;
  ctx.fillStyle = BUTTER;
  ctx.fillRect(W - LEFT - tagWidth, 56, tagWidth, 40);
  write(tag, W - LEFT - 17, 82, mono(16), INK, "right", 1.4);

  rule(LEFT, 163, LEFT + 34, INK);
  write("X COMMUNITY NOTES  /  HISTORY LAB", LEFT + 48, 168, mono(15), INK, "left", 1.3);
  let size = 96;
  const spans = () => tale.head.map((line, i) => {
    ctx.font = serif(size, 420, i ? "italic" : "");
    ctx.letterSpacing = `${-0.048 * size}px`;
    return ctx.measureText(line).width;
  });
  size = Math.floor(size * Math.min(1, (COLUMN + 30) / Math.max(...spans())));
  tale.head.forEach((line, i) => write(line, LEFT - 4, 260 + i * 90, serif(size, 420, i ? "italic" : ""), INK, "left", -0.048 * size));
  write(`Compare the seven fields saved after ${a.length} scoring ${a.length === 1 ? "run" : "runs"}.`, LEFT, 404, sans(20.5), INK, "left", -0.2);
  write("A return means reaching Helpful again after leaving it.", LEFT, 433, sans(20.5), MUTED, "left", -0.2);

  let x = LEFT;
  for (const [letter, color] of [["H", BLUE], ["R", MUTED], ["N", RUST]]) {
    ctx.setLineDash(letter === "R" ? [3, 3] : []);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 0.75, 470.75, 25, 27);
    ctx.setLineDash([]);
    write(letter, x + 13, 490, mono(16), color, "center");
    const name = letter === "R" ? `${status.R} (NMR)` : status[letter];
    x += 36 + write(name, x + 36, 491, sans(17.5), INK, "left", -0.2) + 30;
  }

  strip(ctx, tools, "A", a, tale.steps[0], 574);
  strip(ctx, tools, "B", b, tale.steps[1], 776);
  receipt(ctx, tools, tale);

  rule(LEFT, 922, W - LEFT);
  write("Independent study · Synthetic examples · No affiliation with X", LEFT, 960, sans(17.5), INK, "left", -0.2);
  write(`fuadsn.github.io/between/#lab/${a}/${b}`, W - LEFT, 960, mono(17), INK, "right", 0.4);

  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("PNG export failed")), "image/png");
  });
}
