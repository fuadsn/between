import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const { months } = JSON.parse(readFileSync(new URL('../data/cohort.json', import.meta.url), 'utf8'));
const format = value => value.toLocaleString('en-US');
const radios = '#data input[type="radio"][name="clock"]';

test.use({ offline: true });
test.beforeEach(async ({ page }) => {
  await page.goto(new URL('../dist/index.html', import.meta.url).href);
});

async function expectChart(page, row, current = row.laterChange) {
  await expect(page.locator('select#month')).toHaveValue(row.month);
  await expect(page.locator('#chart-current')).toHaveText(format(current));
  await expect(page.locator('#chart-total')).toHaveText(format(row.bothHelpful));
}

test('starts on September change and updates for both Decembers', async ({ page }) => {
  await expect(page.locator(radios)).toHaveCount(3);
  await expect(page.locator(`${radios}:checked`)).toHaveValue('change');
  await expectChart(page, months.find(row => row.month === '2024-09'));
  for (const row of months.filter(row => row.month.endsWith('-12'))) {
    await page.locator('#month').selectOption(row.month);
    await expectChart(page, row);
  }
});

for (const clock of ['change', 'latest', 'score']) {
  test(`${clock} matches every monthly cohort`, async ({ page }) => {
    await page.locator(`#data label[for="clock-${clock}"]`).click();
    for (const row of months) {
      await test.step(row.month, async () => {
        await page.locator('#month').selectOption(row.month);
        await expect(page.locator(`${radios}:checked`)).toHaveValue(clock);
        await expectChart(page, row, { change: row.laterChange, latest: 0, score: row.bothHelpful }[clock]);
      });
    }
  });
}

test('month buttons stop at each boundary and allow returning', async ({ page }) => {
  const prev = page.locator('button#prev-month');
  const next = page.locator('button#next-month');
  await prev.click();
  await expectChart(page, months[0]);
  await expect(prev).toBeDisabled();
  await next.click();
  await expectChart(page, months[1]);
  await expect(prev).toBeEnabled();
  await page.locator('#month').selectOption(months.at(-2).month);
  await next.click();
  await expectChart(page, months.at(-1));
  await expect(next).toBeDisabled();
  await prev.click();
  await expectChart(page, months.at(-2));
  await expect(next).toBeEnabled();
});

test('keyboard day selection preserves the monthly denominator', async ({ page }) => {
  const range = page.locator('input#day[type="range"]');
  await expect(range).toHaveAttribute('min', '1');
  for (const month of ['2024-09', '2024-12', '2025-02']) {
    const { days, bothHelpful } = months.find(row => row.month === month);
    await page.locator('#month').selectOption(month);
    await expect(range).toHaveAttribute('max', String(days.length));
    for (const [key, day] of [['End', days.at(-1)], ['Home', days[0]], ['ArrowRight', days[1]]]) {
      await range.press(key);
      await expect(range).toHaveValue(String(day.day));
      await expect(page.locator('#day-result')).toContainText(new RegExp(`\\b${day.bothHelpful}\\b`));
      await expect(page.locator('#chart-total')).toHaveText(format(bothHelpful));
    }
  }
});

test('all months disclosure contains the full table', async ({ page }) => {
  const details = page.locator('details#all-months');
  if (!(await details.evaluate(element => element.open))) await details.locator('summary').click();
  const table = details.locator('table#month-table');
  await expect(table).toBeVisible();
  await expect(table.locator('tbody tr')).toHaveCount(28);
  await expect(page.locator('select#month option')).toHaveCount(28);
});
