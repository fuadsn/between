import { expect, test } from "@playwright/test";

const app = new URL("../dist/index.html", import.meta.url).href;
const papers = { A4: { width: 210, height: 297 }, Letter: { width: 215.9, height: 279.4 } };
const margin = 15;
const px = mm => mm * 96 / 25.4;
const pages = pdf => pdf.toString("latin1").match(/\/Type\s*\/Page\b/g).length;
const controls = "nav, select, input, .ring, .onward, .stage, .lab-actions, #view-fields, .length-control button, .chapter-foot";

async function open(page, hash) {
  await page.goto(app + hash);
  await page.evaluate(() => document.fonts.ready);
}

const layout = page => page.evaluate(() =>
  [...document.querySelectorAll("header, nav, main *, dialog, footer")].map(el => {
    const { width, height } = el.getBoundingClientRect();
    return `${el.id || el.className || el.tagName} ${Math.round(width)}x${Math.round(height)}`;
  }));

for (const step of [0, 1, 2]) {
  test(`step ${step} prints the whole finding and all three readings`, async ({ page, browserName }) => {
    await open(page, step ? `#record/${step}` : "");
    await expect(page.locator("#record")).toHaveAttribute("data-step", String(step));
    await expect(page.locator(".stage")).toBeVisible();
    const position = await page.evaluate(() => scrollY);
    await page.emulateMedia({ media: "print" });
    // CSS switches immediately. Wait for the print media event too, or a
    // quick switch back can coalesce both events before the first paint.
    await expect(page.locator("#print-data")).toHaveAttribute("href", "https://fuadsn.github.io/between/#data/2024-09");
    await expect(page.locator(".stage")).toBeHidden();
    await expect(page.locator("#record h1:visible")).toContainText("1,332");
    await expect(page.locator(".tell label b:visible")).toHaveText(["0", "1,332", "6,345"]);
    await expect(page.locator("#out")).toContainText("40.1%");
    await expect(page.locator("#record")).toHaveCSS("display", "block");
    await page.emulateMedia({ media: null });
    await expect(page.locator(".stage")).toBeVisible();
    await expect(page.locator("#record")).toHaveAttribute("data-step", String(step));
    await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(position, 0);
    if (browserName === "chromium" && step === 2) {
      // Native printing also dispatches beforeprint and afterprint. Starting
      // this far down, the paper layout is too short to hold the scroll.
      expect(pages(await page.pdf())).toBe(3);
      await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(position, 0);
      await expect(page.locator("#clock h2")).toBeInViewport({ ratio: .99 });
    }
  });
}

test("prints the chosen clock and comparison without controls or dialog, then restores the screen", async ({ page, browserName }) => {
  await open(page, "#lab/HHHRH/HNHRH");
  await expect(page.locator("#lab")).toHaveAttribute("data-b", "HNHRH");
  await expect(page.locator("#print-lab")).toBeHidden();
  await expect(page.locator("#print-data")).toBeHidden();
  await page.locator("label[for=clock-score]").click();
  await page.locator("#method-open").click();
  const dialog = page.locator("dialog#method:modal");
  await expect(dialog).toBeVisible();
  // Clicking the masthead scrolls from the chart to the opening. Its
  // caption updates on the next frame, before we measure the screen.
  const record = page.locator("#record");
  await expect(record).toHaveAttribute("data-step", "0");
  const position = await page.evaluate(() => scrollY);
  const before = await layout(page);
  const restored = async () => {
    await expect(record).toHaveAttribute("data-step", "0");
    await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(position, 0);
    await expect.poll(() => layout(page)).toEqual(before);
  };
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".clocks label").filter({ visible: true })).toHaveText(["Last score"]);
  await expect(page.locator("#chart-rate:visible")).toHaveText("100.0%");
  await expect(page.locator("#fields > div").filter({ visible: true })).toHaveCount(7);
  await expect(page.locator("#fields .different:visible")).toHaveText(/Latest decision at.*Step 1.*Step 3/);
  await expect(page.locator(".steps b").filter({ visible: true })).toHaveText([..."HHHRHHNHRH"]);
  await expect(page.locator("#print-lab:visible")).toHaveAttribute("href", "https://fuadsn.github.io/between/#lab/HHHRH/HNHRH");
  await expect(page.locator("#print-data:visible")).toHaveAttribute("href", "https://fuadsn.github.io/between/#data/2024-09/score/1");
  await expect(page.locator("#lab-heading")).toHaveText("How many returns?", { useInnerText: true });
  await expect(page.locator(controls).filter({ visible: true })).toHaveCount(0);
  await expect(page.locator("dialog")).toBeHidden();
  await page.emulateMedia({ media: null });
  await restored();
  if (browserName === "chromium") {
    // An open modal locks scrolling. It must not clip the print to one page.
    expect(pages(await page.pdf())).toBeGreaterThanOrEqual(3);
    await restored();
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
    expect(pages(pdf)).toBe(3);
    await page.locator("#all-months").evaluate(el => { el.open = true; });
    expect(pages(await page.pdf({ format }))).toBe(4);
    const [, width, height] = pdf.toString("latin1").match(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/).map(Number);
    for (const [points, mm] of [[width, paper.width], [height, paper.height]]) {
      expect(Math.abs(points - mm * 72 / 25.4)).toBeLessThan(2);
    }
  });
}
