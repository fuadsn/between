import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { previewDay } from "./preview.js";

const index = new URL("../dist/index.html", import.meta.url).href;
const { months } = JSON.parse(readFileSync(new URL("../data/cohort.json", import.meta.url), "utf8"));

async function save(page, selector, filename) {
  const button = page.locator(selector);
  await expect(button).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
  expect(download.suggestedFilename()).toBe(filename);
  return readFileSync(await download.path());
}

async function savePrint(page, a, b) {
  const lab = page.locator("#lab");
  await expect(lab).toHaveAttribute("data-a", a);
  await expect(lab).toHaveAttribute("data-b", b);
  const png = await save(page, "button#save-print", `between-${a}-${b}.png`);
  expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(png.toString("latin1", 12, 16)).toBe("IHDR");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1600, 1000]);
  return png;
}

test("daily CSV covers all 852 UTC creation dates with one count per clock", async ({ page }) => {
  await page.goto(index + "#data/2024-12/latest/31");
  const csv = (await save(page, "#download-days", "between-days-2026-12-30.csv")).toString("utf8");
  const rows = csv.split("\r\n");
  expect(rows.shift()).toBe("written_utc,bothHelpful,laterDecision,laterChange,laterScore");
  expect(rows.pop()).toBe("");
  expect(rows).toHaveLength(852);
  expect(rows).toEqual(months.flatMap(m => m.days.map(d =>
    `${m.month}-${String(d.day).padStart(2, "0")},${d.bothHelpful},0,${d.laterChange},${d.bothHelpful}`)));
});

async function captureText(page) {
  await page.addInitScript(() => {
    const fill = CanvasRenderingContext2D.prototype.fillText;
    window.words = [];
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (!this.canvas.isConnected && this.canvas.width === 1600) window.words.push(String(text));
      return fill.call(this, text, ...args);
    };
  });
  return () => page.evaluate(() => window.words.splice(0).join(" "));
}

test("daily artwork shows the selected date in its month, even during a hover preview", async ({ page }) => {
  const text = await captureText(page);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, filename, clock, month, selection] of [
    ["2024-09", "2024-09-01-change", "Last change", "21.0% Whole month 1,332 of 6,345 changed later",
      "13.9% September 1 28 of 202 changed later"],
    ["2024-12/change/4", "2024-12-04-change", "Last change", "44.8% Whole month 4,129 of 9,213 changed later",
      "60.4% December 4 160 of 265 changed later"],
    ["2024-09/latest/30", "2024-09-30-latest", "Latest decision", "0.0% Whole month 0 of 6,345 had a later decision",
      "0.0% September 30 0 of 234 had a later decision"],
    ["2025-02/score/28", "2025-02-28-score", "Last score", "100.0% Whole month 7,044 of 7,044 were scored again",
      "100.0% February 28 199 of 199 were scored again"],
  ]) {
    const hash = `#data/${path}`;
    await page.goto(index + hash);
    await expect(page.locator("#calendar")).toBeFocused();
    await expect(page.locator("#month")).toHaveValue(path.slice(0, 7));
    await expect(page.locator("#day")).toHaveValue(path.split("/")[2] ?? "1");
    await previewDay(page, 15);
    await expect(page.locator("#day")).toHaveValue("15");
    // Trigger the export without moving the pointer out of the plot.
    const [file] = await Promise.all([
      page.waitForEvent("download"), page.locator("#save-day").evaluate(button => button.click()),
    ]);
    expect(file.suggestedFilename()).toBe(`between-${filename}.png`);
    const png = readFileSync(await file.path());
    expect(png.toString("latin1", 12, 16)).toBe("IHDR");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1600, 1000]);
    const words = await text();
    expect(words).toContain(`${clock} Later than first Helpful Same time`);
    expect(words).toContain(`${month} ${selection}`);
    expect(words).toContain("fuadsn.github.io/between/" + hash);
    await expect(page).toHaveURL(index + hash);
  }
});

