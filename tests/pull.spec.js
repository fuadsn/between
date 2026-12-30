import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { transformSync } from "esbuild";

const { code } = transformSync(readFileSync(new URL("../src/pull.js", import.meta.url), "utf8"), {
  format: "iife", globalName: "ticket",
});

test.beforeEach(async ({ page }) => {
  await page.setContent(`
    <button type="button" style="width:300px;height:100px;touch-action:none">Pull</button>
  `);
  await page.addScriptTag({ content: code });
  await page.evaluate(() => {
    const button = document.querySelector("button");
    window.commits = [];
    window.travel = 400;
    function render(p) {
      window.position = p;
      button.style.transform = `translateY(${p * 200}px)`;
    }
    window.controller = window.ticket.bindPull(button, {
      travel: () => window.travel,
      preview: render,
      commit(step) {
        window.commits.push(step);
        render(step);
      },
    });
  });
});

const commits = page => page.evaluate(() => window.commits);

test("native activation cycles; directional and absolute keys stop at endpoints", async ({ page }) => {
  const button = page.getByRole("button");
  await button.click();
  await button.focus();
  for (const key of ["Enter", "Space", "ArrowUp", "ArrowDown", "ArrowRight", "ArrowDown",
    "ArrowLeft", "ArrowUp", "End", "Home", "End", "Escape"]) {
    await page.keyboard.press(key);
  }
  expect(await commits(page)).toEqual([1, 2, 0, 1, 2, 1, 0, 2, 0, 2, 0]);
});

test("moving panel captures outside, measures once and does not double activate", async ({ page }) => {
  const { mouse } = page;
  await mouse.move(50, 50);
  await mouse.down();
  await page.evaluate(() => { window.travel = 200; });
  await mouse.move(500, 150);
  expect(await page.evaluate(() => window.position)).toBeCloseTo(0.5);
  await mouse.move(50, 90);
  await mouse.up();
  expect(await commits(page)).toEqual([1]);
  await page.getByRole("button").press("Enter");
  await mouse.move(50, 450);
  await mouse.down();
  await mouse.move(50, 290);
  await mouse.up();
  expect(await commits(page)).toEqual([1, 2, 0]);
  await mouse.click(50, 50);
  expect(await commits(page)).toEqual([1, 2, 0, 1]);
});

test("small drags and lost capture snap back; set and destroy are idempotent", async ({ page }) => {
  const { mouse } = page;
  await mouse.click(50, 50, { button: "right" });
  await mouse.down();
  await mouse.move(50, 65);
  await mouse.up();
  await page.evaluate(() => {
    document.querySelector("button").onpointermove = event => {
      event.target.releasePointerCapture(event.pointerId);
    };
  });
  await mouse.down();
  await mouse.move(50, 265);
  await mouse.move(50, 266);
  expect(await page.evaluate(() => window.position)).toBe(0);
  await mouse.up();
  await page.evaluate(() => {
    window.controller.set(2);
    window.controller.set(2);
    window.controller.destroy();
    window.controller.destroy();
  });
  await page.getByRole("button").click();
  expect(await commits(page)).toEqual([0, 0, 2]);
});

test.describe("touch", () => {
  test.use({ hasTouch: true });
  test("tap cycles through all states", async ({ page }) => {
    for (let i = 0; i < 3; i++) await page.getByRole("button").tap();
    expect(await commits(page)).toEqual([1, 2, 0]);
  });

  test("secondary contact cannot take over; cancellation restores the start", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Multi-contact input requires CDP");
    const client = await page.context().newCDPSession(page);
    const touch = (type, ...touchPoints) => client.send("Input.dispatchTouchEvent", { type, touchPoints });
    const first = { id: 1, x: 50, y: 50 };
    const second = { id: 2, x: 150, y: 50 };
    await touch("touchStart", first);
    await touch("touchStart", first, second);
    await touch("touchMove", { ...first, y: 350 }, second);
    await touch("touchMove", { ...first, y: 350 }, { ...second, y: 150 });
    expect(await page.evaluate(() => window.position)).toBeCloseTo(1.5);
    await touch("touchCancel");
    expect(await commits(page)).toEqual([0]);
    await touch("touchStart", first);
    await touch("touchMove", { ...first, y: 500 });
    await touch("touchEnd");
    expect(await commits(page)).toEqual([0, 2]);
  });
});
