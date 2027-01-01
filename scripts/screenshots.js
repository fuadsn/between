import { chromium } from "playwright";
import { copyFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const index = new URL("../dist/index.html", import.meta.url).href;
await mkdir("docs", { recursive: true });
const browser = await chromium.launch();

async function open(width, height, fragment = "") {
  const page = await browser.newPage({ viewport: { width, height }, offline: true, reducedMotion: "reduce" });
  await page.goto(index + fragment);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

// Use the opening's actual drawing. Keep the finding inside the center
// square so previews can crop the sides without cutting off a line.
async function cover() {
  const page = await open(1200, 630);
  await page.evaluate(() => {
    const words = document.querySelector(".beat .words");
    const topic = document.createElement("p");
    topic.className = "setup";
    topic.textContent = "X’s Community Notes · September 2024";
    const sample = document.createElement("p");
    sample.textContent = "21.0% of 6,345 with Helpful at both ends.\nInferred under X’s published rules.";
    words.replaceChildren(topic, words.querySelector("h1"), sample);
  });
  await page.addStyleTag({ content: `
    html:root { --gutter: 44px; --mast: 112px; }
    .mast nav, .stage :is(.pole, .caption, .tally) { display: none; }
    .brand { font-size: 32px; }
    .story { --x: 235px; --first: 46px; --last: 584px; --gap: 75px; }
    .story .words { font-size: 24px; }
    .story .words p { white-space: pre-line; line-height: 1.25; }
    .story h1 { --size: 178px; margin-block: .29em .31em; }
  ` });
  await page.evaluate(async () => {
    await document.fonts.ready;
    // Let layout update, then the drawing's resize observer and its paint.
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    // A stale drawing can obscure the headline without changing the PNG size.
    const canvas = document.querySelector(".stage canvas");
    const ctx = canvas.getContext("2d");
    const range = document.createRange();
    const walk = document.createTreeWalker(document.querySelector(".beat .words"), NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      if (!walk.currentNode.data.trim()) continue;
      range.selectNodeContents(walk.currentNode);
      for (const line of range.getClientRects()) {
        if (!line.width) continue;
        if (line.left < 285 || line.right > 915) throw Error("Cover copy escapes the square crop");
        const y = Math.floor(line.top + line.height / 2);
        const pixels = ctx.getImageData(line.left, y, line.width, 1).data;
        if (pixels.some((n, i) => i % 4 === 3 && n > 20)) throw Error("Threads cross the cover copy");
      }
    }
    if (!ctx.getImageData(930, 0, 270, 630).data.some(Boolean)) throw Error("Missing cover artwork");
  });
  await page.screenshot({ path: "docs/social.png" });
  await copyFile("docs/social.png", "dist/social.png");
  await page.close();
}

async function artwork(fragment, selector, name) {
  const page = await open(1440, 900, fragment);
  const [file] = await Promise.all([page.waitForEvent("download"), page.locator(selector).click()]);
  if (file.suggestedFilename() !== `between-${fragment.slice(1).replace(/^(lab|compare)\//, "").replaceAll("/", "-")}.png`) {
    throw Error(`Wrong selection for ${name}: ${file.suggestedFilename()}`);
  }
  await file.saveAs(`docs/${name}.png`);
  await page.close();
}

try {
  await Promise.all([
    cover(),
    artwork("#lab/HHHRH/HRHRH", "#save-print", "comparison"),
    artwork("#compare/2024-09/2024-12/departures", "#save-months", "departures"),
    artwork("#extra/three/HNRNRNRNH", "#save-extra", "experiment"),
  ]);
  console.log("Rendered the cover, history pair, departures and field experiment from the offline build.");
} finally {
  await browser.close();
}
