import { expect, test } from "@playwright/test";

const site = new URL("../dist/index.html", import.meta.url).href;

// Page-level presses go wherever focus really is; locator.press would refocus
// the control first and hide a reader stranded in the wrong section.
async function activate(page, selector) {
  await page.locator(selector).focus();
  await page.keyboard.press("Enter");
}

async function expectArrival(page, section, hash) {
  await expect(page).toHaveURL(site + hash);
  await expect(page.locator(section)).toBeFocused();
  await expect(page.locator(section).getByRole("heading").first()).toBeInViewport();
}

test("the record's comparison link moves focus to the lab; one Back undoes any number of edits", async ({ page }) => {
  await page.goto(site);
  await page.locator("#pull").focus();
  await page.keyboard.press("End");
  await expect(page).toHaveURL(`${site}#record/2`);

  await activate(page, "#record .colophon a");
  await expectArrival(page, "#lab", "#lab/HHHRH/HRHRH");
  await page.keyboard.press("Tab");
  await expect(page.locator("#lab :focus")).toBeInViewport();

  await activate(page, "#lengthen");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${site}#lab/HHHRHHH/HRHRHHH`);
  await expect(page.locator("#lengthen")).toBeFocused();

  await page.goBack();
  await expectArrival(page, "#record", "#record/2");
  await expect(page.locator("#record")).toHaveAttribute("data-step", "2");
});

test("deep links focus their section and a reload keeps the edited state", async ({ page }) => {
  const lab = page.locator("#lab");
  const cases = [
    {
      section: "#lab", hash: "#lab/NNNNN/HRHRH", control: "#shorten", edited: "#lab/NNNN/HRHR",
      restored: async () => {
        await expect(lab).toHaveAttribute("data-a", "NNNN");
        await expect(lab).toHaveAttribute("data-b", "HRHR");
      },
    },
    {
      section: "#data", hash: "#data/2024-10", control: "#next-month", edited: "#data/2024-11",
      restored: () => expect(page.locator("#month")).toHaveValue("2024-11"),
    },
  ];
  for (const { section, hash, control, edited, restored } of cases) {
    await test.step(hash, async () => {
      await page.goto("about:blank"); // Otherwise the second case is only a hash change.
      await page.goto(site + hash);
      await expectArrival(page, section, hash);
      await page.keyboard.press("Tab");
      await expect(page.locator(`${section} :focus`)).toBeInViewport();

      await activate(page, control);
      await expect(page).toHaveURL(site + edited);
      await expect(page.locator(control)).toBeFocused();
      await page.reload();
      await expectArrival(page, section, edited);
      await restored();
    });
  }
});

test("unfolding by keyboard on a short phone keeps the whole lower stamp in view", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 667 });
  await page.goto(site);
  await page.evaluate(async () => { await document.fonts.ready; });
  const pull = page.locator("#pull");
  // Judge visibility only once the paper is fully open: it starts out in view.
  const paper = () => pull.evaluate(el => {
    const { top, bottom } = el.getBoundingClientRect();
    const open = [...document.querySelectorAll("#record .crease")]
      .reduce((sum, fold) => sum + fold.offsetHeight / fold.querySelector(".reveal").offsetHeight, 0);
    return { open, visible: top >= 0 && bottom <= innerHeight };
  });

  for (const reducedMotion of ["reduce", "no-preference"]) {
    await test.step(`motion: ${reducedMotion}`, async () => {
      await page.emulateMedia({ reducedMotion });
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      await pull.evaluate(el => el.focus({ preventScroll: true }));
      for (const open of [1, 2]) {
        await page.keyboard.press("Enter");
        await expect.poll(paper).toEqual({ open, visible: true });
        await expect(pull).toBeFocused();
      }
      await page.keyboard.press("Escape");
      await expect.poll(async () => (await paper()).open).toBe(0);
    });
  }
});

test("Verify lands on the checks; Escape returns to its button with the comparison intact", async ({ page }) => {
  const hash = "#lab/HHHRH/HNHRH";
  await page.goto(site + hash);
  await expectArrival(page, "#lab", hash);

  await activate(page, "#lab [data-method='verify']");
  await expect(page.locator("#method:modal")).toBeVisible();
  await expect(page.locator("#run-checks")).toBeFocused();
  await expect(page.locator("#run-checks")).toBeInViewport();
  await expect(page.locator("#checks-heading")).toBeInViewport();

  await page.keyboard.press("Escape");
  await expect(page.locator("#method")).toBeHidden();
  const opener = page.locator("#lab [data-method='verify']");
  await expect(opener).toBeFocused();
  await expect(opener).toBeInViewport();
  await expect(page).toHaveURL(site + hash);
  await expect(page.locator("#lab")).toHaveAttribute("data-b", "HNHRH");
});
