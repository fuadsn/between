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
  const marker = section === "#calendar" ? "#month-label" : section === "#lab" ? "#lab-heading" : section;
  await expect(page.locator(marker)).toBeInViewport();
}

test("the record's comparison link moves focus to the lab; one Back undoes any number of edits", async ({ page }) => {
  await page.goto(`${site}#record/2`);
  await expect(page.locator("#record")).toHaveAttribute("data-step", "2");
  await activate(page, '#record a[href="#lab/HHHRH/HRHRH"]');
  await expectArrival(page, "#lab", "#lab/HHHRH/HRHRH");
  await page.keyboard.press("Tab");
  await expect(page.locator("#lab :focus")).toBeInViewport();

  await activate(page, "#lengthen");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${site}#lab/HHHRHHH/HRHRHHH`);
  await expect(page.locator("#lengthen")).toBeFocused();

  await page.goBack();
  await expectArrival(page, "#clock h2", "#record/2");
  await expect(page.locator("#record")).toHaveAttribute("data-step", "2");
});

test("Tab from the shared explanation reaches the selected clock without leaving the explanation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(site + "#record/2");
  await expect(page.locator("#record")).toHaveAttribute("data-step", "2");
  await page.keyboard.press("Tab");
  await expect(page.locator(".tell :checked")).toBeFocused();
  await expect(page.locator(".tell :checked")).toBeInViewport({ ratio: .99 });
  await expect(page.locator("#clock h2")).toBeInViewport();
  await expect(page).toHaveURL(site + "#record/2");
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
      section: "#calendar", hash: "#data/2024-10", control: "#next-month", edited: "#data/2024-11",
      restored: () => expect(page.locator("#month")).toHaveValue("2024-11"),
    },
    {
      section: "#compare", hash: "#compare/2024-08/2026-11", control: "#swap-months", edited: "#compare/2026-11/2024-08",
      restored: async () => {
        await expect(page.locator("#left-month")).toHaveValue("2026-11");
        await expect(page.locator("#right-month")).toHaveValue("2024-08");
      },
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

test("the story's clock selector stays in view with a keyboard on a short phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 667 });
  for (const reducedMotion of ["reduce", "no-preference"]) {
    await test.step(`motion: ${reducedMotion}`, async () => {
      await page.emulateMedia({ reducedMotion });
      await page.goto(site);
      await activate(page, ".beat:first-child .onward");
      await expect(page.locator("#record")).toHaveAttribute("data-step", "2");
      const selected = page.locator(".tell :checked");
      await selected.focus();
      for (const [key, value] of [["ArrowUp", "latest"], ["ArrowDown", "change"], ["ArrowDown", "score"]]) {
        await page.keyboard.press(key);
        await expect(selected).toBeFocused();
        await expect(selected).toHaveValue(value);
        await expect(selected).toBeInViewport({ ratio: .99 });
      }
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

test("Shift+Tab to Choose ZIP keeps the file control below the sticky method header", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto(site);
  await activate(page, "#method-open");
  await activate(page, "#recount summary");
  const chooser = page.locator("#recount input");
  await page.locator("#checks + .prose a").first().focus();
  await chooser.evaluate(input => {
    input.closest("dialog").scrollTop += input.getBoundingClientRect().top + 12;
  });
  await page.keyboard.press("Shift+Tab");
  await expect(chooser).toBeFocused();
  await expect.poll(() => chooser.evaluate(input => {
    const header = input.closest("dialog").querySelector("header").getBoundingClientRect();
    const button = input.closest("label").getBoundingClientRect();
    return button.top >= header.bottom && button.bottom <= innerHeight;
  })).toBe(true);
});

test("Tab brings a partially visible history choice fully into view", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(site + "#lab/HHHRH/HRHRH");
  await expect(page.locator("#lab")).toBeFocused();
  const choices = page.locator("#trace-b input:checked");
  await choices.first().focus();
  await choices.nth(1).evaluate(input => {
    const { top, height } = input.getBoundingClientRect();
    scrollBy({ top: top + height / 2 - innerHeight, behavior: "instant" });
  });
  await page.keyboard.press("Tab");
  await expect(choices.nth(1)).toBeFocused();
  await expect(choices.nth(1)).toBeInViewport({ ratio: .99 });
  await expect(choices.nth(1).locator("..").locator("b")).toBeInViewport({ ratio: .99 });
});
