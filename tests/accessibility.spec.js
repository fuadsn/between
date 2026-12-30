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
    const pull = page.locator("#pull");
    const opener = page.locator("#method-open");
    const dialog = page.locator("dialog#method");
    await expect(page.locator("#record")).toBeInViewport();
    for (const id of ["record", "data", "lab"]) await expect(page.locator(`#${id}`)).toBeVisible();
    await expect(dialog).toBeHidden();

    // Evaluate the local bundle directly, without injecting a script tag or relaxing CSP.
    await page.evaluate(axe.source);
    await audit(page, "initial record");
    for (const n of [1, 2]) {
      await pull.click();
      await audit(page, `after pull ${n}`);
    }

    await opener.focus();
    await opener.press("Enter");
    await expect(page.locator("dialog#method:modal:focus-within")).toBeVisible();
    await audit(page, "method open");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
    await audit(page, "method dismissed");
  });
}
