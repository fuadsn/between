import { expect, test } from "@playwright/test";

const index = new URL("../dist/index.html", import.meta.url);

test.beforeEach(async ({ page }) => {
  await page.goto(index.href + "#lab");
});

function step(page, row, n) {
  return page.getByRole("radiogroup", { name: `History ${row}, step ${n}`, exact: true });
}

test("nine adjacent choices stay separated on a phone and beside the field list", async ({ page }) => {
  await page.goto(index.href + "#lab/HHHHHHHHH/NNNNNNNNN");
  await expect(page.locator("#lab")).toHaveAttribute("data-b", "NNNNNNNNN");
  for (const width of [320, 390, 886, 1041, 1440]) {
    await page.setViewportSize({ width, height: 760 });
    for (const row of ["a", "b"]) {
      const sizes = await page.locator(`#trace-${row} input:checked + b`).evaluateAll(letters =>
        letters.map(el => {
          const dot = el.getBoundingClientRect();
          const target = el.previousElementSibling.getBoundingClientRect();
          return [dot.width, target.width - dot.width];
        }));
      expect(sizes).toHaveLength(9);
      for (const [diameter, gap] of sizes) {
        expect(diameter).toBeGreaterThanOrEqual(24);
        expect(gap).toBeGreaterThan(2);
      }
    }
  }
});

async function choose(page, row, n, value) {
  const choice = step(page, row, n).locator(`input[value="${value}"]`);
  await choice.check();
  await expect(choice).toBeChecked();
}

async function expectRows(page, a, b) {
  await expect(page.locator("#step-count")).toHaveText(new RegExp(`^${a.length}\\b`));
  for (const [row, trace] of [["a", a], ["b", b]]) {
    const controls = page.locator(`#trace-${row} input:checked`);
    await expect(controls).toHaveCount(trace.length);
    expect(await controls.evaluateAll(nodes => nodes.map(el => el.value).join(""))).toBe(trace);
  }
}

function field(page, label) {
  return page.locator("#fields > div").filter({ has: page.getByText(label, { exact: true }) }).locator("dd");
}

async function expectMatch(page) {
  await expect(page.locator("#verdict")).not.toHaveAttribute("data-different");
  await expect(page.locator("#fields dt")).toHaveCount(7);
  await expect(page.locator("#fields dd")).toHaveCount(7);
}

test("the control changes only the latest decision time and restores the match", async ({ page }) => {
  const control = page.locator("#try-control");
  const latest = field(page, "Latest decision at");
  await expectRows(page, "HHHRH", "HRHRH");
  await expect(page.locator("#match-detail")).toHaveText(/\b1\b.*\b2\b/);
  await expectMatch(page);
  await expect(latest).toHaveText([/Step 1/]);

  await control.click();
  await expectRows(page, "HHHRH", "HNHRH");
  await expect(page.locator("#verdict")).toHaveAttribute("data-different");
  await expect(page.locator("#fields dd")).toHaveCount(8);
  await expect(latest).toHaveText([/A: Step 1/, /B: Step 3/]);

  await control.click();
  await expectRows(page, "HHHRH", "HRHRH");
  await expectMatch(page);
  await expect(latest).toHaveText([/Step 1/]);
});

test("return markers follow the start of each new Helpful run", async ({ page }) => {
  const markers = row => page.locator(`#trace-${row} [data-return] span`);
  await expect(markers("a")).toHaveText(["5"]);
  await expect(markers("b")).toHaveText(["3", "5"]);
  const third = step(page, "B", 3).getByRole("radio", { checked: true });
  await expect(third).toHaveAccessibleDescription("Return to Helpful");
  await choose(page, "B", 2, "H");
  await expect(markers("b")).toHaveText(["5"]);
  await expect(third).toHaveAccessibleDescription("");
  await choose(page, "B", 4, "H");
  await expect(markers("b")).toHaveCount(0);
  await choose(page, "B", 3, "N");
  await expect(markers("b")).toHaveText(["4"]);
});

test("arrow keys change one status and Tab moves to the next step", async ({ page }) => {
  const group = step(page, "B", 2);
  await group.getByRole("radio", { name: "Needs More Ratings" }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(group.getByRole("radio", { name: "Not Helpful" })).toBeFocused();
  await expectRows(page, "HHHRH", "HNHRH");
  await expect(page).toHaveURL(index.href + "#lab/HHHRH/HNHRH");
  await page.keyboard.press("ArrowUp");
  await expectMatch(page);
  await page.keyboard.press("Tab");
  await expect(step(page, "B", 3).getByRole("radio", { checked: true })).toBeFocused();
});

test("a phone shows the verdict next to edits and leads to the saved values", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const shortcut = page.locator("#view-fields");
  await expect(shortcut).toBeVisible();
  await expect(shortcut).toContainText("All seven fields match.");
  await choose(page, "B", 2, "N");
  await expect(shortcut).toContainText("One field differs.");
  await expect(page.locator("#lab-hint")).toContainText("step 1 in A, step 3 in B");
  const url = page.url();
  await shortcut.press("Enter");
  await expect(page.locator("#saved-heading")).toBeFocused();
  await expect(field(page, "Latest decision at").last()).toBeInViewport();
  await expect(page).toHaveURL(url);
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(shortcut).toBeHidden();
});

