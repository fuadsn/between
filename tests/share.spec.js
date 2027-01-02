import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const index = new URL("../dist/index.html", import.meta.url);
const { months } = JSON.parse(readFileSync(new URL("../data/cohort.json", import.meta.url), "utf8"));
const publicBase = "https://fuadsn.github.io/between/";

async function expectLab(page, a, b) {
  const lab = page.locator("#lab");
  await expect(lab).toHaveAttribute("data-a", a);
  await expect(lab).toHaveAttribute("data-b", b);
}

// The slider, the clock and both printed readings have to agree.
async function expectView(page, month, clock = "change", day = 1) {
  const row = months.find(m => m.month === month);
  const count = m => ({ latest: 0, change: m.laterChange, score: m.bothHelpful })[clock].toLocaleString("en-US");
  await expect(page.locator("#month")).toHaveValue(month);
  await expect(page.locator("#data input[name='clock']:checked")).toHaveValue(clock);
  await expect(page.locator("#chart-current")).toHaveText(count(row));
  await expectDay(page, day, count(row.days[day - 1]));
}

async function expectDay(page, day, count = "[\\d,]+") {
  await expect(page.locator("#day")).toHaveValue(String(day));
  await expect(page.locator(".axis .selected")).toHaveText(String(day));
  await expect(page.locator("#day-result")).toHaveText(new RegExp(`^\\S+ ${day} · ${count} of `));
}

const links = [
  "#lab/HRRRH/HHHRH",
  "#lab/HHHRH/HRHRH/3",
  "#compare/2025-12/2024-12",
  "#compare/2024-09/2024-12/departures",
  "#extra/three",
  "#extra/entries/HRHRHRHRH",
  "#extra/none/RRRRRRRRR",
  "#lab/R/N",
  "#lab/RRNNRHHNR/HHHHHHHHH",
  "#data/2024-12",
  "#data/2024-12/score/31",
  "#data/2025-02/latest/3",
  "#data/2025-02",
  "#data/2024-10/change/2",
  "#record/2",
];

async function expectLink(page, hash) {
  const [section, value, second, third] = hash.split("/");
  if (section === "#lab") {
    await expectLab(page, value, second);
    await expect(page.locator(section)).toHaveAttribute("data-step", third ?? String(value.length));
    if (third) await expect(page.locator("#replay-steps :checked")).toHaveValue(third);
  }
  if (section === "#compare") {
    await expect(page.locator("#left-month")).toHaveValue(value);
    await expect(page.locator("#right-month")).toHaveValue(second);
    await expect(page.locator("#compare-views input:checked")).toHaveValue(third ?? "returns");
  }
  if (section === "#extra") {
    await expect(page.locator("#extra")).toHaveAttribute("open");
    await expect(page.locator("#extra-heading")).toBeFocused();
    await expect(page.locator("#extra-options :checked")).toHaveValue(value);
    await expect(page.locator(".sample code").first()).toHaveText(second ?? "HNRNHHHHH");
  }
  if (section === "#data") await expectView(page, value, second, third && Number(third));
  if (section === "#record") await expect(page.locator(section)).toHaveAttribute("data-step", value);
  await expect(page.locator(section)).toBeInViewport();
}

for (const hash of links) {
  test(`opens and scrolls to ${hash}`, async ({ page }) => {
    await page.goto(index.href + hash);
    await expectLink(page, hash);
  });
}

test("applies successive hash changes without a reload", async ({ page }) => {
  await page.goto(index.href);
  for (const hash of links) {
    await page.evaluate(next => { location.hash = next; }, hash);
    await expectLink(page, hash);
  }
});

for (const hash of ["#lab/R/NN", "#lab/NR/RH/2", "#compare/2025-12/2025-12", "#extra/two", "#extra/none/RR",
  "#data/2024-07", "#data/2024-12/score/32", "#data/2024-12/change/1", "#record/3"]) {
  test(`keeps defaults for ${hash}`, async ({ page }) => {
    await page.goto(index.href + hash);
    await expectLab(page, "HHHRH", "HRHRH");
    await expect(page.locator("#left-month")).toHaveValue("2024-09");
    await expect(page.locator("#right-month")).toHaveValue("2024-12");
    await expect(page.locator("#extra")).not.toHaveAttribute("open");
    await expectView(page, "2024-09");
    await expect(page.locator("#record")).toHaveAttribute("data-step", "0");
  });
}

