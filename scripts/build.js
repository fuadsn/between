import { build } from "esbuild";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));

// Everything the application needs travels with the HTML. The social preview
// is fetched only by link unfurlers. Rebuilding never copies an input archive.
async function bundle(entry, extra = {}) {
  const { outputFiles } = await build({
    entryPoints: [entry], bundle: true, write: false, minify: true,
    format: "iife", target: ["es2022", "safari16.4"], charset: "utf8",
    loader: { ".woff2": "dataurl", ".svg": "dataurl", ".webp": "dataurl", ".png": "dataurl" },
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
    "Typefaces · IBM Plex Mono, Newsreader and Schibsted Grotesk",
  );
  return content.join("\n\n").replaceAll("&", "&amp;").replaceAll("<", "&lt;");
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

const values = { policy, icon, css, script, data, lab, method: method.replace("{{licenses}}", () => licenses), symbols };
const html = template.replace(/\{\{(\w+)}}/g, (_, field) => {
  if (!Object.hasOwn(values, field)) throw Error(`Missing template value: ${field}`);
  return values[field];
});
await rm("dist", { recursive: true, force: true });
await mkdir("dist");
await writeFile("dist/index.html", html);
if (existsSync("docs/social.png")) await cp("docs/social.png", "dist/social.png");
console.log(`Between · self-contained HTML · ${Math.ceil(Buffer.byteLength(html) / 1024)} KiB`);
