import { expect, test } from "@playwright/test";

const app = new URL("../dist/index.html", import.meta.url).href;
const initial = ["HNRNHHHHH", "HRHNHHHHH"];
const expected = {
  none: ["18,010", "6,385", "5,768", "5,857"],
  label: ["17,946", "6,353", "5,768", "5,825"],
  time: ["17,406", "6,173", "5,478", "5,755"],
  changes: ["12,790", "5,131", "3,568", "4,091"],
  three: ["11,688", "4,585", "3,338", "3,765"],
  entries: ["0", "0", "0", "0"],
};

async function selection(page, field, a, b) {
  const hash = `#extra/${field}` + (a === initial[0] ? "" : `/${a}`);
  await expect(page).toHaveURL(app + hash);
  await expect(page.locator("#extra-options :checked")).toHaveValue(field);
  await expect(page.locator("#unknown-count, .squares b")).toHaveText(expected[field]);
  await expect(page.locator(".sample code")).toHaveText(b ? [a, b] : [a]);
  await expect(page.locator("#extra-play")).toHaveAttribute("href", `#lab/${a}/${b ?? a}`);
  await expect(page.locator(".dot-map[data-chosen] canvas")).toHaveAttribute("id", `dots-${a[8]}`);
}

test("opening the foldout computes the six totals without changing the editable pair", async ({ page }) => {
  await page.goto(app + "#lab/HHHRH/HNHRH/3");
  await expect(page.locator("#saved-heading")).toBeFocused();
  await expect(page.locator("#unknown-count")).toBeEmpty();
  const summary = page.locator("#extra-heading");
  await summary.press("Enter");
  await expect(page.locator("#unknown-count:visible")).toHaveText("18,010");
  await expect(page.locator(".sample b")).toHaveText(["H", "H", "H"]);
  await expect(page.locator(".sample strong")).toHaveText(["1 return", "2 returns"]);
  await expect(page).toHaveURL(app + "#lab/HHHRH/HNHRH/3");
  await page.keyboard.press("Tab");
  // WebKit stops at the ends of radio groups. Go back up to the baseline.
  for (const [i, field] of ["label", "time", "changes", "three", "entries", "three", "changes", "time", "label", "none"].entries()) {
    await page.keyboard.press(i < 5 ? "ArrowDown" : "ArrowUp");
    await selection(page, field, ...initial);
    await expect(page.locator("#extra-options :checked")).toBeFocused();
  }
  await expect(page.locator("#lab")).toHaveAttribute("data-b", "HNHRH");
  await expect(page.locator("#lab")).toHaveAttribute("data-step", "3");
});