test("identical traces always have a next experiment", async ({ page }) => {
  await page.goto(index.href + "#lab/R/R");
  const control = page.locator("#try-control");
  await expect(control).toHaveText("Change one step");
  await control.click();
  await expectRows(page, "R", "H");
  await control.click();
  await expectRows(page, "R", "R");
  await page.goto(index.href + "#lab/HHRH/HHRH");
  await expect(control).toHaveText("Try another match");
  await control.click();
  await expectRows(page, "HHRH", "HRRH");
  await expectMatch(page);
});

test("edits survive repeated appends at both length limits; all R has no decisions or change", async ({ page }) => {
  const fewer = page.locator("#shorten");
  const more = page.locator("#lengthen");
  for (let n = 5; n > 1; n--) await fewer.click();
  await expect(fewer).toBeDisabled();
  await expectRows(page, "H", "H");

  await choose(page, "A", 1, "R");
  await choose(page, "B", 1, "N");
  for (let n = 1; n < 9; n++) await more.click();
  await expect(more).toBeDisabled();
  await expectRows(page, "RRRRRRRRR", "NNNNNNNNN");
  await expect(field(page, "Last scored at")).toHaveText([/Step 9/]);
  await expect(field(page, "Last change at")).toHaveText([/A: —/, /B: Step 1/]);

  await page.locator("#try-control").click();
  await expectRows(page, "RRRRRRRRR", "RRRRRRRRR");
  await expectMatch(page);
  for (const label of ["First decision", "First decision at", "Latest decision", "Latest decision at", "Last change at"]) {
    await expect(field(page, label)).toHaveText("—");
  }
  await expect(field(page, "Last recorded status")).toHaveText("Needs More Ratings");
  await expect(field(page, "Last scored at")).toHaveText("Step 9");

  await page.locator("#reset").click();
  await expectRows(page, "HHHRH", "HRHRH");
  await expectMatch(page);
  await expect(more).toBeEnabled();
  await expect(fewer).toBeEnabled();
});

test("per-step counts use the same denominator and separators as the match total", async ({ page }) => {
  await page.goto(index.href + "#lab/HRRRRRRRN/HHHHHHHHN");
  await page.locator("#fits summary").click();
  await expect(page.locator("#fit-count")).toContainText("1,094 histories fit");
  await expect(page.locator("#fit-returns")).toContainText("244 of 1,094");
});

test("pages through 64 compatible histories and keeps the chosen B until A changes the matches", async ({ page }) => {
  await page.locator("#fits summary").click();
  await expect(page.locator("#fit-returns")).toHaveText("Every match returns at step 5. At step 3, 1 of 4 shows a return.");
  const samples = page.locator("#alternatives button");
  const previous = page.locator("#previous-fits");
  const next = page.locator("#next-fits");
  await expect(samples).toHaveCount(4);
  await expect(next).toBeHidden();

  for (let n = 5; n < 9; n++) await page.locator("#lengthen").click();
  await choose(page, "A", 4, "H");
  await choose(page, "A", 8, "R");
  await expect(page.locator("#fit-count")).toHaveText(/\b64\b.*1–4/);
  await expect(page.locator("#fit-returns")).toContainText("Every match returns at step 9.");
  await expect(page.locator("#fit-returns")).toContainText("3 (16 of 64)");
  await expect(previous).toBeDisabled();

  // H, six independent H/R choices, then RH.
  const seen = new Set();
  for (let i = 0; i < 8; i++) {
    if (i) await next.click();
    await expect(samples).toHaveCount(8);
    for (const trace of await samples.locator("code").allTextContents()) {
      expect(trace).toMatch(/^H[HR]{6}RH$/);
      seen.add(trace);
    }
  }
  expect(seen.size).toBe(64);
  await expect(next).toBeDisabled();

  const chosen = await samples.first().locator("code").innerText();
  await samples.first().click();
  await expectRows(page, "HHHHHHHRH", chosen);
  await expectMatch(page);
  await previous.click();
  await expect(samples.locator("code")).not.toContainText([chosen]);
  await next.click();
  await expect(page.locator("#alternatives [aria-pressed=true] code")).toHaveText(chosen);

  await choose(page, "A", 8, "H");
  await expect(samples).toHaveCount(1);
  await expect(samples.locator("code")).toHaveText("HHHHHHHHH");
  await expect(page.locator("#fit-returns")).toBeHidden();
  await expect(page.locator("#fit-returns")).toBeEmpty();
  await expect(next).toBeHidden();
  await expectRows(page, "HHHHHHHHH", chosen);
});
