import { chromium } from "@playwright/test";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { stripVTControlCharacters } from "node:util";
import { family } from "../src/count.js";
import { readLink } from "../src/link.js";

// The last look before Pages: inspect dist/ exactly as it will be published, then
// use it offline. Never writes to it. To check a copy: npm run check -- <folder>
const dist = resolve(process.argv[2] ?? fileURLToPath(new URL("../dist", import.meta.url)));
process.chdir(fileURLToPath(new URL("../", import.meta.url)));

const problems = new Set();
const report = problem => void problems.add(problem);
const json = async path => JSON.parse(await readFile(path, "utf8"));
const sha256 = (data, encoding = "hex") => createHash("sha256").update(data).digest(encoding);
const kib = bytes => `${Math.ceil(bytes / 1024)} KiB`;

const [{ homepage: site, repository }, cohort, oracle] =
  await Promise.all(["package.json", "data/cohort.json", "data/oracle.json"].map(json));
const repo = repository.replace("github:", "https://github.com/");

// Every address in the page starts with one of these. Add to the list on purpose.
const addresses = [
  site, repo, cohort.source,
  `https://github.com/twitter/communitynotes/blob/${oracle.revision}/`,
  "https://x.com/i/communitynotes/",
  "http://www.w3.org/", // Namespaces, never fetched.
];