test("move one dot, row or square at a time, then replay the selected pair and return to it", async ({ page, browserName }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(app + "#extra/three");
  const heading = page.locator("#extra-heading");
  const cursor = page.getByRole("slider", { name: "Inspect an invented history" });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  await selection(page, "three", ...initial);
  await page.keyboard.press("Tab");
  await expect(page.locator("#extra-options [value=three]")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(cursor).toBeFocused();
  await expect(cursor).toHaveValue("5842");
  await expect(cursor).toHaveAccessibleDescription(/A: 1 return\. B: 2 returns\. Both switch five times/);
  for (const [key, a, b] of [
    ["ArrowRight", "HNRNHHRHH", "HNHNHHRHH"], ["ArrowLeft", ...initial],
    ["ArrowDown", "HNRNHHHRH", "HHHNHRHRH"], ["ArrowUp", ...initial],
    ["PageDown", "HNRNHHHHR", "HNHNHHHHR"], ["PageUp", ...initial],
    ["End", "NNNNNNNNN"], ["ArrowRight", "NNNNNNNNN"], ["Home", "HHHHHHHHH"],
    ["ArrowRight", "HHHHHHRHH", "HHHHRHRHH"],
  ]) {
    await page.keyboard.press(key);
    await selection(page, "three", a, b);
    await expect(cursor).toBeFocused();
    await expect(page.locator(".dot-map[data-chosen] i")).toBeInViewport({ ratio: .99 });
  }
  await expect(page.locator("#extra-why")).toHaveText(/Only A fits all ten.*Changes: 3 in A, 5 in B/);
  await expect(cursor).toHaveAttribute("aria-valuetext", /^Helpful, .*Needs More Ratings, Helpful, Helpful\. 1 return\./);
  await expect(cursor).toHaveAccessibleDescription(/A: 1 return\. B: 2 returns\. Only A fits all ten/);
  // Safari's default keyboard settings include links with Option-Tab.
  await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
  await expect(page.locator("#extra-play")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#lab")).toHaveAttribute("data-a", "HHHHHHRHH");
  await expect(page.locator("#lab")).toHaveAttribute("data-b", "HHHHRHRHH");
  await expect(page.locator("#match-title")).toHaveText("All seven fields match.");
  await page.goBack();
  await expect(heading).toBeFocused();
  await selection(page, "three", "HHHHHHRHH", "HHHHRHRHH");
  await page.locator("#extra-reset").press("Enter");
  await selection(page, "three", ...initial);
  await expect(cursor).toBeFocused();
});

test("locate an edited nine-step history on the map and return to the same pair", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(app + "#lab/HHHHHHHR/HRHRHRHR");
  const link = page.locator("#map-history");
  await expect(link).toBeHidden();
  await page.locator("#lengthen").press("Enter");
  const last = page.getByRole("radiogroup", { name: "History A, step 9" });
  await last.getByRole("radio", { name: "Helpful", exact: true }).check();
  const full = "#lab/HHHHHHHRH/HRHRHRHRR";
  await expect(page).toHaveURL(app + full);
  await expect(link).toHaveAttribute("href", "#extra/none/HHHHHHHRH");
  await link.press("Enter");
  await selection(page, "none", "HHHHHHHRH", "HHHHHRHRH");
  await expect(page.locator("#extra-heading")).toBeFocused();
  await page.locator("#extra-options [value=changes]").check();
  await expect(link).toHaveAttribute("href", "#extra/changes/HHHHHHHRH");
  await page.goBack();
  await expect(page).toHaveURL(app + full);
  await expect(page.locator("#lab")).toHaveAttribute("data-b", "HRHRHRHRR");
  await page.locator("#replay-steps [value='8']").check();
  await expect(link).toBeHidden();
  await page.locator("#replay-steps [value='9']").check();
  await expect(link).toHaveAttribute("href", "#extra/changes/HHHHHHHRH");
  await last.getByRole("radio", { name: "Not Helpful" }).check();
  await expect(link).toHaveAttribute("href", "#extra/changes/HHHHHHHRN");
  await link.click();
  await expect(page).toHaveURL(app + "#extra/changes/HHHHHHHRN");
  await expect(page.locator(".sample code").first()).toHaveText("HHHHHHHRN");
  await expect(page.locator(".dot-map[data-chosen] canvas")).toHaveAttribute("id", "dots-N");
  await page.goto(app + "#lab/HNRNHHHHH/HRHNHHHHH");
  await expect(link).toHaveAttribute("href", "#extra/changes");
  await page.locator("#reset").press("Enter");
  await expect(link).toBeHidden();
});

test("the same dot can lose its alternative when the record gains a field", async ({ page }) => {
  await page.goto(app + "#extra/none/HHHHHHHRH");
  const pair = ["HHHHHHHRH", "HHHHHRHRH"];
  await selection(page, "none", ...pair);
  await expect(page.locator("#extra-why")).toContainText("64 histories fit all seven fields");
  const groups = page.locator("#match-groups li");
  await expect(groups.locator("span")).toHaveText(["7 histories", "35 histories", "21 histories", "1 history"]);
  await page.getByRole("radio", { name: "Number of status changes" }).check();
  await selection(page, "changes", ...pair);
  await expect(page.locator("#extra-why")).toContainText("7 histories fit all eight fields. Each has 1 return.");
  await expect(groups.locator("span")).toHaveText(["7 histories"]);
  await expect(groups.locator("a")).toHaveAttribute("href", "#lab/HHHHHHRRH/HHHHHHHRH");
  await page.getByRole("radio", { name: "All three together" }).check();
  await expect(groups).toHaveCount(0);
  await expect(page.locator(".breakdown")).toBeHidden();
  await page.getByRole("radio", { name: "Number of status changes" }).check();
  await page.reload();
  await selection(page, "changes", ...pair);
  await page.getByRole("radio", { name: "Entries into Helpful" }).check();
  await selection(page, "entries", ...pair);
  await expect(page.locator("#extra-why")).toContainText("Entries into Helpful: 2 in A, 3 in B");
});

test("replay each possible return count for one ten-field record", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(app + "#extra/entries");
  await expect(page.locator("#matches-heading")).toHaveText("11 histories match A");
  await page.locator("#extra-four").press("Enter");
  const a = "HNRNRNRNH", b = "HNHNHNHNH";
  await selection(page, "three", a, b);
  await expect(page.locator("#extra-four")).toBeHidden();
  await expect(page.locator("#matches-heading")).toHaveText("43 histories match A");
  await expect(page.locator("#extra-why")).toContainText("B returns at steps 3, 5, 7 and 9");
  const groups = page.locator("#match-groups");
  const counts = ["1 history", "10 histories", "24 histories", "8 histories"];
  const labels = ["1 return", "2 returns", "3 returns", "4 returns"];
  await expect(groups.locator("b")).toHaveText(labels);
  await expect(groups.locator("span")).toHaveText(counts);
  const shares = await groups.locator("i").evaluateAll(nodes => nodes.map(el =>
    parseFloat(getComputedStyle(el, "::before").width) / el.getBoundingClientRect().width));
  for (const [i, example] of [a, "HNHNRNRNH", "HNHNHNRNH", b].entries()) {
    expect(shares[i]).toBeCloseTo(parseInt(counts[i]) / 43, 2);
    const link = groups.getByRole("link", { name: `${labels[i]} ${counts[i]}`, exact: true });
    await expect(link).toHaveAccessibleDescription("Replay an example as History A in the lab.");
    await expect(link).toHaveAttribute("href", `#lab/${example}/${i ? a : b}`);
    await link.press("Enter");
    await expect(page.locator("#trace-a p span")).toHaveText(labels[i]);
    await expect(page.locator("#match-title")).toHaveText("All seven fields match.");
    await page.goBack();
    await selection(page, "three", a, b);
  }
  await page.goto(app + "#extra/three/NRNRNRNNH");
  await expect(groups.locator("b")).toHaveText(["0 returns", ...labels.slice(0, 3)]);
  await expect(groups.locator("span")).toHaveText(["1 history", "5 histories", "12 histories", "4 histories"]);
});

