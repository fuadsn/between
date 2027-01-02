import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

const site = new URL("../dist/index.html", import.meta.url).href;
const { months } = JSON.parse(readFileSync(new URL("../data/cohort.json", import.meta.url)));
const start = "#compare/2024-09/2024-12";

async function expectPair(page, left, right) {
  await expect(page).toHaveURL(`${site}#compare/${left}/${right}`);
  await expect(page.locator("#view-returns")).toBeChecked();
  const rows = [left, right].map(key => months.find(m => m.month === key));
  for (const [i, side] of ["left", "right"].entries()) {
    const select = page.locator(`#${side}-month`);
    await expect(select).toHaveValue(rows[i].month);
    await expect(select.locator("option")).toHaveCount(28);
    await expect(select.locator("option:disabled")).toHaveCount(1);
    await expect(select.locator("option:disabled")).toHaveAttribute("value", rows[1 - i].month);
    await expect(page.locator(`#${side}-days`)).toHaveAttribute("href", `#data/${rows[i].month}`);
  }
  const number = n => n.toLocaleString("en-US");
  for (const [key, n, d] of [["end", "bothHelpful", "firstHelpful"], ["return", "laterChange", "bothHelpful"]]) {
    const values = page.locator(`.measure-${key} .pair-value`);
    await expect(values.locator("strong")).toHaveText(rows.map(m => `${(100 * m[n] / m[d]).toFixed(1)}%`));
    await expect(values.locator("span:last-child")).toHaveText(rows.map(m => `${number(m[n])} of ${number(m[d])}`));
  }
}

async function expectDepartures(page, left, right) {
  await expect(page).toHaveURL(`${site}#compare/${left}/${right}/departures`);
  await expect(page.locator("#view-departures")).toBeChecked();
  const rows = [left, right].map(key => months.find(m => m.month === key));
  const bound = m => m.firstHelpful - (m.bothHelpful - m.laterChange);
  const number = n => n.toLocaleString("en-US");
  const table = page.getByRole("table", { name: /Notes first rated Helpful/ });
  await expect(table).toBeVisible();
  await expect(page.locator(".departure-value strong")).toHaveText(rows.map(m => `${(100 * bound(m) / m.firstHelpful).toFixed(1)}%`));
  await expect(page.locator(".departure-value span:nth-child(3)")).toHaveText(rows.map(m => `${number(bound(m))} of ${number(m.firstHelpful)}`));
  await expect(table.locator("tr.out td")).toHaveText(rows.map(m => number(m.firstHelpful - m.bothHelpful)));
  await expect(table.locator("tr.back td")).toHaveText(rows.map(m => number(m.laterChange)));
  await expect(table.locator("tr.n td")).toHaveText(rows.map(m => number(bound(m))));
  await expect(table.locator("tr.same td")).toHaveText(rows.map(m => number(m.bothHelpful - m.laterChange)));
  for (const [i, side] of ["left", "right"].entries()) {
    await expect(page.locator(`#${side}-month`)).toHaveValue(rows[i].month);
    await expect(page.locator(`#${side}-month option:disabled`)).toHaveAttribute("value", rows[1 - i].month);
    const link = page.locator(`#${side}-days`);
    await expect(link).toHaveAttribute("href", `#data/${rows[i].month}`);
    await expect(link).toContainText("returns by day");
  }
}

test("the opening bound leads to departures, and the keyboard can change the question", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(site);
  await page.getByRole("link", { name: "Compare months by departures" }).click();
  await expect(page.locator("#compare")).toBeFocused();
  await expectDepartures(page, "2024-09", "2024-12");
  await expect(page.locator(".measure-copy b")).toHaveText("18.3 percentage points apart");
  await expect(page.locator(".outcome-note")).toContainText("Needs More Ratings or Not Helpful");
  for (const id of ["left-month", "swap-months", "right-month", "view-departures"]) {
    await page.keyboard.press("Tab");
    await expect(page.locator(`#${id}`)).toBeFocused();
  }
  await page.keyboard.press("ArrowLeft");
  await expectPair(page, "2024-09", "2024-12");
  await expect(page.locator("#view-returns")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#view-departures")).toBeFocused();
  await expectDepartures(page, "2024-09", "2024-12");
  await page.keyboard.press("Tab");
  await expect(page.locator('[data-share="compare"]')).toBeFocused();
});

test("swapping, reloading and opening a day chart preserve the selected departure comparison", async ({ page }) => {
  await page.goto(site + start);
  await page.getByRole("radio", { name: "Departures" }).check();
  await page.locator("#left-month").selectOption("2025-06");
  await page.locator("#right-month").selectOption("2025-05");
  await page.locator("#swap-months").click();
  await expectDepartures(page, "2025-05", "2025-06");
  await expect(page.locator(".measure-copy b")).toHaveText("Less than 0.1 percentage point apart");
  await page.reload();
  await expect(page.locator("#compare")).toBeFocused();
  await expectDepartures(page, "2025-05", "2025-06");
  await page.locator("#right-days").click();
  await expect(page.locator("#calendar")).toBeFocused();
  await expect(page.locator("#month")).toHaveValue("2025-06");
  await page.goBack();
  await expect(page.locator("#compare")).toBeFocused();
  await expectDepartures(page, "2025-05", "2025-06");
});