test("a replay PNG includes only played steps and a link to the full editable pair at that step", async ({ page }) => {
  const text = await captureText(page);
  await page.goto(index + "#lab/HHHRH/HRHRH/3");
  await expect(page.locator("#lab")).toHaveAttribute("data-step", "3");
  const png = await save(page, "#save-print", "between-HHHRH-HRHRH-step-3.png");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1600, 1000]);
  const words = await text();
  expect(words).toContain("Invented histories through scoring step 3 of 5.");
  expect(words).toContain("One field differs.");
  expect(words).toContain("Last change at Step 1 Step 3");
  expect(words).not.toContain("Step 5");
  expect(words).toContain("fuadsn.github.io/between/#lab/HHHRH/HRHRH/3");
  await page.locator('#replay-steps [value="4"]').check();
  const next = await save(page, "#save-print", "between-HHHRH-HRHRH-step-4.png");
  expect(next.equals(png)).toBe(false);
  expect(await text()).toContain("Last change at Step 4 Step 4");
});

test("month artwork includes both denominators, differences and the exact share link", async ({ page }) => {
  const text = await captureText(page);
  await page.goto(index + "#compare/2024-09/2024-12");
  const original = await save(page, "#save-months", "between-2024-09-2024-12.png");
  expect(original.toString("latin1", 12, 16)).toBe("IHDR");
  expect([original.readUInt32BE(16), original.readUInt32BE(20)]).toEqual([1600, 1000]);
  const words = await text();
  expect(words).toContain("September 2024 December 2024");
  expect(words).toContain("0.5 percentage points apart 75.8% 6,345 of 8,367 75.4% 9,213 of 12,222");
  expect(words).toContain("23.8 percentage points apart 21.0% 1,332 of 6,345 44.8% 4,129 of 9,213");
  expect(words).toContain("Under X’s published rules");
  expect(words).toContain("fuadsn.github.io/between/#compare/2024-09/2024-12");
  await page.locator("#swap-months").click();
  const reversed = await save(page, "#save-months", "between-2024-12-2024-09.png");
  expect(reversed.equals(original)).toBe(false);
  expect(await text()).toContain("44.8% 4,129 of 9,213 21.0% 1,332 of 6,345");
  await page.locator("#swap-months").click();
  expect((await save(page, "#save-months", "between-2024-09-2024-12.png")).equals(original)).toBe(true);
});

test("departure artwork adds the two groups once and links to the original view", async ({ page }) => {
  const text = await captureText(page);
  const hash = "#compare/2024-09/2024-12/departures";
  await page.goto(index + hash);
  await expect(page.locator("#view-departures")).toBeChecked();
  const png = await save(page, "#save-months", "between-2024-09-2024-12-departures.png");
  expect(png.toString("latin1", 12, 16)).toBe("IHDR");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1600, 1000]);
  const words = await text();
  expect(words).toContain("Minimum share of all notes first rated Helpful.");
  expect(words).toContain("18.3 percentage points apart");
  expect(words).toContain("September 2024 40.1% 3,354 of 8,367 December 2024 58.4% 7,138 of 12,222");
  expect(words).toContain("2,022 3,009 Returned and ended Helpful + 1,332 + 4,129");
  expect(words).toContain("= 3,354 = 7,138 No later change detected 5,013 5,084");
  expect(words).toContain("Needs More Ratings or Not Helpful");
  expect(words).toContain("fuadsn.github.io/between/" + hash);
  await page.locator("#view-returns").check();
  const other = await save(page, "#save-months", "between-2024-09-2024-12.png");
  expect(png.equals(other)).toBe(false);
  expect(await text()).not.toContain("departures");
});

