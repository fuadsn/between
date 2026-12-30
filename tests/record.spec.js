import { test, expect } from "@playwright/test";

const site = new URL("../dist/index.html", import.meta.url).href;
const lab = "#lab/HHHRH/HRHRH";
const desktop = { width: 1366, height: 900 };
const phone = { width: 390, height: 844 };

test.beforeEach(async ({ page }) => {
  await page.goto(site);
  await page.evaluate(async () => { await document.fonts.ready; });
  await expect(page.locator("#record")).toHaveAttribute("data-step", "0");
});

async function checkStep(page, step) {
  const record = page.locator("#record");
  await expect(record).toHaveAttribute("data-step", String(step));
  await expect(record.locator(".colophon a")).toHaveAttribute("href", step === 2 ? lab : "#data");
  // Rotation gives even a collapsed crease a nonempty bounding box.
  await expect.poll(() => record.locator(".crease").evaluateAll(folds =>
    folds.map(fold => fold.offsetHeight / fold.querySelector(".reveal").offsetHeight)
  )).toEqual([Number(step >= 1), Number(step === 2)]);
}

// Tapping a moving button can scroll it into view. Compare document coordinates.
function position(locator) {
  return locator.evaluate(el => {
    const { x, y } = el.getBoundingClientRect();
    return { x: x + scrollX, y: y + scrollY };
  });
}

async function checkAnchor(page, start) {
  const current = await position(page.locator("#record .start .ink"));
  expect(Math.hypot(current.x - start.x, current.y - start.y)).toBeLessThan(1);
}

for (const reducedMotion of ["no-preference", "reduce"]) {
  test.describe(`desktop, motion: ${reducedMotion}`, () => {
    test.use({ viewport: desktop, reducedMotion });

    test("drag keeps the first stamp fixed and commits the lower stamp on release", async ({ page }) => {
      const pull = page.locator("#pull");
      const anchor = await position(page.locator("#record .start .ink"));
      const origin = await position(pull);
      const box = await pull.boundingBox();
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (const dy of [45, 95]) {
        await page.mouse.move(x, y + dy);
        const expected = reducedMotion === "reduce" ? 0 : dy;
        await expect.poll(async () => Math.abs((await position(pull)).y - origin.y - expected)).toBeLessThan(2);
        await checkAnchor(page, anchor);
        await expect(page.locator("#record")).toHaveAttribute("data-step", "0");
      }
      await page.mouse.up();
      await checkStep(page, 1);
      await expect.poll(async () => (await position(pull)).y - origin.y).toBeGreaterThan(95);
      await checkAnchor(page, anchor);
    });
  });

  test.describe(`phone, motion: ${reducedMotion}`, () => {
    test.use({ viewport: phone, hasTouch: true, reducedMotion });

    test("tap reveals the finding before examples, then refolds", async ({ page }) => {
      const pull = page.locator("#pull");
      const answer = page.locator("#record-answer");
      const anchor = await position(page.locator("#record .start .ink"));
      await checkStep(page, 0);
      await pull.tap();
      await checkStep(page, 1);
      await expect(page.locator("#record .discovery")).toContainText("1,332");
      await expect(answer).toHaveText(/1,332.*6,345/);
      await expect(answer).not.toContainText(/H\s*H\s*H\s*R\s*H/);
      await checkAnchor(page, anchor);
      await pull.tap();
      await checkStep(page, 2);
      await expect(answer).toHaveText(/H\s*H\s*H\s*R\s*H.*H\s*R\s*H\s*R\s*H/);
      await checkAnchor(page, anchor);
      await pull.tap();
      await checkStep(page, 0);
      await expect(answer).not.toContainText("1,332");
      await checkAnchor(page, anchor);
    });
  });
}

test.describe("keyboard", () => {
  test.use({ viewport: desktop });

  test("keyboard can unfold the record and follow its comparison link", async ({ page }) => {
    await page.locator("#pull").focus();
    await page.keyboard.press("ArrowDown");
    await checkStep(page, 1);
    await page.keyboard.press("Enter");
    await checkStep(page, 2);
    await expect(page.locator("#pull")).toBeFocused();
    await page.locator("#record .colophon a").press("Enter");
    await expect(page).toHaveURL(site + lab);
  });
});

test("a reveal that already fits causes no scroll, even after the animation settles", async ({ page }) => {
  await page.setViewportSize(phone);
  await page.locator("#pull").press("ArrowDown");
  await checkStep(page, 1);
  const { bottom, y } = await page.locator("#pull").evaluate(async el => {
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    return { bottom: el.getBoundingClientRect().bottom + scrollY, y: scrollY };
  });
  expect(bottom).toBeLessThan(phone.height);
  expect(y).toBe(0);
});

test("two rapid activations leave the grip visible on a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const pull = page.locator("#pull");
  await pull.evaluate(button => {
    button.focus({ preventScroll: true });
    button.click();
    button.click();
  });
  await checkStep(page, 2);
  await expect(pull).toBeInViewport({ ratio: .999 });
  await expect(pull).toBeFocused();
});

test.describe("touch gestures", () => {
  test.use({ viewport: phone, hasTouch: true, reducedMotion: "no-preference" });

  test("cancel restores the paper; only drags outside the handle scroll", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Native touch drag requires CDP");
    const client = await page.context().newCDPSession(page);
    const touch = (type, ...touchPoints) => client.send("Input.dispatchTouchEvent", { type, touchPoints });
    const pull = page.locator("#pull");
    const box = await pull.boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 3;
    const origin = await position(pull);
    const anchor = await position(page.locator("#record .start .ink"));
    const scroll = () => page.evaluate(() => scrollY);
    for (const end of ["touchCancel", "touchEnd"]) {
      await touch("touchStart", { x, y });
      await touch("touchMove", { x, y: y + 80 });
      await expect.poll(async () => Math.abs((await position(pull)).y - origin.y - 80)).toBeLessThan(2);
      await checkAnchor(page, anchor);
      await touch(end);
      await checkStep(page, end === "touchCancel" ? 0 : 1);
      expect(await scroll()).toBe(0);
    }
    await touch("touchStart", { x, y: anchor.y });
    for (const dy of [40, 80, 120]) await touch("touchMove", { x, y: anchor.y - dy });
    await touch("touchEnd");
    await expect.poll(scroll).toBeGreaterThan(0);
    await checkStep(page, 1);
    await checkAnchor(page, anchor);
  });
});
