import { build } from "esbuild";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import cohort from "../data/cohort.json" with { type: "json" };
import { layOut } from "../src/threads.js";
import { columns, comparisonView, monthName, number, percent } from "../src/months.js";
import { experiment, variants } from "../src/fields.js";
import { status } from "../src/comparison.js";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));

// Everything the application needs travels with the HTML. The social preview
// is fetched only by link unfurlers. Rebuilding never copies an input archive.
async function bundle(entry, extra = {}) {
  const { outputFiles } = await build({
    entryPoints: [entry], bundle: true, write: false, minify: true,
    format: "iife", target: ["es2022", "safari16.4"], charset: "utf8",
    loader: { ".woff2": "dataurl" },
    ...extra,
  });
  return outputFiles[0].text.trim();
}

async function credits() {
  const licenses = (await readdir("public/fonts")).filter(name => name.endsWith(".txt")).sort();
  const content = await Promise.all(licenses.map(name => readFile(`public/fonts/${name}`, "utf8")));
  content.unshift(
    "Between · Independent study by Fuad\n" + await readFile("LICENSE", "utf8"),
    "Status model: an independent implementation of seven bookkeeping fields in X Corp.’s Community Notes updater. The original source is available under Apache 2.0. The aggregate data comes from X’s 30 December 2026 export, with the 29 December export used for the one-day comparison.",
    await readFile("docs/apache-2.0.txt", "utf8"),
    "Typefaces · IBM Plex Mono and Schibsted Grotesk",
  );
  return content.join("\n\n").replaceAll("&", "&amp;").replaceAll("<", "&lt;");
}

// For readers without scripts, draw the same 1,332 threads as half ellipses.
// Batch the arcs by brightness so the drawing needs just eight SVG paths.
function stillThreads({ months }) {
  const { days } = months.find(month => month.month === "2024-09");
  const [, threads] = layOut({ days, out: 0 });
  const layers = Array(8).fill("");
  for (let i = 0; i < threads.length; i += 4) {
    const width = Math.round(590 + 675 * threads[i] ** 2);
    layers[Math.floor(threads[i + 2] * layers.length)] += `M0 0A${width} 500 0 0 1 0 1000`;
  }
  return layers.map((d, i) => `<path d="${d}" opacity="${(.19 + .56 * (i / layers.length) ** 3).toFixed(2)}"/>`).join("");
}

// Keep every monthly count readable in a script-free copy of the page.
function monthlyData({ months }) {
  const totals = { laterChange: 0, bothHelpful: 0, firstHelpful: 0, total: 0 };
  const headings = columns.map(({ label }) => `<th scope="col">${label}</th>`).join("");
  function row(label, values) {
    const cells = columns.slice(1).map(({ value, rate }) => {
      const n = value(values);
      if (!rate) return `<td>${number(n)}</td>`;
      return `<td class="rate" style="--share:${100 * n}%">${percent(n, 1)}</td>`;
    });
    return `<tr><th scope="row">${label}</th>${cells.join("")}</tr>`;
  }
  const readings = [];
  const rows = months.map(m => {
    for (const key of Object.keys(totals)) totals[key] += m[key];
    // A plain #data/YYYY-MM link should also make sense without the chart.
    readings.push(`<p class="month-reading" id="data/${m.month}" tabindex="-1"><b>${monthName(m.month)}</b>
      ${number(m.laterChange)} of ${number(m.bothHelpful)} notes with Helpful at both ends had a later status change (${percent(m.laterChange, m.bothHelpful)}).</p>`);
    return row(monthName(m.month, "short"), m);
  });
  // The method compares the opening cohort with the full window. Use the
  // same UTC counts as the monthly table, including without JavaScript.
  const september = months.find(m => m.month === "2024-09");
  const evidence = [
    ["Written", "total"], ["First rated Helpful", "firstHelpful"],
    ["Helpful at both ends", "bothHelpful"], ["Of those, changed later", "laterChange"],
  ].map(([label, key]) => `<tr role="row"><th scope="row" role="rowheader">${label}</th>` +
    `<td role="cell">${number(september[key])}</td><td role="cell">${number(totals[key])}</td></tr>`);
  return {
    table: `<thead><tr>${headings}</tr></thead><tbody>${rows.join("\n")}</tbody><tfoot>${row("All", totals)}</tfoot>`,
    readings: readings.join("\n"),
    evidence: evidence.join("\n"),
  };
}

const [worker, css, template, licenses, icon, data, lab, method, symbols] = await Promise.all([
  bundle("src/worker.js"),
  bundle("src/main.css"),
  readFile("src/index.html", "utf8"),
  credits(),
  readFile("public/icon.svg", "base64"),
  ...["data", "lab", "method", "symbols"].map(name => readFile(`src/${name}.html`, "utf8")),
]);
const script = await bundle("src/main.js", { define: { ARCHIVE_WORKER: JSON.stringify(worker) } });
const digest = createHash("sha256").update(script).digest("base64");
const policy = [
  "default-src 'none'", `script-src 'sha256-${digest}'`, "worker-src blob:",
  "style-src 'unsafe-inline'", "img-src data: blob:", "font-src data:",
  "base-uri 'none'", "form-action 'none'",
].join("; ");

const { table, readings, evidence } = monthlyData(cohort);
const example = ["2024-09", "2024-12"].map(key => cohort.months.find(m => m.month === key));
const returns = comparisonView(...example, "returns");
const departures = comparisonView(...example, "departures");

// Keep the six hypothetical record formats separate from observed counts.
// The plain edition lists every result. The live edition recomputes each one
// from the scoring model when the reader first tries it.
const options = Object.entries(variants);
const plain = options.map(([field, { label }]) => `<div id="extra/${field}">
  <dt>${label}</dt><dd>${number(experiment(field).histories)}</dd></div>`).join("");
const choices = options.map(([field, { label }]) => `<label>
  <input type="radio" name="extra" value="${field}"${field === "none" ? " checked" : ""}>
  <span>${label}</span></label>`).join("");
const plots = Object.entries(status).map(([key, label]) => `<figure>
  <div class="dot-map" aria-hidden="true">
    <canvas id="dots-${key}" width="486" height="486"></canvas><i></i>
  </div>
  <figcaption><span><i>Ends ${label}</i><abbr aria-hidden="true" title="${label}">Ends ${key}</abbr></span><b></b> of 6,561</figcaption></figure>`).join("");
const values = {
  policy, icon, css, script, symbols, stillThreads: stillThreads(cohort),
  lab: lab.replace("{{extra-table}}", plain).replace("{{extra-choices}}", choices)
    .replace("{{extra-plots}}", plots),
  data: data.replace("{{table}}", table).replace("{{readings}}", readings)
    .replace("{{pair}}", returns.chart).replace("{{departures}}", departures.chart)
    .replace("{{calculations}}", returns.math + departures.math),
  method: method.replace("{{evidence}}", evidence).replace("{{licenses}}", () => licenses),
};
const html = template.replace(/\{\{(\w+)}}/g, (_, field) => {
  if (!Object.hasOwn(values, field)) throw Error(`Missing template value: ${field}`);
  return values[field];
});
await rm("dist", { recursive: true, force: true });
await mkdir("dist");
await writeFile("dist/index.html", html);
if (existsSync("docs/social.png")) await cp("docs/social.png", "dist/social.png");
console.log(`Between · self-contained HTML · ${Math.ceil(Buffer.byteLength(html) / 1024)} KiB`);