test("the calculation follows both selectors, swaps and the active question without changing the URL", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(site + start);
  const summary = page.locator("#pair-math summary");
  const math = page.locator("#calculations");
  await expect(math).toBeHidden();
  await summary.press("Enter");
  await expect(summary).toBeFocused();
  await expect(page).toHaveURL(site + start);
  await expect(math.locator("h4")).toHaveText(["Ended Helpful", "Inferred returns"]);
  await expect(math.locator("dd span")).toHaveText(["6,345 ÷ 8,367", "9,213 ÷ 12,222", "1,332 ÷ 6,345", "4,129 ÷ 9,213"]);
  await expect(math.locator("b")).toHaveText(["75.8336%", "75.3805%", "0.4532", "20.9929%", "44.8171%", "23.8242"]);
  await page.locator("#right-month").selectOption("2025-08");
  await page.locator("#left-month").selectOption("2025-06");
  await expect(math.locator("dl").last().locator("b")).toHaveText(["10.6777%", "10.6744%", "0.0033"]);
  await page.locator("#swap-months").click();
  await expect(math.locator("dl").last().locator("b")).toHaveText(["10.6744%", "10.6777%", "0.0033"]);
  await page.locator("#view-returns").press("ArrowRight");
  await page.locator("#left-month").selectOption("2025-05");
  await expect(page).toHaveURL(site + "#compare/2025-05/2025-06/departures");
  await expect(math.locator("h4")).toHaveText("Left at least once");
  await expect(math.locator("b:visible")).toHaveText(["23.6776%", "23.6770%", "0.0006"]);
  await expect(math.locator("dt")).toHaveText(["May 2025", "June 2025", "Difference"]);
  await expect(page.locator("#left-days")).toHaveAccessibleName("May 2025 returns by day");
  await summary.press("Space");
  await expect(math).toBeHidden();
  await expect(page).toHaveURL(site + "#compare/2025-05/2025-06/departures");
});

