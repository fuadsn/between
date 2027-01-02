import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const url = new URL("../dist/index.html", import.meta.url).href;
const { months } = JSON.parse(readFileSync(new URL("../data/cohort.json", import.meta.url), "utf8"));
const { bothHelpful, laterChange } = months.find(m => m.month === "2024-09");

// innerText includes transparent layers and the text inside collapsed reveals.
// Look at rendered lines before anyone has scrolled or used a control.
function firstScreen(record) {
  const words = [];
  const walker = document.createTreeWalker(record, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!node.data.trim() || el.closest("script, style, .visually-hidden")) continue;
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const range = document.createRange();
    for (const { 0: word, index } of node.data.matchAll(/\S+/g)) {
      range.setStart(node, index);
      range.setEnd(node, index + word.length);
      const box = range.getBoundingClientRect();
      if (box.width > 1 && box.height > 1 && box.top >= 0 && box.bottom <= innerHeight &&
          box.left >= -1 && box.right <= innerWidth + 1) words.push(word);
    }
  }
  return words.join(" ");
}

for (const javaScriptEnabled of [true, false]) {
  test.describe(`landing page with JavaScript ${javaScriptEnabled ? "on" : "off"}`, () => {
    test.use({ javaScriptEnabled });
    for (const [width, height] of [[320, 480], [390, 844], [667, 375], [1280, 720]]) {
      test(`the finding, cohort and inference are visible without interaction at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.goto(url);
        // Firefox with scripts disabled exposes font status but can leave the ready promise pending.
        await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe("loaded");
        const text = await page.locator(".beat:first-child").evaluate(firstScreen);
        expect(text).toContain(laterChange.toLocaleString("en-US"));
        expect(text).toContain(bothHelpful.toLocaleString("en-US"));
        expect(text).toContain("21.0%");
        expect(text).toMatch(/Helpful/i);
        expect(text).toMatch(/Sep(?:tember)?\.? 2024/i);
        expect(text).toMatch(/published (rules|code|scor|updat)|infer|under X’s|if X’s/i);
        if (!javaScriptEnabled) {
          const visible = await page.locator("#record").evaluate(firstScreen);
          expect(visible).not.toMatch(/hover|touch|tap|drag|pick a thread/i);
        }
        expect(await page.evaluate(() => scrollY)).toBe(0);
      });
    }
  });
}

test.describe("static edition", () => {
  test.use({ javaScriptEnabled: false });
  test("shared story, example and month links still lead to the corresponding evidence", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(url + "#record/2");
    await expect(page.locator("#clock h2")).toBeInViewport();
    await page.locator(".see-example").press("Enter");
    await expect(page.locator("#file h2")).toBeInViewport();
    await expect(page.locator(".clock-example dd:visible")).toHaveText(["09:00", "11:00", "12:00"]);
    await page.goto(url + "#lab/HHHRH/HRHRH/3");
    await expect(page.locator("#lab-heading")).toBeInViewport();
    await expect(page.locator("#lab")).toContainText("Only the last change differs", { useInnerText: true });
    await page.goto(url + "#lab/HHHRH/HRHRH");
    await expect(page.locator("#lab-heading")).toBeInViewport();
    await page.goto(url + "#data/2024-12");
    const reading = page.locator(".month-reading:visible");
    await expect(reading).toBeInViewport();
    await expect(reading).toContainText("December 2024");
    await expect(reading).toContainText("4,129 of 9,213");
    await expect(reading).toContainText("44.8%");
    await page.locator('[data-month="2024-09"]').press("Enter");
    await expect(reading).toBeInViewport();
    await expect(reading).toContainText("September 2024");
    await expect(reading).toContainText("1,332 of 6,345");
    await expect(reading).toContainText("21.0%");
    await expect(page.locator("#all-months summary")).toBeInViewport();
  });

  test("the still picture shows every later change and the clocks read as facts", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(url);
    const art = page.locator(".still");
    await expect(art).toBeInViewport();
    const strokes = await art.locator("path").evaluateAll(nodes =>
      nodes.reduce((n, el) => n + el.getAttribute("d").split("M").length - 1, 0));
    expect(strokes).toBe(laterChange);
    const line = await page.locator(".stage .knot").first().evaluate(el =>
      parseFloat(getComputedStyle(el, "::before").height));
    expect(line).toBeCloseTo((await art.boundingBox()).height, 0);
    await expect(page.locator(".stage .caption")).toBeHidden();
    const onward = page.locator(".beat:first-child .onward");
    await onward.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#clock h2")).toBeInViewport();
    await expect(page.locator(".tell input:visible")).toHaveCount(0);
    await expect(page.locator(".tell label b:visible")).toHaveText(["0", "1,332", "6,345"]);
    await expect(page.locator("#clock")).toContainText("Needs More Ratings", { useInnerText: true });
  });

  test("a keyboard can open the table, reach the last column and open the sources", async ({ page, browserName }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(url + "#data");
    await page.locator("#all-months summary").focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    const box = page.locator(".table-box");
    await expect(box).toBeFocused();
    // WebKit coalesces arrow presses while the scroll view is still moving.
    await expect.poll(async () => {
      await page.keyboard.press("ArrowRight");
      return box.evaluate(el => el.scrollWidth - el.clientWidth - el.scrollLeft);
    }, { intervals: [120] }).toBeLessThan(2);
    await page.locator("#method-notes > summary").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#method-notes .method-body")).toBeVisible();
    // Option-Tab includes links with Safari's default keyboard settings.
    await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
    await expect(page.locator("#method-notes a").first()).toBeFocused();
  });

  test("all 28 monthly counts and the two example histories are readable without scripts", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(url + "#data");
    await page.locator("#all-months summary").click();
    const table = page.locator("#month-table");
    await expect(table).toBeVisible();
    const rows = await table.locator("tbody tr").evaluateAll(rows => rows.map(row => [...row.cells].map(cell => cell.textContent)));
    const format = n => n.toLocaleString("en-US");
    expect(rows).toEqual(months.map(m => {
      const left = m.firstHelpful - (m.bothHelpful - m.laterChange);
      return [
        new Date(`${m.month}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }),
        `${(100 * m.laterChange / m.bothHelpful).toFixed(1)}%`, `${(100 * left / m.firstHelpful).toFixed(1)}%`,
        ...[m.laterChange, left, m.bothHelpful, m.firstHelpful, m.total].map(format),
      ];
    }));
    await expect(table.locator("tfoot tr > *")).toHaveText(["All", "17.0%", "32.8%", "34,385", "82,038", "202,709", "250,362", "2,379,074"]);
    await expect(table.locator("button, a")).toHaveCount(0);
    await expect(page.locator("#sort-hint")).toBeHidden();
    await expect(page.locator("#lab")).toContainText("A: HHHRH", { useInnerText: true });
    await expect(page.locator("#lab")).toContainText("B: HRHRH", { useInnerText: true });
    await expect(page.locator(".bench, #skyline, #method-open, .chapter-foot").filter({ visible: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });

  test("the evidence, limits and source links are available offline without a dialog", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(url);
    const method = page.locator("#method-notes");
    await method.locator(":scope > summary").click();
    await expect(method).toContainText("1,332 of the 6,345", { useInnerText: true });
    await expect(method).toContainText("cannot verify every historical run", { useInnerText: true });
    await expect(method.locator("a", { hasText: "Run the SQL query" })).toBeVisible();
    await expect(method.locator("#extra-score, button").filter({ visible: true })).toHaveCount(0);
    const september = months.find(m => m.month === "2024-09");
    const counts = ["total", "firstHelpful", "bothHelpful", "laterChange"].flatMap(key =>
      [september[key], months.reduce((sum, m) => sum + m[key], 0)].map(n => n.toLocaleString("en-US")));
    await expect(method.locator("#evidence-counts td")).toHaveText(counts);
    await method.locator(".method-detail summary").first().click();
    await expect(method.locator(".time-fields code")).toHaveText([
      "timestampMillisOfFirstNonNMRStatus", "timestampMillisOfLatestNonNMRStatus",
      "timestampMillisOfMostRecentStatusChange", "timestampMillisOfCurrentStatus",
    ]);
    await method.locator(".foldout summary").click();
    await expect(method.locator("pre")).toContainText("SIL OPEN FONT LICENSE");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
});