async function mockClipboard(page, denied = false) {
  await page.addInitScript(reject => {
    window.copyAttempts = [];
    Object.defineProperty(navigator, "clipboard", {
      value: {
        async writeText(text) {
          window.copyAttempts.push(text);
          if (reject) throw new DOMException("Denied", "NotAllowedError");
        },
      },
    });
  }, denied);
}

for (const hash of ["#lab/HRRRH/HHHRH", "#lab/HHHRH/HRHRH/3", "#compare/2026-11/2024-08",
  "#compare/2024-12/2025-12/departures", "#data/2024-12", "#data/2024-12/score/12",
  "#extra/three", "#extra/entries/HRHRHRHRH"]) {
  const section = hash.slice(1).split("/")[0];
  const button = `[data-share='${section}']`;
  const expected = publicBase + hash;

  test(`${hash} copies only the public link from a local file`, async ({ page }) => {
    await mockClipboard(page);
    await page.goto(index.href + hash);
    await expectLink(page, hash);
    await page.locator(button).click();
    await expect.poll(() => page.evaluate(() => window.copyAttempts)).toEqual([expected]);
  });

  test(`${hash} offers a selectable link when clipboard access is denied`, async ({ page }) => {
    await mockClipboard(page, true);
    await page.goto(index.href + hash);
    await expectLink(page, hash);
    await page.locator(button).click();
    const input = page.locator(".share-fallback input:visible");
    await expect(input).toHaveValue(expected);
    await expect(input).toBeEnabled();
    await input.selectText();
    expect(await input.evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd))).toBe(expected);
  });
}

const hashOf = page => page.evaluate(() => location.hash);
const clock = (page, name) => page.locator(`#data label[for='clock-${name}']`);

// Holding an arrow or dragging the native slider can generate more than
// 100 writes in ten seconds. WebKit rejects further history updates.
async function scrubMap(page) {
  return page.locator("#dot-index").evaluate(cursor => {
    for (let i = 1; i <= 180; i++) {
      cursor.valueAsNumber = i;
      cursor.dispatchEvent(new Event("input", { bubbles: true }));
    }
    cursor.dispatchEvent(new Event("change", { bubbles: true }));
    return "#extra/three/" + document.querySelector(".sample code").textContent;
  });
}

test("a long scrub leaves room to save the last dot and the next edit", async ({ page }) => {
  await page.goto(index.href + "#extra/three");
  await expectLink(page, "#extra/three");
  const before = await page.evaluate(() => history.length);
  const last = await scrubMap(page);
  await expect(page).toHaveURL(index.href + last);
  await page.locator("#dot-index").press("End");
  await expect(page).toHaveURL(index.href + "#extra/three/NNNNNNNNN");
  expect(await page.evaluate(() => history.length)).toBe(before);
  await page.reload();
  await expectLink(page, "#extra/three/NNNNNNNNN");
});

test("immediately following a link keeps the last dot for Back and never overwrites the destination", async ({ page }) => {
  await page.goto(index.href + "#extra/three");
  await expectLink(page, "#extra/three");
  const last = await scrubMap(page);
  const replay = await page.locator("#extra-play").evaluate(link => {
    link.click();
    return link.hash;
  });
  await expectLink(page, replay);
  await page.goBack();
  await expect(page).toHaveURL(index.href + last);
  await expectLink(page, last);
  await page.goForward();
  await expectLink(page, replay);
});

// The middle of a day's column, in viewport coordinates.
async function column(page, day) {
  const { x, y, width, height } = await page.locator("#day").boundingBox();
  const days = Number(await page.locator("#day").getAttribute("max"));
  return [x + width * (day - .5) / days, y + height / 2];
}