test("the three bands meet, cover each month and line up with their desktop column", async ({ page }) => {
  await page.goto(site + "#compare/2024-09/2025-09/departures");
  await expectDepartures(page, "2024-09", "2025-09");
  for (const width of [320, 390, 620, 621, 960, 961, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    const charts = await page.locator(".departure-value svg").evaluateAll(svgs => svgs.map((svg, i) => {
      const center = el => el.getBoundingClientRect().left + el.getBoundingClientRect().width / 2;
      const paths = [...svg.querySelectorAll(".base")];
      const widths = paths.map(p => p.getTotalLength());
      const starts = paths.map(p => p.getPointAtLength(0).x);
      const title = document.querySelectorAll(".pair-picks label")[i];
      const column = document.querySelectorAll(".outcomes .n td")[i];
      return { center: center(svg), title: center(title), column: center(column), widths, starts };
    }));
    expect(charts).toHaveLength(2);
    for (const { center, title, column, starts, widths } of charts) {
      let end = 0;
      for (const [i, n] of widths.entries()) {
        expect(starts[i]).toBeCloseTo(end, 2);
        expect(n).toBeGreaterThan(0);
        end += n;
      }
      expect(end).toBeCloseTo(1000, 2);
      if (width > 960) {
        expect(Math.abs(center - title)).toBeLessThan(1.5);
        expect(Math.abs(center - column)).toBeLessThan(1.5);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  }
});

test("the September and December comparison shows both denominators, with a working swap", async ({ page }) => {
  await page.goto(site + start);
  await expect(page.locator("#compare")).toBeFocused();
  await expectPair(page, "2024-09", "2024-12");
  await expect(page.locator(".measure-copy b")).toHaveText(["0.5 percentage points apart", "23.8 percentage points apart"]);
  await page.keyboard.press("Tab");
  await expect(page.locator("#left-month")).toBeFocused();
  await page.keyboard.press("Tab");
  const swap = page.getByRole("button", { name: "Swap months" });
  await expect(swap).toBeFocused();
  await page.keyboard.press("Enter");
  await expectPair(page, "2024-12", "2024-09");
  await expect(swap).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator("#right-month")).toBeFocused();
  await page.locator("#right-month").selectOption("2025-08");
  await page.locator("#left-month").selectOption("2025-06");
  await expectPair(page, "2025-06", "2025-08");
  await expect(page.locator(".measure-return .measure-copy b")).toHaveText("Less than 0.1 percentage point apart");
  await page.reload();
  await expect(page.locator("#compare")).toBeFocused();
  await expectPair(page, "2025-06", "2025-08");
});

test("a chart can open a comparison, drill down into either month and retrace both selections", async ({ page }) => {
  const hash = "#data/2025-02/score/28";
  await page.goto(site + hash);
  const open = page.locator("#compare-month");
  await expect(open).toHaveAttribute("href", "#compare/2025-02/2024-09");
  await open.click();
  await expect(page.locator("#compare")).toBeFocused();
  await expectPair(page, "2025-02", "2024-09");
  await page.locator("#swap-months").click();
  await page.locator("#right-month").selectOption("2026-11");
  await expectPair(page, "2024-09", "2026-11");
  await page.locator("#right-days").click();
  await expect(page.locator("#calendar")).toBeFocused();
  await expect(page.locator("#month")).toHaveValue("2026-11");
  await expect(page.locator("#day")).toHaveValue("1");
  await expect(page.locator("#clock-change")).toBeChecked();
  await page.goBack();
  await expect(page.locator("#compare")).toBeFocused();
  await expectPair(page, "2024-09", "2026-11");
  await page.locator("#left-days").press("Enter");
  await expect(page.locator("#calendar")).toBeFocused();
  await expect(page.locator("#month")).toHaveValue("2024-09");
  await page.goBack();
  await expect(page.locator("#compare")).toBeFocused();
  await page.goBack();
  await expect(page).toHaveURL(site + hash);
  await expect(page.locator("#calendar")).toBeFocused();
  await expect(page.locator("#month")).toHaveValue("2025-02");
  await expect(page.locator("#clock-score")).toBeChecked();
  await expect(page.locator("#day")).toHaveValue("28");
});

test("the slopes connect the right values, with room for long counts at each layout boundary", async ({ page }) => {
  await page.goto(site + "#compare/2024-12/2025-01");
  await expectPair(page, "2024-12", "2025-01");
  for (const width of [320, 375, 390, 620, 621, 768, 960, 961, 1101, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const readings = await page.locator(".slope").evaluateAll(slopes => slopes.flatMap(slope => {
      const line = slope.querySelector("line");
      const matrix = line.getScreenCTM();
      return [...slope.querySelectorAll(".pair-value")].map((item, i) => {
        const box = item.getBoundingClientRect();
        const dot = new DOMPoint(line[`x${i + 1}`].baseVal.value, line[`y${i + 1}`].baseVal.value).matrixTransform(matrix);
        const range = document.createRange();
        const gap = Math.min(...[item.querySelector("strong"), item.lastElementChild].map(node => {
          range.selectNodeContents(node);
          const text = range.getBoundingClientRect();
          return i ? text.left - dot.x : dot.x - text.right;
        }));
        return { gap, dx: Math.abs(dot.x - (i ? box.left : box.right)), dy: Math.abs(dot.y - box.top - box.height / 2) };
      });
    }));
    expect(readings).toHaveLength(4);
    for (const { gap, dx, dy } of readings) {
      expect(dx, `${width}px horizontal alignment`).toBeLessThan(1.6);
      expect(dy, `${width}px vertical alignment`).toBeLessThan(1.6);
      expect(gap, `${width}px text clearance from marker center`).toBeGreaterThanOrEqual(8);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  }
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  test("the built figure, inference and unequal follow-up survive without controls", async ({ page }) => {
    await page.goto(site + start);
    await expect(page.locator("#compare-heading")).toBeInViewport();
    await expect(page.locator("#compare :is(select, button):visible")).toHaveCount(0);
    await expect(page.locator(".pair-picks .short-name")).toHaveText(["Sep 2024", "Dec 2024"]);
    await expect(page.locator("#month-pair strong")).toHaveText(["75.8%", "75.4%", "21.0%", "44.8%"]);
    await expect(page.locator(".pair-value span:last-child")).toHaveText([
      "6,345 of 8,367", "9,213 of 12,222", "1,332 of 6,345", "4,129 of 9,213",
    ]);
    await expect(page.locator(".pair-note")).toContainText(/unrounded.*X’s published rules.*less time/i);
    await page.locator(".sum a").click();
    await expect(page).toHaveURL(site + start + "/departures");
    await expect(page.locator(".departures h4")).toBeInViewport();
    await expect(page.locator("#compare-views")).toBeHidden();
    await expect(page.locator(".departure-value strong")).toHaveText(["40.1%", "58.4%"]);
    await expect(page.locator(".outcomes tr.n td")).toHaveText(["3,354", "7,138"]);
    await page.locator("#pair-math summary").click();
    await expect(page.locator("#calculations h4:visible")).toHaveText(["Ended Helpful", "Inferred returns", "Left at least once"]);
    await expect(page.locator("#calculations dl > div:last-child b")).toHaveText(["0.4532", "23.8242", "18.3168"]);
  });
});
