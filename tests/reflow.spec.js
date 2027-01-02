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
  for (const button of await table.locator("button").all()) {
    await page.keyboard.press("Tab");
    await expect(button).toBeFocused();
    await expect(button).toBeInViewport({ ratio: .99 });
  }
  await page.keyboard.press("Enter");
  await expect(table.locator("tbody th").first()).toHaveText("Oct 2026");
  await page.locator("#locate-month").press("Enter");
  await expect(table.locator("a[aria-current]")).toBeFocused();
  await expect(table.locator("a[aria-current]")).toBeInViewport({ ratio: .99 });
  await page.goto(app + "#compare/2024-09/2025-09");
  await page.locator("#swap-months").click();
  await expect(page.locator("#left-month")).toHaveValue("2025-09");
  await page.locator("#view-returns").press("ArrowRight");
  await expect(page.locator("#view-departures")).toBeInViewport({ ratio: .99 });
  await expect(page.locator(".outcomes tr.n td")).toHaveText(["1,343", "3,354"]);
  await page.locator("#pair-math summary").press("Enter");
  await expect(page.locator("#calculations")).toBeVisible();
  const overflow = await page.locator(".departures, .twins, .departure-value, .outcomes td, .outcomes th, #calculations, .calculation, .calculation dl")
    .evaluateAll(nodes => nodes.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className || el.tagName));
  expect(overflow).toEqual([]);
  await page.locator("#view-departures").press("ArrowLeft");
  await expect(page.locator("#view-returns")).toBeChecked();
  await page.goto(app + "#lab/HHHHHHHRH/NNNNNNNNN/8");
  await expect(page.locator("#lab")).toHaveAttribute("data-b", "NNNNNNNNN");
  for (const id of ["fits", "growth"]) await page.locator(`#${id} summary`).click();
  await page.locator("#runs").press("End");
  await expect(page.locator("#family-size")).toHaveText("2,305,843,009,213,693,952");
  await page.goto(app + "#extra/three");
  await expect(page.locator("#extra-heading")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator("#extra-options :checked")).toBeInViewport({ ratio: .99 });
  await page.keyboard.press("Tab");
  await expect(page.locator("#dot-index")).toBeFocused();
  for (const size of [{ width: 320, height: 480 }, { width: 844, height: 390 }, viewport]) {
    await page.setViewportSize(size);
    for (const key of ["Home", "ArrowRight", "PageDown", "PageDown", "End", "PageUp", "PageUp"]) {
      await page.keyboard.press(key);
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      for (const selector of ["#dot-index", ".dot-map[data-chosen] i", ".sample p:first-child"]) {
        await expect(page.locator(selector)).toBeInViewport({ ratio: .99 });
      }
    }
  }
  await page.goto(app + "#extra/three/HNRNRNRNH");
  await expect(page.locator("#match-groups a")).toHaveCount(4);
  const spills = await page.evaluate(() => {
    const elements = [document.documentElement, ...document.querySelectorAll(
      ".mast, .steps, .steps b, #compare, .slope, .pair-picks, .pair-value, #replay-steps, #alternatives, .ledger, .growth-plot, #family-size, #family-detail, #extra, .squares, .sample, #extra-options, .witness, .breakdown, #match-groups li, footer",
    )];
    return elements.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.id || el.className || el.tagName);
  });
  expect(spills).toEqual([]);
  await page.locator("#method-open").click();
  await page.locator(".method-detail summary").first().click();
  const split = await page.locator("#evidence-counts td").evaluateAll(cells =>
    cells.filter(cell => {
      const range = document.createRange();
      range.selectNodeContents(cell);
      return range.getClientRects().length !== 1;
    }).map(cell => cell.textContent));
  expect(split).toEqual([]);
  await expect(page.locator("#evidence-counts").getByRole("cell")).toHaveCount(8);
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

test("wrapped replay steps stay in view when the controls and verdict cannot fit together", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto(app);
  await root(page).evaluate(el => { el.style.fontSize = "32px"; });
  await expect(root(page)).toHaveAttribute("data-large");
  await page.goto(app + "#lab/HHHRHRHRH/HHHRHRHNH/1");
  await expect(page.locator("#saved-heading")).toBeFocused();
  let previous = 0;
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 8, 7, 6, 5, 4, 3, 2, 1]) {
    await page.keyboard.press(!previous ? "Tab" : n > previous ? "ArrowRight" : "ArrowLeft");
    previous = n;
    const choice = page.locator(`#replay-steps [value="${n}"]`);
    await expect(choice).toBeFocused();
    // Native focus scrolling precedes the app's visibility adjustment.
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    await expect(choice).toBeInViewport({ ratio: .99 });
  }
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
      await expect.poll(() => plain.evaluate(() => document.fonts.status)).toBe("loaded");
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
      // Opening a disclosure moves focus and scrolls away from the lead.
      await plain.locator("#extra-heading").press("Enter");
      await expect(plain.locator(".extra-static")).toBeVisible();
      for (const size of [viewport, { width: 375, height: 667 }]) {
        await plain.setViewportSize(size);
        const overflow = await plain.locator(".extra-static, .extra-static > div, #extra, html")
          .evaluateAll(nodes => nodes.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.tagName));
        expect(overflow).toEqual([]);
      }
    } finally {
      await browser.close();
    }
  });
}
