import { expect, test } from "@playwright/test";
import axe from "axe-core";

const app = new URL("../dist/index.html", import.meta.url).href;
const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

// The three browser projects, offline mode and reduced motion come from playwright.config.js.
async function audit(page, state) {
  await test.step(state, async () => {
    const { overflow, failures, review } = await page.evaluate(async tags => {
      await document.fonts.ready;
      const root = document.documentElement;
      const modal = document.querySelector("dialog#method[open]");
      const overflow = [];
      for (const el of [root, modal].filter(Boolean)) {
        if (el.scrollWidth > el.clientWidth + 1) {
          overflow.push(`${el.id || "page"}: ${el.scrollWidth}px content in ${el.clientWidth}px`);
        }
      }
      if (modal) {
        const { left, right, top, bottom } = modal.getBoundingClientRect();
        if (left < -1 || right > root.clientWidth + 1 || top < -1 || bottom > innerHeight + 1) {
          overflow.push(`dialog outside viewport: ${[left, top, right, bottom].map(Math.round)}`);
        }
      }

      const { violations, incomplete } = await window.axe.run(document, {
        runOnly: { type: "tag", values: tags },
        resultTypes: ["violations", "incomplete"],
      });
      const failures = violations.map(({ id, nodes }) => {
        const examples = nodes.slice(0, 3).map(({ target, failureSummary }) =>
          `${target.join(" → ")}: ${failureSummary?.replace(/\s+/g, " ")}`);
        return `${id} (${nodes.length})\n${examples.join("\n")}`;
      });
      return { overflow, failures, review: incomplete.map(rule => rule.id) };
    }, tags);

    // Incomplete axe checks need manual review; they are not passes or confirmed violations.
    if (review.length) {
      test.info().annotations.push({ type: "manual review", description: `${state}: ${review.join(", ")}` });
    }
    expect.soft([...overflow, ...failures], state).toEqual([]);
  });
}

for (const width of [320, 390, 768, 1440]) {
  test(`offline accessibility and reflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 900 });
    await page.goto(app);
    const opener = page.locator("#method-open");
    const dialog = page.locator("dialog#method");
    await expect(page.locator("#record")).toBeInViewport();
    for (const id of ["record", "data", "lab"]) await expect(page.locator(`#${id}`)).toBeVisible();
    await expect(dialog).toBeHidden();

    // Evaluate the local bundle directly, without injecting a script tag or relaxing CSP.
    await page.evaluate(axe.source);
    await audit(page, "initial record");
    for (const hash of ["#record/2", "#data/2024-12/score/23", "#compare/2026-11/2024-12",
      "#compare/2024-09/2024-12/departures", "#lab/HHHRH/HRHRH/3", "#lab/HHHRH/HNHRH",
      "#extra/three", "#extra/three/HNRNRNRNH", "#extra/entries/HHHHHHHRH", "#extra/none/RRRRRRRRR"]) {
      await page.goto(app + hash);
      await audit(page, hash);
    }

    await page.locator("#all-months summary").click();
    await page.locator("#month-table button").nth(2).click();
    await audit(page, "sorted monthly table");
    await page.locator("#all-months summary").click();
    await opener.focus();
    await opener.press("Enter");
    await expect(page.locator("dialog#method:modal:focus-within")).toBeVisible();
    await audit(page, "method open");
    await dialog.locator(".method-detail summary").first().press("Enter");
    await dialog.locator("[aria-controls=checks-heading]").press("Enter");
    await dialog.locator("#recount summary").press("Enter");
    await audit(page, "timestamps and archive controls");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
    await audit(page, "method dismissed");
  });
}

test("forced colors leave a readable month picker and visible, editable status choices", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(app + "#data/2024-09");
  await expect(page.locator("#skyline")).toBeHidden();
  await expect(page.locator("#month")).toBeInViewport();
  await page.locator("#month").selectOption("2024-12");
  await expect(page.locator("#chart-rate")).toHaveText("44.8%");
  await page.goto(app + "#compare/2024-12/2025-12");
  await page.locator("#swap-months").click();
  await expect(page.locator(".measure-return .pair-value strong")).toHaveText(["8.1%", "44.8%"]);
  await expect(page.locator(".measure-return line")).toHaveCSS("stroke-dasharray", /6/);
  await page.locator("#view-returns").press("ArrowRight");
  await expect(page.locator("#view-departures")).toBeFocused();
  await expect(page.locator("#view-departures + span")).toHaveCSS("text-decoration-line", "underline");
  await expect(page.locator(".outcomes tr.n td:visible")).toHaveText(["1,664", "7,138"]);
  await expect(page.locator(".departure-value svg:visible")).toHaveCount(0);
  await page.locator("#all-months summary").press("Enter");
  await page.locator("#month-table thead button").nth(2).press("Space");
  const sorted = page.locator("#month-table [aria-sort=descending] button");
  await expect(sorted).toBeFocused();
  await expect(sorted).toHaveCSS("text-decoration-line", "underline");
  await expect(page.locator("#month-table tbody tr:first-child td").nth(1)).toHaveText("58.4%");
  await expect(page.locator("#table-order")).toHaveText("Min. left %, descending. First: Dec 2024, 58.4%.");
  await page.goto(app + "#lab/HHHRH/HRHRH/3");
  await expect(page.locator("#saved-heading")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#replay-steps :checked")).toHaveValue("4");
  await expect(page.locator("#replay-steps :checked")).toBeFocused();
  await page.goto(app + "#lab/HHHRH/HRHRH");
  const step = page.getByRole("radiogroup", { name: "History B, step 2" });
  const colors = await step.evaluate(group => {
    const checked = getComputedStyle(group.querySelector(":checked + b"));
    const dot = getComputedStyle(group.querySelector("label"), "::after");
    return { dot: dot.backgroundColor, paper: getComputedStyle(document.documentElement).backgroundColor,
      ink: checked.color, fill: checked.backgroundColor };
  });
  expect(colors.dot).not.toBe("rgba(0, 0, 0, 0)");
  expect(colors.dot).not.toBe(colors.paper);
  expect(colors.ink).not.toBe(colors.fill);
  await step.getByRole("radio", { checked: true }).press("ArrowDown");
  await expect(page.locator("#match-title")).toHaveText("One field differs.");
  await expect(step.locator('input[value="N"]')).toBeFocused();
  await page.evaluate(axe.source);
  await audit(page, "forced colors after an edit");
  await page.goto(app + "#extra/three");
  await expect(page.locator(".dot-map:visible, .dot-key:visible")).toHaveCount(0);
  await expect(page.locator("#dot-index")).toHaveCSS("opacity", "1");
  await expect(page.locator("#extra-options :checked + span")).toHaveCSS("text-decoration-line", "underline");
  await page.locator("#dot-index").press("End");
  await expect(page.locator(".sample code")).toHaveText("NNNNNNNNN");
  await audit(page, "forced colors with an invented history selected");
});