test("clock, day and month edits keep the rest of the view, through reload and Back", async ({ page }) => {
  await page.goto(index.href + "#data/2025-01");
  await clock(page, "score").click();
  await expect.poll(() => hashOf(page)).toBe("#data/2025-01/score/1");
  await page.locator("#day").press("End");
  await expect.poll(() => hashOf(page)).toBe("#data/2025-01/score/31");
  await page.locator("#next-month").click();
  await expect.poll(() => hashOf(page)).toBe("#data/2025-02/score/28");
  await page.locator("#month").selectOption("2025-03");
  await expect.poll(() => hashOf(page)).toBe("#data/2025-03/score/28");
  await expectView(page, "2025-03", "score", 28);

  await page.reload();
  await expectView(page, "2025-03", "score", 28);

  await page.evaluate(() => { location.hash = "#data/2024-12"; });
  await expectView(page, "2024-12");
  await page.goBack();
  await expectView(page, "2025-03", "score", 28);
  expect(await hashOf(page)).toBe("#data/2025-03/score/28");

  // Returning to the default view returns to the short link.
  await clock(page, "change").click();
  await page.locator("#day").press("Home");
  await expect.poll(() => hashOf(page)).toBe("#data/2025-03");
});

test("hovering previews a day without selecting it; clicking or dragging does", async ({ page }) => {
  const hash = "#data/2024-12/score/12";
  await mockClipboard(page);
  await page.goto(index.href + hash);
  await expectLink(page, hash);
  await page.locator("#day").scrollIntoViewIfNeeded();
  await page.mouse.move(2, 2);
  for (const day of [3, 20]) {
    await page.mouse.move(...await column(page, day));
    await expectDay(page, day);
    await expect(page.locator("#day-mode")).toHaveText("Preview");
    await expect(page.locator("#arch-days")).toHaveAttribute("href", "#data/2024-12/change/12");
    expect(await hashOf(page)).toBe(hash);
  }
  await page.setViewportSize({ width: 1300, height: 900 });
  expect(await hashOf(page)).toBe(hash);
  await page.mouse.move(2, 2);
  await expectView(page, "2024-12", "score", 12);
  await expect(page.locator("#day-mode")).toHaveText("Selected");

  // A key moves on from the selection, wherever the mouse is resting.
  await page.mouse.move(...await column(page, 25));
  await expectDay(page, 25);
  await page.locator("#day").press("ArrowRight");
  await expectDay(page, 13);
  await expect.poll(() => hashOf(page)).toBe("#data/2024-12/score/13");

  await page.mouse.move(...await column(page, 20));
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(() => hashOf(page)).toBe("#data/2024-12/score/20");
  await expect(page.locator("#day-mode")).toHaveText("Selected");
  await expect(page.locator("#arch-days")).toHaveAttribute("href", "#data/2024-12/change/20");
  await page.mouse.down();
  await page.mouse.move(...await column(page, 24), { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => hashOf(page)).toBe("#data/2024-12/score/24");
  await page.locator("[data-share='data']").click();
  await expect.poll(() => page.evaluate(() => window.copyAttempts)).toEqual([publicBase + "#data/2024-12/score/24"]);
  await expectView(page, "2024-12", "score", 24);
});

test("selecting a hovered column updates both day buttons even without a slider input event", async ({ page }) => {
  await page.goto(index.href + "#data/2024-09");
  await expect(page.locator("#calendar")).toBeFocused();
  const prev = page.locator("#prev-day"), next = page.locator("#next-day");
  await page.mouse.move(2, 2);
  for (const [n, chosen] of [[5, 1], [30, 5], [9, 30], [1, 9]]) {
    const point = await column(page, n);
    await page.mouse.move(...point);
    await expectDay(page, n);
    await expect(prev).toHaveJSProperty("disabled", chosen === 1);
    await expect(next).toHaveJSProperty("disabled", chosen === 30);
    await page.mouse.click(...point);
    await page.mouse.move(2, 2);
    await expectDay(page, n);
    await expect(prev).toHaveJSProperty("disabled", n === 1);
    await expect(next).toHaveJSProperty("disabled", n === 30);
  }
  await next.click();
  await expectDay(page, 2);
  await expect(page).toHaveURL(index.href + "#data/2024-09/change/2");
});

test("copying by keyboard dismisses a temporary hover preview", async ({ page }) => {
  const hash = "#data/2024-09/latest/5";
  await mockClipboard(page);
  await page.goto(index.href + hash);
  await expectLink(page, hash);
  const copy = page.locator("[data-share='data']");
  await copy.focus();
  await page.locator("#day").scrollIntoViewIfNeeded();
  await page.mouse.move(2, 2);
  await page.mouse.move(...await column(page, 20));
  await expectDay(page, 20);
  await expect(copy).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() => page.evaluate(() => window.copyAttempts)).toEqual([publicBase + hash]);
  await expectDay(page, 5);
});