function checkAddress(url) {
  if (url !== "https://github.com/fuadsn" && !addresses.some(start => url.startsWith(start))) {
    report(`Unexpected address ${url}. Remove it, or list it in scripts/check.js.`);
  }
  const page = url.split(site)[1]?.split("#")[0];
  if (page && page !== "social.png") report(`${url} is broken. dist/ has no ${page}.`);
  const file = url.startsWith(repo) && url.match(/\/(?:blob|tree)\/main\/([^#?]+)/)?.[1];
  if (file && !existsSync(file)) report(`${url} is broken. This repository has no ${file}.`);
}

function checkLink(href, ids) {
  if (/^https?:/.test(href)) checkAddress(href);
  else if (href?.startsWith("#")) {
    // Either an element or an experiment the page can restore, such as #lab/HHH/HRH.
    if (!ids.includes(href.slice(1)) && !readLink(href)) report(`Link ${href} has no target on the page.`);
  } else if (!href?.startsWith("data:")) report(`Link "${href}" breaks once published. Use https:// or #id.`);
}

/** Exactly two files are published. Anything else is a leftover or a leak. */
async function readDist() {
  const files = { "index.html": null, "social.png": null };
  for (const entry of await readdir(dist, { withFileTypes: true }).catch(() => [])) {
    if (entry.isFile() && Object.hasOwn(files, entry.name)) files[entry.name] = await readFile(join(dist, entry.name));
    else report(`Unexpected ${entry.name} in dist/. Publish only index.html and social.png, as plain files.`);
  }
  if (!files["index.html"]) report("index.html is missing. Run npm run build.");
  if (!files["social.png"]) report("social.png is missing. Add docs/social.png, then run npm run build.");
  return Object.values(files);
}

function checkPreview(png) {
  const text = (start, end) => png.toString("latin1", start, end);
  if (text(0, 8) !== "\x89PNG\r\n\x1a\n" || text(12, 16) !== "IHDR" || text(png.length - 8, png.length - 4) !== "IEND") {
    return report("social.png is not a complete PNG. Export it again.");
  }
  const size = `${png.readUInt32BE(16)}×${png.readUInt32BE(20)}`;
  if (size !== "1200×630") report(`social.png is ${size}. Export it at 1200×630.`);
  if (png.length > 4_000_000) report(`social.png is ${kib(png.length)}. Keep it within 4 MB.`);
  checkPaths("social.png", text());
}

function checkPaths(name, text) {
  const path = text.match(/(?:[\\/](?:Users|home)[\\/]|\/var\/folders\/)[\w.\\/-]{0,40}/)?.[0];
  if (path) report(`${name} contains a path from a computer: ${path}`);
}

/** The policy allows our inline script by hash and gives nothing network access. */
function checkPolicy(html) {
  const hashes = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
    .map(([, code]) => `'sha256-${sha256(code, "base64")}'`);
  const rules = html.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/)?.[1].split(/;\s*/) ?? [];
  if (!rules.includes("default-src 'none'")) report("The content policy must include default-src 'none'.");
  if (!hashes.length || !rules.includes(`script-src ${hashes.join(" ")}`)) {
    report("The content policy must allow exactly the page's script, by hash. Rebuild; never edit dist/ by hand.");
  }
  for (const [name, ...sources] of rules.map(rule => rule.split(/\s+/))) {
    for (const source of sources) {
      if (/^(?:'none'|'unsafe-inline'|'sha256-.+'|data:|blob:)$/.test(source)) continue;
      report(`The content policy lets ${name} use ${source}. Allow only embedded content.`);
    }
  }
}

/** Match embedded files to their originals. Return the rest: our own markup, styles, code and data. */
async function setAsideFiles(html) {
  const originals = new Map();
  for (const entry of await readdir("public", { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name);
    if (entry.isFile()) originals.set(sha256(await readFile(path)), path);
  }
  const embedded = new Set();
  let rest = html.replace(/data:([\w.+/-]+);base64,([\w+/=]+)/g, (_, type, data) => {
    const path = originals.get(sha256(Buffer.from(data, "base64")));
    if (path) embedded.add(path);
    else report(`An embedded ${type} matches no file in public/. Run npm run build.`);
    return "";
  });
  const fonts = [...originals.values()].filter(path => path.endsWith(".woff2"));
  for (const font of fonts) if (!embedded.has(font)) report(`${font} is not embedded in the page.`);

  // Licenses appear word for word. Only inside them may an address such as apache.org appear.
  const licenses = new Set(["LICENSE", "docs/apache-2.0.txt", ...fonts.map(font => font.replace(/-latin.*/, "-license.txt"))]);
  for (const file of licenses) {
    const license = existsSync(file)
      && (await readFile(file, "utf8")).replaceAll("&", "&amp;").replaceAll("<", "&lt;");
    if (license && html.includes(license)) rest = rest.replace(license, "");
    else report(`The page must include the full text of ${file}.`);
  }
  return rest;
}

function checkText(text) {
  for (const [name] of text.matchAll(/\{\{\s*\w+\s*}}|\bARCHIVE_WORKER\b/g)) report(`The build left ${name} unresolved.`);
  for (const [url] of text.matchAll(/\b(?:https?|wss?|file):\/\/[^\s"'`<>()\\]+/gi)) checkAddress(url);
  checkPaths("index.html", text);

  // Raw rows carry note IDs (19 digits), participant IDs (64 hex digits) and times in
  // milliseconds (13 digits); minifying can turn a long number into hex or 123e4. Hashes
  // we cite and counts we compute look much the same, so account for each one exactly.
  const hashes = [
    oracle.revision, cohort.sha256,
    ...Object.values(oracle.sourceSha256), ...Object.values(oracle.sha256ByLength),
  ];
  const counts = new Set();
  for (let runs = 3; runs <= 64; runs++) {
    const { total, distribution } = family(runs);
    for (const count of [total, ...distribution.map(group => group.count)]) counts.add(Number(count));
  }
  const unexplained = hashes.reduce((rest, hash) => rest.replaceAll(hash, ""), text);
  // Decimals and BigInt literals (123n) cannot be imported IDs.
  const long = /[\da-f]{32,}|\b0x[\da-f]{11,16}(?![\da-fn])|(?<![\d.])\d{13,19}(?:e\d+)?(?![\dn])/gi;
  for (const [id] of unexplained.matchAll(long)) {
    if (counts.has(Number(id))) continue;
    report(`${id.slice(0, 8)}… (${id.length} characters) looks like a raw ID or timestamp. Publish aggregates only.`);
  }
}

/** Check every link, label and description in the markup. Return the IDs they can use. */
function checkMarkup(html) {
  const markup = html.replace(/(<(script|style)>)[\s\S]*?(?=<\/\2>)/g, "$1");
  const values = pattern => [...markup.matchAll(pattern)].map(([, value]) => value);
  const ids = values(/\sid="([^"]*)"/g);
  for (const id of ids.filter((id, i) => ids.indexOf(id) !== i)) report(`More than one element has the ID ${id}.`);
  for (const href of values(/\shref="([^"]*)"/g)) checkLink(href, ids);
  for (const id of values(/\s(?:for|aria-(?:controls|describedby|labelledby))="([^"]*)"/g).flatMap(list => list.split(" "))) {
    if (!ids.includes(id)) report(`A label or description refers to #${id}, which does not exist.`);
  }
  for (const tag of [`<link rel="canonical" href="${site}">`, `<meta property="og:image" content="${site}social.png">`]) {
    if (!markup.includes(tag)) report(`The page needs ${tag}`);
  }
  return ids;
}

/** The page sends readers to these notes, so links between them must work too. */
async function checkDocs(ids = []) {
  const notes = (await readdir("docs")).filter(name => name.endsWith(".md")).map(name => `docs/${name}`);
  for (const note of ["README.md", ...notes].filter(path => existsSync(path))) {
    const text = (await readFile(note, "utf8")).replace(/```[\s\S]*?```/g, "");
    for (const [, path] of text.matchAll(/(?:]\(|\s(?:src|href)=")(?!\w+:|#)([^)"#\s]+)/g)) {
      if (!existsSync(join(dirname(note), path))) report(`${note} links to ${path}, which does not exist.`);
    }
    for (const [url] of text.matchAll(/https:\/\/fuadsn\.github\.io\/between\/#[^)"\s]+/g)) {
      const hash = new URL(url).hash;
      if (!readLink(hash) && !ids.includes(hash.slice(1))) report(`${note} links to an unknown selection: ${hash}.`);
    }
  }
}

/** Use each part of the page once. tests/ covers behaviour; this listens for requests and errors. */
async function smoke(ids) {
  const index = pathToFileURL(join(dist, "index.html")).href;
  const browser = await chromium.launch().catch(error =>
    report(`Chromium did not start (${brief(error.message)}). Run npx playwright install chromium.`));
  if (!browser) return;
  const page = await browser.newPage({ offline: true, reducedMotion: "reduce" });
  page.setDefaultTimeout(15_000);
  const find = selector => page.locator(selector);

  const parts = {
    async start() {
      await page.goto(index);
      await find("#record[data-step]").waitFor();
    },
    async hero() {
      await find("#record .onward").first().click();
      await find("#record[data-step='2']").waitFor();
      await find('input[name="tell"][value="score"]').check();
      await find('input[name="tell"][value="change"]').check();
    },
    async chart() {
      const readings = new Set();
      for (const clock of await find(".clocks label").all()) {
        await clock.click();
        readings.add(await find("#chart-current").textContent());
      }
      if (readings.size < 3) throw Error("the three clocks do not give three readings");
      await find("#next-month").click();
      const drawn = await find("#marks").evaluate(canvas =>
        canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data.some(Boolean));
      if (!drawn) throw Error("the canvas is blank");
      await page.goto(index + "#data/2024-12/change/4");
      await page.locator("#day-result", { hasText: "160 of 265 changed later 60.4%" }).waitFor();
      await find("#prev-day").click();
      if (await find("#day").inputValue() !== "3") throw Error("day selection did not move");
    },
    async comparison() {
      await page.goto(index + "#compare/2024-09/2024-12");
      await page.locator(".measure-return b", { hasText: "23.8 percentage points apart" }).waitFor();
      await find("#view-departures").check();
      await find("#swap-months").click();
      const totals = await find(".outcomes tr.n td").allTextContents();
      if (totals.join("/") !== "7,138/3,354") throw Error("departure lower bounds do not follow the month selectors");
      await find("#all-months summary").click();
      await find("#month-table thead button").nth(2).click();
      if (await find("#month-table tbody th").first().textContent() !== "Dec 2024") throw Error("monthly sort failed");
    },
    async lab() {
      await find("#replay-example").click();
      await find('#lab[data-step="3"] #fields .different').waitFor();
      await find('#replay-steps [value="4"]').check();
      if (await find("#fields .different").count()) throw Error("the records should agree at step 4");
      await find('#replay-steps [value="5"]').check();
      await find('#trace-b [role="radiogroup"]').nth(1).locator('[value="N"]').check();
      await find("#verdict[data-different]").waitFor();
      await find("#growth summary").click();
      await find("#runs").press("End");
      await page.locator("#run-count", { hasText: "64" }).waitFor();
    },
    async experiment() {
      await find("#extra-heading").click();
      await page.locator("#unknown-count", { hasText: "18,010" }).waitFor();
      await find("#extra-four").click();
      await page.locator("#matches-heading", { hasText: "43 histories" }).waitFor();
      const split = await find("#match-groups span").allTextContents();
      if (split.join("/") !== "1 history/10 histories/24 histories/8 histories") throw Error("incorrect return counts");
      await find("#match-groups a").last().click();
      await find('#lab[data-a="HNHNHNHNH"][data-b="HNRNRNRNH"]').waitFor();
      await find("#map-history").click();
      await find('#extra-options [value="three"]:checked').waitFor();
      await find("#dot-index").press("End");
      if (await find(".sample code").first().textContent() !== "NNNNNNNNN") throw Error("last map cell was not selected");
    },
    async dialog() {
      await find("#method-open").click();
      await find("#run-checks").click();
      await find("#digests").waitFor();
      await page.keyboard.press("Escape");
      await find("#method").waitFor({ state: "hidden" });
    },
    async links() {
      // Includes any the script added or changed during use.
      const links = await find("a").evaluateAll(all => all.map(link => link.getAttribute("href")));
      for (const href of links) checkLink(href, ids);
    },
  };

  let part;
  const saw = message => report(`${part}: ${brief(message)}`);
  page.on("request", request => {
    const url = request.url();
    if (url !== index && !/^(?:blob|data):/.test(url)) saw(`requested ${url}`);
  });
  page.on("websocket", socket => saw(`opened ${socket.url()}`));
  page.on("console", message => saw(`console ${message.type()}: ${message.text()}`));
  page.on("pageerror", error => saw(`uncaught ${error}`));
  for (part of Object.keys(parts)) {
    try {
      await parts[part]();
    } catch (error) {
      saw(error.message);
      if (part === "start") break;
    }
  }
  await browser.close();
}

/** Browser messages run long. Keep the first sentence, or the element a timeout was waiting for. */
function brief(message) {
  const text = stripVTControlCharacters(message);
  const element = text.match(/waiting for (locator\(.+)/)?.[1];
  const line = element ? `gave up waiting for ${element}` : text.split(/\.?\n|\. /)[0];
  return line.length > 160 ? `${line.slice(0, 160)}…` : line;
}

const [html, png] = await readDist();
let ids;
if (png) checkPreview(png);
if (html) {
  if (html.length > 1024 ** 2) report(`index.html is ${kib(html.length)}. The budget is 1024 KiB.`);
  const text = html.toString();
  checkPolicy(text);
  checkText(await setAsideFiles(text));
  ids = checkMarkup(text);
  await smoke(ids);
}
await checkDocs(ids);

if (problems.size) {
  console.error(["Not ready to publish:", ...problems].join("\n  × "));
  process.exitCode = 1;
} else {
  console.log(`Between · ready to publish · HTML ${kib(html.length)} · preview ${kib(png.length)} · no requests or errors`);
}
