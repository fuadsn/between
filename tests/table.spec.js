import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

const site = new URL("../dist/index.html", import.meta.url).href;
const { months } = JSON.parse(readFileSync(new URL("../data/cohort.json", import.meta.url)));
const date = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const left = m => m.firstHelpful - (m.bothHelpful - m.laterChange);
const counts = m => [m.laterChange, left(m), m.bothHelpful, m.firstHelpful, m.total];
const label = m => date.format(new Date(`${m.month}-01T00:00:00Z`));
const totals = ["All", "17.0%", "32.8%", "34,385", "82,038", "202,709", "250,362", "2,379,074"];

test("all eight headings sort both ways without rounding, changing the chart or moving the totals", async ({ page }) => {
  const url = `${site}#data/2024-12/change/4`;
  await page.goto(url);
  await page.locator("#all-months summary").click();
  const table = page.locator("#month-table");
  await expect(page.locator("#rate-key")).toContainText("at least 82,038 (32.8%)");
  await expect(table.locator("[aria-sort]")).toHaveText("Written");
  await expect(table.locator("thead button").nth(1)).toHaveAccessibleDescription(/Helpful at both ends/);
  await expect(table.locator("thead button").nth(2)).toHaveAccessibleDescription(/first rated Helpful/);
  await expect(table.locator("thead button")).toHaveText([
    "Written", "Return %", "Min. left %", "Returned", "Min. left", "Both Helpful", "First Helpful", "All notes",
  ]);
  for (let i = 0; i < 8; i++) {
    const button = table.locator("thead button").nth(i);
    const compare = (a, b) => {
      if (!i) return a.month.localeCompare(b.month);
      if (i === 1) return a.laterChange * b.bothHelpful - b.laterChange * a.bothHelpful;
      if (i === 2) return left(a) * b.firstHelpful - left(b) * a.firstHelpful;
      return counts(a)[i - 3] - counts(b)[i - 3];
    };
    for (const direction of ["descending", "ascending"]) {
      await button.press("Enter");
      await expect(button).toBeFocused();
      await expect(table.locator("[aria-sort]")).toHaveAttribute("aria-sort", direction);
      await expect(button.locator("..")).toHaveAttribute("aria-sort", direction);
      const factor = direction === "descending" ? -1 : 1;
      const sorted = [...months].sort((a, b) => factor * compare(a, b));
      await expect(table.locator("tbody th")).toHaveText(sorted.map(label));
      await expect(page.locator("#table-order")).toContainText(`${direction}. First: ${label(sorted[0])}`);
      await expect(table.locator("tfoot tr > *")).toHaveText(totals);
      await expect(page).toHaveURL(url);
    }
  }
  await table.locator("thead button").first().click();
  await expect(table.locator("tbody th")).toHaveText(months.map(label));
  await expect(page.locator("#month option")).toHaveText(months.map(m =>
    new Date(`${m.month}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })));
  await expect(page.locator("#day-result")).toContainText("December 4 · 160 of 265 changed later 60.4%");
});

async function expectVisibleRow(link) {
  await expect(link).toBeFocused();
  await expect(link).toBeInViewport({ ratio: .99 });
  await expect.poll(() => link.evaluate(el => {
    const r = el.getBoundingClientRect();
    const head = el.closest("table").tHead.rows[0].cells[0].getBoundingClientRect();
    return r.top >= head.bottom - 1 && r.height >= 44 &&
      document.elementFromPoint(r.left + 6, r.top + 6) === el;
  })).toBe(true);
}

test("a month opens its daily series and can be found again in the same sorted table", async ({ page }) => {
  const original = `${site}#data/2025-09/score/28`;
  await page.goto(original);
  const locate = page.locator("#locate-month");
  const table = page.locator("#month-table");
  const current = table.locator("a[aria-current=true]");
  await expect(locate).toHaveAccessibleName("Find in table: September 2025");
  await locate.press("Enter");
  await expectVisibleRow(current);
  await expect(current).toHaveText("Sep 2025");
  await expect(page).toHaveURL(original);
  await table.locator("thead button").nth(1).press("Enter");
  const sorted = [...months].sort((a, b) => b.laterChange / b.bothHelpful - a.laterChange / a.bothHelpful);
  expect(await table.locator("tbody a").evaluateAll(links => links.map(link => link.hash)))
    .toEqual(sorted.map(m => `#data/${m.month}`));
  await table.getByRole("link", { name: "Dec 2024 returns by day" }).press("Enter");
  await expect(page.locator("#calendar")).toBeFocused();
  await expect(page).toHaveURL(site + "#data/2024-12");
  await expect(page.locator("#clock-change")).toBeChecked();
  await expect(page.locator("#day")).toHaveValue("1");
  await locate.click();
  await expectVisibleRow(current);
  await expect(current).toHaveText("Dec 2024");
  await expect(table.locator("[aria-sort=descending]")).toHaveText("Return %");
  await page.goBack();
  await expect(page.locator("#calendar")).toBeFocused();
  await expect(page).toHaveURL(original);
  await expect(current).toHaveText("Sep 2025");
  await expect(page.locator("#day")).toHaveValue("28");
  await expect(page.locator("#clock-score")).toBeChecked();
});

test("a keyboard can pass the pinned headings, move both ways and leave the table", async ({ page, browserName }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto(site + "#data/2026-11");
  await page.locator("#locate-month").press("Enter");
  const links = page.locator("#month-table tbody a");
  await expectVisibleRow(links.last());
  const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
  for (let i = months.length - 2; i >= 0; i--) {
    await page.keyboard.press("Shift+" + tab);
    await expectVisibleRow(links.nth(i));
  }
  await page.keyboard.press(tab);
  await expectVisibleRow(links.nth(1));
  await page.keyboard.press("Escape");
  await expect(page.locator("#all-months summary")).toBeFocused();
  await expect(links.first()).toBeHidden();
  await expect(page).toHaveURL(site + "#data/2026-11");
});

test("on a phone, Tab and Shift+Tab clear the pinned month, even after scrolling the table", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(site);
  const box = page.locator(".table-box");
  await page.locator("#all-months summary").press("Enter");
  await page.keyboard.press("Tab");
  await expect(box).toBeFocused();
  await box.evaluate(el => { el.scrollTop = el.scrollHeight; });
  const buttons = box.locator("button");
  for (let k = 0; k < 15; k++) {
    await page.keyboard.press(k < 8 ? "Tab" : "Shift+Tab");
    const button = buttons.nth(k < 8 ? k : 14 - k);
    await expect(button).toBeFocused();
    await expect(button).toBeInViewport({ ratio: .98 });
    await expect.poll(() => button.evaluate(el => {
      const r = el.getBoundingClientRect();
      const container = el.closest(".table-box").getBoundingClientRect();
      const first = el.closest("tr").cells[0];
      const left = el.parentElement === first ? container.left : first.getBoundingClientRect().right;
      return r.left >= left - 1 && r.right <= container.right + 1;
    })).toBe(true);
    if (k === 7) {
      await page.keyboard.press("Space");
      await expect(box.locator("tbody th").first()).toHaveText("Oct 2026");
      await expect.poll(() => box.evaluate(el => el.scrollTop)).toBe(0);
    }
  }
  await expect.poll(() => box.evaluate(el => el.scrollLeft)).toBeLessThanOrEqual(1);
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBe(320);
});

test.describe("touch", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("the pinned headings work after scrolling, rotating and reopening", async ({ page }) => {
    await page.goto(site);
    const summary = page.locator("#all-months summary");
    await summary.tap();
    const table = page.locator("#month-table");
    const headings = table.locator("thead button");
    await expect(headings).toHaveCount(8);
    const box = page.locator(".table-box");
    const right = () => box.evaluate(el => el.getBoundingClientRect().right);
    const third = await headings.nth(2).boundingBox();
    expect(third.x + third.width).toBeCloseTo(await right(), 0);
    await box.evaluate(el => {
      el.scrollIntoView({ block: "center" });
      el.scrollTop = el.scrollHeight;
      el.scrollLeft = el.scrollWidth;
    });
    for (const control of [headings.first(), headings.last()]) {
      await expect(control).toBeInViewport({ ratio: .98 });
      expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    await headings.last().tap();
    await expect(table.locator("tbody th").first()).toHaveText("Oct 2026");
    await expect.poll(() => box.evaluate(el => el.scrollTop)).toBe(0);
    await page.setViewportSize({ width: 844, height: 390 });
    await summary.tap();
    await summary.tap();
    await expect(table.locator("[aria-sort]")).toHaveText("All notes");
    await expect(table.locator("tbody th").first()).toHaveText("Oct 2026");
    await headings.first().tap();
    await expect(table.locator("tbody th")).toHaveText(months.map(label));
    await table.locator("tbody a").first().tap();
    await expect(page.locator("#calendar")).toBeFocused();
    await expect(page.locator("#month")).toHaveValue("2024-08");
    await page.locator("#locate-month").tap();
    await expectVisibleRow(table.locator("tbody a").first());
  });
});
