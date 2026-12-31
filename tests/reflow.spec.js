import { expect, firefox, test } from "@playwright/test";

const app = new URL("../dist/index.html", import.meta.url).href;
const viewport = { width: 320, height: 568 };
const root = page => page.locator("html");

async function exercise(page) {
  await expect(root(page)).toHaveAttribute("data-large");
  await page.evaluate(() => document.fonts.ready);
  for (const value of ["latest", "score", "change"]) {
    await page.locator(`input[name=tell][value=${value}]`).check();
    const clipped = await page.locator(".mast, .beat, .words, .tell, .tell label, .months, .chart").evaluateAll(elements =>
      elements.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className || el.tagName));
    expect(clipped).toEqual([]);
  }

  await page.locator("#all-months summary").click();
  const table = page.locator(".table-box");
  await table.focus();
  await expect(table).toBeFocused();
  await page.goto(app + "#lab/HHHHHHHRH/NNNNNNNNN");
  await expect(page.locator("#lab")).toHaveAttribute("data-b", "NNNNNNNNN");
  for (const id of ["fits", "growth"]) await page.locator(`#${id} summary`).click();
  await page.locator("#runs").press("End");
  await expect(page.locator("#family-size")).toHaveText("2,305,843,009,213,693,952");
  const spills = await page.evaluate(() => {
    const elements = [document.documentElement, ...document.querySelectorAll(
      ".mast, .steps, .steps b, #alternatives, .ledger, .growth-plot, #family-size, #family-detail, footer",
    )];
    return elements.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.id || el.className || el.tagName);
  });
  expect(spills).toEqual([]);
  await page.locator("#method-open").click();
  await page.locator("#recount summary").click();
  const dialog = page.locator("#method");
  expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await expect(page.locator("#close-method")).toBeInViewport();
  await page.keyboard.press("Escape");
}

test("reflows live when the default font size changes, then restores the compact layout", async ({ page }) => {
  await page.setViewportSize(viewport);
  await page.goto(app);
  await expect(root(page)).not.toHaveAttribute("data-large");
  await root(page).evaluate(el => { el.style.fontSize = "32px"; });
  await exercise(page);
  await root(page).evaluate(el => el.style.removeProperty("font-size"));
  await expect(root(page)).not.toHaveAttribute("data-large");
  await expect(page.locator("#trace-a input:checked")).toHaveCount(9);
});

for (const [name, firefoxUserPrefs] of Object.entries({
  "200% text-only zoom": { "ui.textScaleFactor": 200, "browser.display.os-zoom-behavior": 2 },
  "24px minimum font": { "font.minimum-size.x-western": 24 },
})) {
  test(`${name}: the story, nine-step editor and checks fit a phone`, async ({ browserName }) => {
    test.skip(browserName !== "firefox", "Firefox text sizing preferences");
    const browser = await firefox.launch({ firefoxUserPrefs });
    try {
      const page = await browser.newPage({ viewport, offline: true, reducedMotion: "reduce" });
      await page.goto(app);
      await exercise(page);
      // Text preferences still apply when the script that measures type cannot run.
      const plain = await browser.newPage({ viewport, offline: true, javaScriptEnabled: false });
      await plain.goto(app);
      for (const size of [viewport, { width: 375, height: 667 }]) {
        await plain.setViewportSize(size);
        const boxes = await plain.evaluate(() => {
          const rect = selector => document.querySelector(selector).getBoundingClientRect();
          return {
            overflow: document.documentElement.scrollWidth - innerWidth,
            afterHeader: rect(".pole").top - rect(".mast nav").bottom,
            afterText: rect(".pole + .pole").top - rect(".beat:first-child .words").bottom,
            count: rect("#finding .count").bottom,
          };
        });
        expect(boxes.overflow).toBeLessThanOrEqual(1);
        expect(boxes.afterHeader).toBeGreaterThanOrEqual(0);
        expect(boxes.afterText).toBeGreaterThanOrEqual(0);
        expect(boxes.count).toBeLessThanOrEqual(size.height);
      }
      await plain.setViewportSize({ width: 667, height: 375 });
      const start = await plain.locator(".pole").first().boundingBox();
      const brand = await plain.locator(".mast .brand").boundingBox();
      const text = await plain.locator(".beat:first-child .words").boundingBox();
      expect(start.y).toBeGreaterThanOrEqual(brand.y + brand.height);
      expect(start.x + start.width).toBeLessThan(text.x);
      await expect(plain.locator("#finding .count")).toBeInViewport({ ratio: .99 });
    } finally {
      await browser.close();
    }
  });
}
