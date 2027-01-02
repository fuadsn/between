import { test, expect } from "@playwright/test";

const site = new URL("../dist/index.html", import.meta.url).href;
const hash = "#data/2024-12/latest/11";
const current = ".method-bar [aria-current=location]";
const settle = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));

async function expectSection(page, label) {
  await settle(page);
  const button = page.locator(current);
  await expect(button).toHaveText(label);
  const heading = page.locator(`#${await button.getAttribute("aria-controls")}`);
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport({ ratio: .99 });
  const { top, bottom } = await heading.evaluate(el => ({
    top: el.getBoundingClientRect().top,
    bottom: document.querySelector(".method-bar").getBoundingClientRect().bottom,
  }));
  expect(top).toBeGreaterThan(bottom);
  await expect(page).toHaveURL(site + hash);
}

test("Method moves focus locally and returns to the exact day, clock and opener", async ({ page, browserName }) => {
  await page.goto(site + hash);
  const opener = page.locator(".caution [data-method]");
  await opener.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#close-method")).toBeFocused();
  await expect(page.locator(current)).toHaveText("Evidence");
  const y = await page.evaluate(() => scrollY);
  await page.keyboard.press("Tab");
  await expect(page.locator(current)).toBeFocused();
  for (const label of ["Limits", "Checks", "Sources", "Evidence"]) {
    await page.locator(".method-bar nav").getByRole("button", { name: label }).press("Enter");
    await expectSection(page, label);
    if (label === "Sources") {
      await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
      await expect(page.locator(".source-links a").first()).toBeFocused();
    }
  }
  const dialog = page.locator("#method");
  await dialog.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect(page.locator(current)).toHaveText("Sources");
  await dialog.evaluate(el => { el.scrollTop = 0; });
  await expect(page.locator(current)).toHaveText("Evidence");
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  await expect(page).toHaveURL(site + hash);
  expect(await page.evaluate(() => scrollY)).toBeCloseTo(y, 0);
  await expect(page.locator("#day")).toHaveValue("11");
  await expect(page.locator("#clock-latest")).toBeChecked();
});

test("sections at the end of a tall screen can share a scroll offset", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1600 });
  await page.goto(site + hash);
  await page.locator("#method-open").click();
  for (const label of ["Sources", "Checks", "Limits", "Evidence"]) {
    await page.locator(".method-bar nav").getByRole("button", { name: label }).click();
    await expectSection(page, label);
  }
});

test.describe("touch", () => {
  test.use({ viewport: { width: 320, height: 480 }, hasTouch: true });
  test("the section bar works across rotation and Verify opens on a usable action", async ({ page }) => {
    await page.goto(site + hash);
    await page.locator("#method-open").tap();
    for (const viewport of [{ width: 320, height: 480 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(viewport);
      for (const label of ["Checks", "Sources", "Evidence"]) {
        const button = page.locator(".method-bar nav").getByRole("button", { name: label });
        await expect(button).toBeInViewport({ ratio: .99 });
        await button.tap();
        await expectSection(page, label);
        if (label === "Checks") await expect(page.locator("#run-checks")).toBeInViewport({ ratio: .99 });
      }
    }
    await page.locator("#close-method").tap();
    await page.setViewportSize({ width: 568, height: 320 });
    await page.locator("#lab [data-method=verify]").tap();
    await expect(page.locator("#run-checks")).toBeFocused();
    await expect(page.locator("#run-checks")).toBeInViewport({ ratio: .99 });
    await expect(page.locator(current)).toHaveText("Checks");
    await page.locator("#extra-score").tap();
    await expect(page.locator("#method")).toBeHidden();
    await expect(page).toHaveURL(site + "#lab/HHHRHH/HRHRHH");
    await expect(page.locator("#lab")).toHaveAttribute("data-b", "HRHRHH");
  });
});
