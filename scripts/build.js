import { build } from "esbuild";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import cohort from "../data/cohort.json" with { type: "json" };
import { layOut } from "../src/threads.js";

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
  const columns = ["laterChange", "bothHelpful", "firstHelpful", "total"];
  const totals = Object.fromEntries(columns.map(key => [key, 0]));
  const month = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", year: "numeric" });
  const full = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
  const number = n => n.toLocaleString("en-US");
  const share = m => `${(100 * m.laterChange / m.bothHelpful).toFixed(1)}%`;
  function row(label, values) {
    const cells = columns.map(key => `<td>${number(values[key])}</td>`).join("");
    return `<tr><th scope="row">${label}</th><td>${share(values)}</td>${cells}</tr>`;
  }
  const readings = [];
  const rows = months.map(m => {
    for (const key of columns) totals[key] += m[key];
    const when = new Date(`${m.month}-01T00:00:00Z`);
    // A plain #data/YYYY-MM link should also make sense without the chart.
    readings.push(`<p class="month-reading" id="data/${m.month}" tabindex="-1"><b>${full.format(when)}</b>
      ${number(m.laterChange)} of ${number(m.bothHelpful)} notes with Helpful at both ends had a later status change (${share(m)}).</p>`);
    return row(month.format(when), m);
  });
  return {
    table: `<tbody>${rows.join("\n")}</tbody><tfoot>${row("All", totals)}</tfoot>`,
    readings: readings.join("\n"),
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

const { table, readings } = monthlyData(cohort);
const values = {
  policy, icon, css, script, lab, symbols, stillThreads: stillThreads(cohort),
  data: data.replace("{{table}}", table).replace("{{readings}}", readings),
  method: method.replace("{{licenses}}", () => licenses),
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
