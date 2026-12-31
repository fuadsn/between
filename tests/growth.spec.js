import { expect, test } from "@playwright/test";

const index = new URL("../dist/index.html", import.meta.url);
const small = { width: 320, height: 568 };

// Literal strings: a Number would round the two largest counts.
const largest = "2,305,843,009,213,693,952";
const middle = "465,428,353,255,261,088";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize(small);
  await page.goto(index.href + "#lab");
});

async function openFamily(page) {
  const summary = page.locator("#growth summary");
  await summary.focus();
  await summary.press("Enter");
  await expect(page.locator("#runs")).toBeVisible();
}

async function press(slider, key, times = 1) {
  await slider.focus();
  for (let i = 0; i < times; i++) await slider.press(key);
}

async function expectFamily(page, n, total) {
  const runs = page.locator("#runs");
  await expect(runs).toHaveValue(`${n}`);
  await expect(runs).toHaveAttribute("aria-valuetext", new RegExp(`^${n}\\b.*\\s${total}\\s`));
  await expect(page.locator("#run-count")).toHaveText(`${n}`);
  await expect(page.locator("#family-size")).toHaveText(total);
}

async function expectChoice(page, n, returns, count) {
  const slider = page.locator("#return-count");
  const detail = new RegExp(`^${count}\\s.*\\s${returns}\\s`);
  await expect(slider).toHaveValue(`${returns}`);
  await expect(slider).toHaveAttribute("aria-valuetext", detail);
  await expect(page.locator("#family-detail")).toHaveText(detail);
  await expect(page.locator("#inspected")).toHaveText(`${returns}`);

  // Any member of the family will do: H first, R then H last, H or R between.
  const witness = await page.locator("#witness").textContent();
  expect(witness).toMatch(/^H[HR]*RH$/);
  expect(witness).toHaveLength(n);
  expect(witness.match(/RH/g)).toHaveLength(returns);
}

// Measure each character, so one stranded digit counts as a second line.
function measure(locator, text) {
  return locator.evaluate(async (el, text) => {
    el.getBoundingClientRect();
    await document.fonts.ready;
    const chars = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      for (let i = 0; i < node.length; i++) chars.push({ node, i });
    }
    const start = chars.map(({ node, i }) => node.data[i]).join("").indexOf(text);
    if (start < 0) throw new Error(`${text} is not in #${el.id}`);
    const boxes = chars.slice(start, start + text.length).map(({ node, i }) => {
      const range = document.createRange();
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      return range.getBoundingClientRect();
    });
    const lines = [];
    let bottom = -Infinity;
    for (const [i, box] of boxes.entries()) {
      if (box.top + box.height / 2 > bottom) {
        lines.push("");
        bottom = box.bottom;
      }
      lines[lines.length - 1] += text[i];
    }
    const plot = el.closest(".growth-plot").getBoundingClientRect();
    const inside = boxes.every(box => box.left >= plot.left - 1 && box.right <= plot.right + 1);
    return { lines, inside };
  }, text);
}

test("keyboard steps reach exact counts and examples from 3 to 64 runs", async ({ page }) => {
  await openFamily(page);
  const runs = page.locator("#runs");
  const slider = page.locator("#return-count");

  await press(runs, "Home");
  await expectFamily(page, 3, "1");
  await expectChoice(page, 3, 1, "1");
  await expect(slider).toBeDisabled();

  await press(runs, "ArrowRight");
  await expectFamily(page, 4, "2");
  await expectChoice(page, 4, 1, "2");
  await expect(slider).toBeDisabled();

  await press(runs, "ArrowRight");
  await expectFamily(page, 5, "4");
  await expect(slider).toBeEnabled();
  await expectChoice(page, 5, 1, "3");
  await press(slider, "End");
  await expectChoice(page, 5, 2, "1");

  await press(runs, "ArrowRight", 4);
  await expectFamily(page, 9, "64");
  await press(slider, "End");
  await expectChoice(page, 9, 4, "1");
  await press(slider, "Home");
  await expectChoice(page, 9, 1, "7");

  await press(runs, "End");
  await expectFamily(page, 64, largest);
  await expectChoice(page, 64, 1, "62");
  await press(slider, "ArrowRight", 15);
  await expectChoice(page, 64, 16, middle);
  await press(slider, "End");
  await expectChoice(page, 64, 31, "62");

  // Shrinking the family must also bring a selection of 31 back in range.
  await press(runs, "Home");
  await expectFamily(page, 3, "1");
  await expectChoice(page, 3, 1, "1");
  await expect(slider).toBeDisabled();
});

for (const width of [320, 360, 390]) {
  test(`the largest counts keep every digit on one line at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ ...small, width });
    await openFamily(page);
    await press(page.locator("#runs"), "End");
    await press(page.locator("#return-count"), "ArrowRight", 15);

    for (const [id, text] of [["family-size", largest], ["family-detail", middle]]) {
      expect.soft(await measure(page.locator(`#${id}`), text), id).toEqual({ lines: [text], inside: true });
    }
  });
}

test("keyboard focus crosses to the other length button at 1 and 9 steps", async ({ page }) => {
  const fewer = page.locator("#shorten");
  const more = page.locator("#lengthen");
  const count = page.locator("#step-count");

  // Page-level presses go wherever focus really is; locator.press would refocus the button.
  await fewer.focus();
  for (let n = 4; n >= 1; n--) {
    await expect(fewer).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(count).toHaveText(new RegExp(`^${n}\\b`));
  }
  await expect(more).toBeFocused();

  for (let n = 2; n <= 9; n++) {
    await expect(more).toBeFocused();
    await page.keyboard.press("Space");
    await expect(count).toHaveText(new RegExp(`^${n}\\b`));
  }
  await expect(fewer).toBeFocused();

  // Editing a step at the limit must not pull focus out of the trace.
  const last = page.getByRole("radiogroup", { name: "History B, step 9" });
  await last.locator("input:checked").focus();
  // WebKit stops at a group's ends. Move down through R instead of relying on wraparound.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(last.locator("input:checked")).toHaveValue("N");
  await expect(last.locator("input:checked")).toBeFocused();
});
