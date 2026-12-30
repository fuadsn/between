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

// Crop the two original impressions for social previews. The question stays
// between them, even when a client takes a square from the middle of the card.
async function cover() {
  const page = await open(1200, 630);
  await page.evaluate(() => {
    const find = s => document.querySelector(s);
    const heading = find("h1");
    heading.innerHTML = "Did it <em>stay?</em>";
    const credit = document.createElement("p");
    credit.innerHTML = "<strong>6,345</strong>Community<br>Notes with<br>both stamps";
    document.body.replaceChildren(find(".symbols"), find(".ticket"), find("header .brand"), heading, credit);
  });
  await page.addStyleTag({ content: `
    body { width:1200px; height:630px; overflow:hidden; background:var(--blush); }
    .ticket, h1 { transform:rotate(4deg); position:absolute; }
    .ticket { inset:0; filter:drop-shadow(.5px 3px 2px #42261241) drop-shadow(6px 16px 22px #44281c35); }
    .ticket:before, .grip, .crease, .printed { display:none !important; }
    .sheet { position:absolute; left:280px; width:640px; height:350px; padding:0; }
    .start { bottom:420px; }
    .end { top:418px; }
    .ink, .end .ink { margin:0; width:480px; height:140px; position:absolute; left:80px; }
    .start .ink { bottom:45px; transform:rotate(-7deg); }
    .end .ink { top:36px; transform:rotate(1.6deg); }
    .sheet:after { background-size:224px; }
    .start:before, .end:before {
      bottom:14px; height:6px; background:radial-gradient(circle at 50%,#201d19 1.4px,transparent 1.8px) 0 0/12px 6px;
      opacity:.65;
    }
    .end:before { top:14px; }
    h1 {
      inset:208px 0 auto; font:430 132px/208px var(--display); text-align:center;
      letter-spacing:-.045em; word-spacing:.03em;
    }
    .brand { position:absolute; left:48px; top:45px; font-size:35px; }
    p { position:absolute; left:952px; top:394px; font:560 34px/1.12 var(--sans); letter-spacing:-.025em; }
    p strong { display:block; font:430 64px/1.08 var(--display); letter-spacing:-.03em; margin-bottom:6px; }
  ` });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "docs/social.png" });
  await copyFile("docs/social.png", "dist/social.png");
  await page.close();
}

async function comparison() {
  const page = await open(1440, 900, "#lab/HHHRH/HRHRH");
  const [file] = await Promise.all([page.waitForEvent("download"), page.locator("#save-print").click()]);
  await file.saveAs("docs/comparison.png");
  await page.close();
}

try {
  await Promise.all([cover(), comparison()]);
  console.log("Rendered docs/social.png and docs/comparison.png from the offline build.");
} finally {
  await browser.close();
}