for (const [first, second] of [
  ["#data/2024-12/score/12", "#data/2025-02/latest/3"],
  ["#lab/HHHRH/HRHRH", "#lab/HHHRH/HNHRH"],
  ["#lab/HHHRH/HRHRH/3", "#lab/HHHRH/HRHRH/4"],
  ["#compare/2024-12/2025-12", "#compare/2025-12/2024-12"],
  ["#compare/2024-12/2025-12/departures", "#compare/2024-12/2025-12"],
  ["#extra/three", "#extra/three/HHHHHHRHH"],
  ["#extra/none/HHHHHHHRH", "#extra/changes/HHHHHHHRH"],
]) {
  test(`a changed experiment dismisses a stale copy field for ${first}`, async ({ page }) => {
    await mockClipboard(page, true);
    await page.goto(index.href + first);
    await expectLink(page, first);
    const copy = page.locator(`[data-share="${first.slice(1).split("/")[0]}"]`);
    const fallback = page.locator(".share-fallback input");
    await copy.click();
    await expect(fallback).toHaveValue(publicBase + first);
    await page.evaluate(hash => { location.hash = hash; }, second);
    await expectLink(page, second);
    await expect(fallback).toHaveCount(0);
    await copy.click();
    await expect(fallback).toHaveValue(publicBase + second);
    await page.goBack();
    await expectLink(page, first);
    await expect(fallback).toHaveCount(0);
  });
}

test("a late clipboard denial cannot restore a previous selection or steal focus", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => new Promise((_, reject) => { window.deny = reject; }) },
    });
  });
  await page.goto(index.href + "#data/2024-09");
  await page.locator("[data-share='data']").click();
  await page.locator("#day").press("ArrowRight");
  await expectDay(page, 2);
  await page.evaluate(() => window.deny(new Error("Denied")));
  await expect(page.locator(".share-fallback")).toHaveCount(0);
  await expect(page.locator("#day")).toBeFocused();
});

test.describe("touch chart", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("scrolling across the plot preserves a selection; tapping selects a day", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Native touch drag requires CDP");
    const hash = "#data/2024-12/score/12";
    await page.goto(index.href + hash);
    await expectLink(page, hash);
    const center = () => page.locator("#day").evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
    const client = await page.context().newCDPSession(page);
    const touch = (type, ...touchPoints) => client.send("Input.dispatchTouchEvent", { type, touchPoints });
    for (const link of [hash, "#lab/HRRRH/HHHRH"]) {
      await page.evaluate(value => { location.hash = value; }, link);
      await expectLink(page, link);
      await center();
      const initial = await page.evaluate(() => scrollY);
      const [x, y] = await column(page, 25);
      await touch("touchStart", { x, y });
      for (const dy of [20, 40, 80, 120]) await touch("touchMove", { x, y: y - dy });
      await touch("touchEnd");
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(initial);
      await expectView(page, "2024-12", "score", 12);
      expect(await hashOf(page)).toBe(link);
    }
    await center();
    await page.touchscreen.tap(...await column(page, 25));
    await expectView(page, "2024-12", "score", 25);
    await expect.poll(() => hashOf(page)).toBe("#data/2024-12/score/25");
  });
});

test("scrolling the chart under a still mouse leaves the linked day alone", async ({ page }) => {
  const hash = "#data/2024-12/score/12";
  await page.goto(index.href + hash);
  await expectLink(page, hash);
  await page.locator("#day").evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const [x, y] = await column(page, 25);
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await page.mouse.move(x, y);
  await page.locator("#day").evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await expect.poll(() => page.evaluate(([x, y]) => document.elementFromPoint(x, y).id, [x, y])).toBe("day");
  await page.waitForTimeout(250); // Long enough for a browser's synthetic mouse events.
  await expectView(page, "2024-12", "score", 12);
  expect(await hashOf(page)).toBe(hash);
});
