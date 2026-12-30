import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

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