test("a click selects the history under the ring at narrow and wide layouts", async ({ page }) => {
  await page.goto(app + "#extra/three");
  await expect(page.locator("#extra-heading")).toBeFocused();
  for (const width of [320, 390, 621, 961, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const key of "HRN") {
      const plot = page.locator(`#dots-${key}`);
      await plot.scrollIntoViewIfNeeded();
      const box = await plot.boundingBox();
      const x = Math.round(box.x + .35 * box.width), y = Math.round(box.y + .63 * box.height);
      await page.mouse.click(x, y);
      await expect(page.locator(".sample code").first()).toHaveText(new RegExp(`^[HRN]{8}${key}$`));
      const ring = await page.locator(".dot-map[data-chosen] i").boundingBox();
      expect(Math.abs(ring.x + ring.width / 2 - x)).toBeLessThan(box.width / 162 + 1);
      expect(Math.abs(ring.y + ring.height / 2 - y)).toBeLessThan(box.height / 162 + 1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  }
});

test.describe("touch", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("move by a single history or row with a tap, including at both ends", async ({ page }) => {
    await page.goto(app + "#extra/three/HHHHHHHHH");
    const controls = page.getByRole("group", { name: "Move History A" });
    const cursor = page.locator("#dot-index");
    const previous = controls.getByRole("button", { name: "Previous history" });
    const next = controls.getByRole("button", { name: "Next history" });
    const up = controls.getByRole("button", { name: "One row up" });
    const down = controls.getByRole("button", { name: "One row down" });
    await expect(previous).toBeDisabled();
    await expect(up).toBeDisabled();
    for (const button of [previous, next, up, down]) {
      const { width, height } = await button.boundingBox();
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
    }
    await controls.evaluate(el => el.scrollIntoView({ block: "center" }));
    const y = await page.evaluate(() => scrollY);
    for (const [button, value, trace] of [
      [next, 2, "HHHHHHRHH"], [down, 83, "HHHHHHRRH"], [previous, 82, "HHHHHHHRH"], [up, 1, "HHHHHHHHH"],
    ]) {
      await button.tap();
      await expect(cursor).toHaveValue(String(value));
      await expect(page).toHaveURL(`${app}#extra/three/${trace}`);
      await expect(page.locator(".sample code").first()).toHaveText(trace);
      expect(await page.evaluate(() => scrollY)).toBeCloseTo(y, 0);
    }
    await page.setViewportSize({ width: 844, height: 390 });
    await cursor.press("End");
    await expect(down).toBeDisabled();
    await expect(next).toBeDisabled();
    await up.tap();
    await expect(cursor).toHaveValue("19602");
    await down.tap();
    await expect(cursor).toHaveValue("19683");
    await expect(page.locator("#extra-play")).toHaveAttribute("href", "#lab/NNNNNNNNN/NNNNNNNNN");
  });

  test("tap a different ending and keep the selection after rotation", async ({ page }) => {
    await page.goto(app + "#extra/three");
    await page.locator("#dots-N").tap();
    await expect(page).toHaveURL(/#extra\/three\/[HRN]{8}N$/);
    const link = page.url();
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.locator(".sample code").first()).toHaveText(link.split("/").at(-1));
    await expect(page.locator("#dots-N")).toBeVisible();
    await page.locator("#extra-reset").tap();
    await selection(page, "three", ...initial);
  });
});

test("losing a drawing exposes the slider and restoration paints the latest selection", async ({ page }) => {
  await page.goto(app + "#extra/three");
  await selection(page, "three", ...initial);
  const colors = () => page.locator(".squares canvas").evaluateAll(nodes => nodes.map(c => {
    const rgba = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let gold = false, blue = false;
    for (let i = 0; i < rgba.length; i += 4) {
      if (rgba[i + 3] < 30) continue;
      if (rgba[i] > rgba[i + 2]) gold = true;
      if (rgba[i] < rgba[i + 2]) blue = true;
    }
    return [gold, blue];
  }));
  await expect.poll(colors).toEqual(Array(3).fill([true, true]));
  const plot = page.locator("#dots-R");
  await plot.dispatchEvent("contextlost");
  await expect(page.locator(".squares canvas:visible")).toHaveCount(0);
  await expect(page.locator(".dot-key")).toBeHidden();
  await expect(page.locator("#dot-index")).toHaveCSS("opacity", "1");
  await page.locator("#extra-options [value=entries]").check();
  await page.locator("#dot-index").press("End");
  await selection(page, "entries", "NNNNNNNNN");
  await expect(page.locator("#extra-play")).toHaveText("Edit A in the lab");
  await plot.dispatchEvent("contextrestored");
  await expect(page.locator(".squares canvas:visible")).toHaveCount(3);
  await expect.poll(colors).toEqual(Array(3).fill([false, true]));
  await expect(page.locator(".dot-key")).toBeVisible();
});

test("a missing canvas leaves all three counts and the inspector available", async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await page.goto(app + "#extra/three");
  await selection(page, "three", ...initial);
  await expect(page.locator("#save-extra")).toBeHidden();
  await expect(page.locator(".dot-map:visible")).toHaveCount(0);
  await expect(page.locator("#dot-index")).toHaveCSS("opacity", "1");
  await page.locator("#dot-index").press("PageDown");
  await selection(page, "three", "HNRNHHHHR", "HNHNHHHHR");
});

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 568 } });
  test("direct links reveal the six counts and the counterexample", async ({ page }) => {
    await page.goto(app + "#extra/three");
    const table = page.locator(".extra-static");
    await expect(table.locator(":target")).toBeInViewport();
    await expect(table.locator(":target dd")).toHaveText("11,688");
    await expect(table.locator("dd")).toHaveText(Object.values(expected).map(row => row[0]));
    await expect(page.locator("#extra")).toContainText("HNRNHHHHH and HRHNHHHHH", { useInnerText: true });
    await expect(page.locator("#extra .extra-live")).toBeHidden();
    const splits = await table.locator("dd").evaluateAll(nodes => nodes.map(dd => {
      const r = document.createRange();
      r.selectNodeContents(dd);
      return r.getClientRects().length;
    }));
    expect(splits).toEqual(Array(6).fill(1));
    await page.goto(app + "#extra/three/HNRNRNRNH");
    await expect(page.locator("#extra p:target")).toBeInViewport();
    await expect(page.locator("#extra p:target")).toContainText("43 histories match HNRNRNRNH");
  });
});