test("the experiment image follows the field, selected history and its counterexample", async ({ page }) => {
  const text = await captureText(page);
  await page.goto(index + "#extra/three");
  await expect(page.locator("#unknown-count")).toHaveText("11,688");
  const png = await save(page, "#save-extra", "between-extra-three.png");
  expect(png.toString("latin1", 12, 16)).toBe("IHDR");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1600, 1000]);
  const start = await text();
  expect(start).toContain("All three together 11,688 of 19,683 histories");
  expect(start).toContain("Ends Helpful 4,585 of 6,561 Ends Needs More Ratings 3,338 of 6,561 Ends Not Helpful 3,765 of 6,561");
  expect(start).toContain("A H N R N H H H H H 1 return B H R H N H H H H H 2 returns");
  expect(start).toContain("fuadsn.github.io/between/#extra/three");
  await page.locator("#dot-index").press("Home");
  await page.locator("#dot-index").press("ArrowRight");
  const next = await save(page, "#save-extra", "between-extra-three-HHHHHHRHH.png");
  expect(next.equals(png)).toBe(false);
  const sample = await text();
  expect(sample).toContain("Only A fits all ten fields.");
  expect(sample).toContain("Changes: 3 in A, 5 in B.");
  expect(sample).toContain("#extra/three/HHHHHHRHH");
  await page.locator("#extra-options [value=entries]").check();
  await page.locator("#dot-index").press("End");
  await save(page, "#save-extra", "between-extra-entries-NNNNNNNNN.png");
  const unique = await text();
  expect(unique).toContain("Entries into Helpful 0 of 19,683");
  expect(unique).toContain("A N N N N N N N N N 0 returns Only A fits all eight fields.");
  expect(unique).toContain("#extra/entries/NNNNNNNNN");
  await page.locator("#extra-reset").click();
  await page.locator("#extra-options [value=three]").check();
  expect((await save(page, "#save-extra", "between-extra-three.png")).equals(png)).toBe(true);
  await page.locator("#extra-four").click();
  await expect(page.locator("#matches-heading")).toHaveText("43 histories match A");
  await save(page, "#save-extra", "between-extra-three-HNRNRNRNH.png");
  const four = await text();
  expect(four.replace(/\s+/g, " ")).toContain("Histories matching A / 1 return: 1 · 2 returns: 10 · 3 returns: 24 · 4 returns: 8");
  expect(four).toContain("#extra/three/HNRNRNRNH");
});

test("CSV holds exactly the 28 monthly aggregates", async ({ page }) => {
  await page.goto(index);
  const csv = (await save(page, "button#download", "between-months-2026-12-30.csv")).toString("utf8");
  const lines = csv.split("\r\n");
  expect(lines.shift()).toBe(
    "written_utc,total,firstHelpful,bothHelpful,laterChange,samePair,withinHour,atLeastDay,missingChange",
  );
  expect(lines.pop()).toBe(""); // The last row also ends in CRLF.
  expect(lines).toHaveLength(28);
  // Exact lines also rule out bare newlines, daily counts and any other extra field.
  expect(lines).toEqual(months.map(m => [
    m.month, m.total, m.firstHelpful, m.bothHelpful, m.laterChange,
    m.samePair, m.withinHour, m.atLeastDay, m.missingChange,
  ].join(",")));
});

test("PNG follows the comparison control", async ({ page }) => {
  await page.goto(`${index}#lab/HHHRH/HRHRH`);
  const match = await savePrint(page, "HHHRH", "HRHRH");
  await page.locator("#try-control").click();
  const different = await savePrint(page, "HHHRH", "HNHRH");
  expect(different.equals(match)).toBe(false);
  // Restoring the example restores the bytes, so the difference above came from the histories.
  await page.locator("#try-control").click();
  expect((await savePrint(page, "HHHRH", "HRHRH")).equals(match)).toBe(true);
});

for (const [a, b] of [["R", "N"], ["RRNNRHHNR", "HRHRHRHRH"]]) {
  test(`PNG keeps its size at length ${a.length}`, async ({ page }) => {
    await page.goto(`${index}#lab/${a}/${b}`);
    await savePrint(page, a, b);
  });
}
