import { expect, test } from "@playwright/test";

const app = new URL("../dist/index.html", import.meta.url).href;
const papers = { A4: { width: 210, height: 297 }, Letter: { width: 215.9, height: 279.4 } };
const margin = 15;
const px = mm => mm * 96 / 25.4;
const pages = pdf => pdf.toString("latin1").match(/\/Type\s*\/Page\b/g).length;
const controls = "nav, select, input, .ring, .grip, .colophon a, .lab-actions, #view-fields, .length-control button, .chapter-foot";

async function open(page, hash) {
  await page.goto(app + hash);
  await page.evaluate(() => document.fonts.ready);
}

// Opacity and a collapsed fold both escape toBeVisible, so measure them.
const folds = page => page.locator("#record").evaluate(record => ({
  finding: Number(getComputedStyle(record.querySelector(".discovery")).opacity),
  creases: [...record.querySelectorAll(".crease")].map(fold =>
    fold.offsetHeight && fold.offsetHeight / fold.querySelector(".reveal").offsetHeight),
}));

const layout = page => page.evaluate(() =>
  [...document.querySelectorAll("header, nav, main *, dialog, footer")].map(el => {
    const { width, height } = el.getBoundingClientRect();
    return `${el.id || el.className || el.tagName} ${Math.round(width)}x${Math.round(height)}`;
  }));

for (const step of [0, 1, 2]) {
  test(`step ${step} prints the finding, with invented histories only at step 2`, async ({ page }) => {
    await open(page, step ? `#record/${step}` : "");
    const screen = { finding: Number(step > 0), creases: [Number(step > 0), Number(step === 2)] };
    await expect.poll(() => folds(page)).toEqual(screen);
    await page.emulateMedia({ media: "print" });
    await expect.poll(() => folds(page)).toEqual({ finding: 1, creases: [1, Number(step === 2)] });
    await expect(page.locator(".clue")).toContainText("1,332 of 6,345 records");
    await expect(page.locator(".discovery strong:visible")).toHaveText(step === 2 ? "One return or two?" : "1,332 left and came back.");
    await expect(page.locator(".possibilities")).toBeVisible({ visible: step === 2 });
    await page.emulateMedia({ media: null });
    await expect.poll(() => folds(page)).toEqual(screen);
  });
}

test("prints the chosen clock and comparison without controls or dialog, then restores the screen", async ({ page, browserName }) => {
  await open(page, "#lab/HHHRH/HNHRH");
  await expect(page.locator("#lab")).toHaveAttribute("data-b", "HNHRH");
  await page.locator("label[for=clock-score]").click();
  await page.locator("#method-open").click();
  const dialog = page.locator("dialog#method:modal");
  await expect(dialog).toBeVisible();
  const before = await layout(page);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".clocks label").filter({ visible: true })).toHaveText(["Last score"]);
  await expect(page.locator("#chart-rate:visible")).toHaveText("100.0%");
  await expect(page.locator("#fields > div").filter({ visible: true })).toHaveCount(7);
  await expect(page.locator("#fields .different:visible")).toHaveText(/Latest non-NMR at.*Step 1.*Step 3/);
  await expect(page.locator(".steps b").filter({ visible: true })).toHaveText([..."HHHRHHNHRH"]);
  await expect(page.locator(controls).filter({ visible: true })).toHaveCount(0);
  await expect(page.locator("dialog")).toBeHidden();
  await page.emulateMedia({ media: null });
  await expect.poll(() => layout(page)).toEqual(before);
  if (browserName === "chromium") {
    // An open modal locks scrolling. It must not clip the print to one page.
    expect(pages(await page.pdf())).toBeGreaterThanOrEqual(3);
    await expect.poll(() => layout(page)).toEqual(before);
  }
  await expect(dialog).toBeVisible();
  await expect(page.locator("#clock-score")).toBeChecked();
});

for (const [format, paper] of Object.entries(papers)) {
  test(`${format} fits each chapter within one page`, async ({ page, browserName }) => {
    await open(page, "#record/2");
    await expect(page.locator("#record")).toHaveAttribute("data-step", "2");
    // Browsers test breakpoints against the sheet. Lay out inside its margins.
    await page.setViewportSize({ width: Math.round(px(paper.width)), height: Math.round(px(paper.height)) });
    await page.emulateMedia({ media: "print" });
    const { heights, contentWidth } = await page.evaluate(width => {
      Object.assign(document.body.style, { width: `${width}px`, position: "relative" });
      const height = id => document.getElementById(id).getBoundingClientRect().height;
      return { heights: ["record", "data", "lab"].map(height), contentWidth: document.body.scrollWidth };
    }, px(paper.width - 2 * margin));
    expect(contentWidth).toBeLessThanOrEqual(px(paper.width - 2 * margin) + 1);
    for (const id of ["data", "lab"]) await expect(page.locator(`#${id}`)).toHaveCSS("break-before", "page");
    expect(Math.min(...heights)).toBeGreaterThan(300);
    expect(Math.max(...heights)).toBeLessThan(px(paper.height - 2 * margin));
    if (browserName !== "chromium") return;
    const pdf = await page.pdf({ format });
    expect([3, 4]).toContain(pages(pdf));
    const [, width, height] = pdf.toString("latin1").match(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/).map(Number);
    for (const [points, mm] of [[width, paper.width], [height, paper.height]]) {
      expect(Math.abs(points - mm * 72 / 25.4)).toBeLessThan(2);
    }
  });
}
