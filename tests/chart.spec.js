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
  await expect(page.locator('#funnel b')).toHaveText([row.total, row.firstHelpful, row.bothHelpful].map(format));
  await expect(page.locator('#month-table [aria-current]')).toHaveAttribute('href', `#data/${row.month}`);
  const labels = await page.locator('.clocks label').evaluateAll(labels => labels.map(l => l.dataset.count));
  expect(labels).toEqual(['0', format(row.laterChange), format(row.bothHelpful)]);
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

test('the day buttons keep a full-width target and stop at the month boundaries', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const prev = page.getByRole('button', { name: 'Previous day', exact: true });
  const next = page.getByRole('button', { name: 'Next day', exact: true });
  const day = page.locator('#day');
  await expect(prev).toBeDisabled();
  for (const button of [prev, next]) {
    const { width, height } = await button.boundingBox();
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
  }
  await next.press('Enter');
  await expect(page).toHaveURL(/#data\/2024-09\/change\/2$/);
  await expect(day).toHaveValue('2');
  await prev.press('Enter');
  await expect(prev).toBeDisabled();
  await expect(day).toBeFocused();
  await expect(page).toHaveURL(/#data\/2024-09$/);
  await expect(page.locator('#day-result b')).toHaveText('13.9%');
  await page.locator('#month').selectOption('2025-02');
  await day.press('End');
  await expect(next).toBeDisabled();
  await prev.click();
  await expect(next).toBeEnabled();
  await next.press('Enter');
  await expect(next).toBeDisabled();
  await expect(day).toBeFocused();
  await expect(page).toHaveURL(/#data\/2025-02\/change\/28$/);
  await expect(page.locator('#day-result')).toContainText('February 28');
});

test('the daily percentage follows all three clocks and the selected day', async ({ page }) => {
  await page.locator('#month').selectOption('2024-12');
  const { days } = months.find(m => m.month === '2024-12');
  const day = page.locator('#day');
  const share = page.locator('#day-result b');
  for (const clock of ['latest', 'score', 'change']) {
    await page.locator(`label[for="clock-${clock}"]`).click();
    for (const [key, row] of [['End', days.at(-1)], ['Home', days[0]]]) {
      await day.press(key);
      const value = { change: row.laterChange, latest: 0, score: row.bothHelpful }[clock];
      const percentage = `${(100 * value / row.bothHelpful).toFixed(1)}%`;
      await expect(share).toHaveText(percentage);
      await expect(day).toHaveAccessibleDescription(new RegExp(`${value} of ${row.bothHelpful}.*${percentage}`));
      expect(await day.getAttribute('aria-valuetext')).toContain(`${value} of ${row.bothHelpful}`);
      expect(await day.getAttribute('aria-valuetext')).toContain(percentage);
    }
  }
});

test('Tab keeps the clock labels and day reading in view on short screens', async ({ page }) => {
  for (const [width, height] of [[320, 480], [667, 375]]) {
    await page.setViewportSize({ width, height });
    await page.goto(new URL(`../dist/index.html#data/2024-12`, import.meta.url).href);
    await expect(page.locator('#calendar')).toBeFocused();
    await page.locator('#next-month').focus();
    await page.keyboard.press('Tab');
    await expect(page.locator('#clock-change')).toBeFocused();
    await expect(page.locator('.clocks')).toBeInViewport({ ratio: .99 });
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('#clock-score')).toBeFocused();
    await expect(page.locator('[for=clock-score]')).toBeInViewport({ ratio: .99 });
    await page.keyboard.press('Tab');
    await expect(page.locator('#day')).toBeFocused();
    await expect(page.locator('#day')).toBeInViewport({ ratio: .99 });
    await expect(page.locator('#day-result')).toBeInViewport({ ratio: .99 });
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#day-result')).toContainText('December 2');
    await page.keyboard.press('Shift+Tab');
    await expect(page.locator('#clock-score')).toBeFocused();
    await expect(page.locator('.clocks')).toBeInViewport({ ratio: .99 });
    await page.goto('about:blank');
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

test('the chart readings, table and lab still work if the browser refuses canvas allocation', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await page.reload();
  await page.locator('.mast a[href="#data"]').click();
  await expect(page.locator('#skyline')).toBeHidden();
  await page.locator('#month').selectOption('2024-12');
  await expectChart(page, months.find(m => m.month === '2024-12'));
  await expect(page.locator('#day')).toHaveCSS('opacity', '1');
  await page.locator('#day').press('End');
  await expect(page.locator('#day-result')).toContainText('December 31');
  await page.locator('#all-months summary').click();
  await expect(page.locator('#month-table tbody tr')).toHaveCount(28);
  await page.locator('#try-control').click();
  await expect(page.locator('#match-title')).toHaveText('One field differs.');
  await expect(page.locator('#save-print')).toBeHidden();
  await expect(page.locator('#save-months')).toBeHidden();
  await expect(page.locator('#save-day')).toBeHidden();
  await page.locator('#swap-months').click();
  await expect(page.locator('#left-month')).toHaveValue('2024-12');
  await expect(page.locator('.measure-return .pair-value strong')).toHaveText(['44.8%', '21.0%']);
  expect(errors).toEqual([]);
});

test('if only the overview fails to draw, the daily plot and month menu still work', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (...args) {
      return this.closest('#skyline') ? null : get.apply(this, args);
    };
  });
  await page.reload();
  await page.locator('.mast a[href="#data"]').click();
  await expect(page.locator('#skyline')).toBeHidden();
  await expect(page.locator('#arch-note span')).toBeHidden();
  await page.locator('#month').selectOption('2024-12');
  await expect(page.locator('#marks')).toBeVisible();
  await expectChart(page, months.find(m => m.month === '2024-12'));
  await expect(page.locator('#save-print')).toBeVisible();
  expect(errors).toEqual([]);
});

test('losing and restoring a plot keeps the selected month, clock and day', async ({ page }) => {
  const canvas = page.locator('#marks');
  const day = page.locator('#day');
  const december = months.find(row => row.month === '2024-12');
  await expect.poll(() => hasInk(canvas)).toBe(true);
  await canvas.evaluate(loseContext);
  await expect(canvas).toBeHidden();
  await expect(day).toHaveCSS('opacity', '1');
  await expect(page.locator('#skyline')).toBeVisible();
  await page.locator('#month').selectOption(december.month);
  await page.locator('label[for=clock-score]').click();
  await day.press('End');
  await expect(page).toHaveURL(/#data\/2024-12\/score\/31$/);
  await canvas.dispatchEvent('contextrestored');
  await expect(canvas).toBeVisible();
  await expect.poll(() => hasInk(canvas)).toBe(true);
  await expectChart(page, december, december.bothHelpful);
  await expect(page.locator('#day-result')).toContainText('December 31');
  await expect(page.locator('.axis .selected')).toHaveText('31');
  await expect(day).toBeFocused();
});

test('a restored overview redraws its arches and reflects edits made while hidden', async ({ page }) => {
  const canvas = page.locator('#skyline canvas');
  await canvas.scrollIntoViewIfNeeded();
  await expect.poll(() => hasInk(canvas)).toBe(true);
  await canvas.evaluate(loseContext);
  await expect(page.locator('#skyline')).toBeHidden();
  await expect(page.locator('#arch-note span')).toBeHidden();
  await page.locator('#month').selectOption('2024-12');
  await expect(page.locator('#marks')).toBeVisible();
  await canvas.dispatchEvent('contextrestored');
  await expect(canvas).toBeVisible();
  await expect.poll(() => hasInk(canvas)).toBe(true);
  await expect(page.locator('#skyline .peek')).toHaveText('Dec 2024 44.8%');
  await page.locator('#arch').press('ArrowRight');
  await expect(page.locator('#month')).toHaveValue('2025-01');
});

// A restored context has an empty bitmap, even if the display size didn't change.
function loseContext(canvas) {
  canvas.dispatchEvent(new Event('contextlost'));
  canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
}

function hasInk(chart) {
  return chart.evaluate(canvas => canvas.width > 0 && canvas.height > 0 &&
    canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.some(Boolean));
}

test('the month overview previews on hover, selects on release and follows the chart', async ({ page }) => {
  const chart = page.locator('#skyline canvas');
  const preview = page.locator('#skyline .peek');
  const picker = page.locator('#arch');
  const december = months.findIndex(m => m.month === '2024-12');
  await chart.scrollIntoViewIfNeeded();
  await expect(page.locator('#skyline')).toHaveAttribute('data-ready');
  await expect(page.locator('.arch-peak span')).toHaveText('Dec 2024 · 44.8%');
  await expect(page.locator('#arch-mode')).toHaveText('Selected');
  await expect(page.locator('#arch-count')).toHaveText('1,332 of 6,345');
  const { x, y, width, height } = await chart.boundingBox();
  const point = [x + width * (december + .5) / months.length, y + height * .75];
  await page.mouse.move(...point);
  await expect(preview).toHaveText('Dec 2024 44.8%');
  await expect(page.locator('#arch-mode')).toHaveText('Preview');
  await expect(page.locator('#arch-count')).toHaveText('4,129 of 9,213');
  await expect(page.locator('#arch-days')).toHaveAttribute('href', '#data/2024-09');
  await expect(picker).toHaveValue('1');
  await expectChart(page, months[1]);
  await page.mouse.move(0, 0);
  await expect(preview).toHaveText('Sep 2024 21.0%');
  await page.mouse.click(...point);
  await expect(page.locator('#arch-mode')).toHaveText('Selected');
  await expect(page.locator('#arch-days')).toHaveAttribute('href', '#data/2024-12');
  await expectChart(page, months[december]);
  await expect(page).toHaveURL(/#data\/2024-12$/);
  await expect(picker).toHaveAttribute('aria-valuetext', /Dec 2024, 44\.8%/);
  await page.locator('#next-month').click();
  await expect(picker).toHaveValue(String(december + 1));
});

test('the peak and month cursor follow the drawn scale while the preview changes', async ({ page }) => {
  const chart = page.locator('#skyline canvas');
  const rates = months.map(m => m.laterChange / m.bothHelpful);
  const highest = Math.max(...rates);
  for (const width of [320, 390, 768, 1000, 1280, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    await chart.scrollIntoViewIfNeeded();
    await expect(page.locator('#skyline')).toHaveAttribute('data-ready');
    // Measure all 28 hit targets in one layout. After resizing a background
    // WebKit window on macOS, automation can send a negative clientX.
    // The preceding test exercises native movement and release separately.
    const { bounds, top, readings } = await chart.evaluate((canvas, count) => {
      const peak = document.querySelector('.arch-peak');
      const cursor = document.querySelector('.arch-point');
      const bounds = canvas.getBoundingClientRect();
      const top = peak.getBoundingClientRect().toJSON();
      const clientY = bounds.y + bounds.height * .9;
      const readings = Array.from({ length: count }, (_, i) => {
        const clientX = bounds.x + bounds.width * (i + .5) / count;
        const target = document.elementFromPoint(clientX, clientY);
        if (target !== canvas) throw Error(`Month ${i + 1} covered by ${target?.nodeName}`);
        target.dispatchEvent(new PointerEvent('pointermove', {
          clientX, clientY, isPrimary: true, pointerType: 'mouse', bubbles: true,
        }));
        return {
          text: document.querySelector('#arch-count').textContent,
          marker: cursor.getBoundingClientRect().toJSON(),
          peak: peak.getBoundingClientRect().toJSON(),
        };
      });
      return { bounds: bounds.toJSON(), top, readings };
    }, months.length);
    const center = i => bounds.x + bounds.width * (i + .5) / months.length;
    expect(Math.abs(top.x - center(rates.indexOf(highest)))).toBeLessThan(1);
    const y = top.y + top.height / 2;
    for (const [i, { text, marker, peak }] of readings.entries()) {
      expect(text).toBe(`${format(months[i].laterChange)} of ${format(months[i].bothHelpful)}`);
      expect(Math.abs(marker.x - center(i))).toBeLessThan(1);
      expect(marker.height / (bounds.y + bounds.height - 1 - y)).toBeCloseTo(rates[i] / highest, 2);
      expect(peak).toEqual(top);
    }
  }
});

test('View by day follows the chosen month and day and opens the return clock', async ({ page }) => {
  const jump = page.getByRole('link', { name: 'View by day: September 2024 returns' });
  await page.locator('#day').press('End');
  await page.locator('[for=clock-score]').click();
  await expect(page.locator('#clock-score')).toHaveAccessibleName('Last score: 6,345 of 6,345');
  await expect(jump).toHaveAttribute('href', '#data/2024-09/change/30');
  await jump.press('Enter');
  await expect(page.locator('#calendar')).toBeFocused();
  await expect(page.locator('#clock-change')).toBeChecked();
  await expect(page.locator('#day')).toHaveValue('30');
  await page.setViewportSize({ width: 320, height: 480 });
  await page.locator('#arch').press('End');
  await expect(page.locator('#arch-count')).toBeInViewport({ ratio: .99 });
  await expect(page.locator('#arch')).toHaveAttribute('aria-valuetext', /Nov 2026.*\d of [\d,]+/);
  await page.keyboard.press('Enter');
  await expect(page.locator('#calendar')).toBeFocused();
  await expect(page.locator('#calendar')).toBeInViewport({ ratio: .99 });
  await expect(page).toHaveURL(/#data\/2026-11\/change\/30$/);
});

test('the overview works by keyboard from the first to the last month', async ({ page }) => {
  const picker = page.locator('#arch');
  await page.locator('label[for=clock-score]').click();
  for (const [key, i] of [['End', 27], ['Home', 0], ['ArrowRight', 1]]) {
    await picker.press(key);
    await expectChart(page, months[i]);
    await expect(picker).toBeFocused();
    await expect(page.locator('#clock-change')).toBeChecked();
    await expect(picker).toHaveValue(String(i));
    await expect(page).toHaveURL(new RegExp(`#data/${months[i].month}$`));
  }
});

test('a month in the text jumps to its controls with the later-change clock selected', async ({ page }) => {
  const month = page.locator('#month');
  await page.locator('label[for=clock-score]').click();
  for (const key of ['2024-12', '2024-09']) {
    await page.locator(`[data-month="${key}"]`).press('Enter');
    await expect(month).toBeFocused();
    await expect(month).toBeInViewport({ ratio: .99 });
    await expectChart(page, months.find(m => m.month === key));
    await expect(page.locator('#clock-change')).toBeChecked();
    await expect(page).toHaveURL(new RegExp(`#data/${key}$`));
  }
});

test('each monthly arch is drawn to the corresponding share of matching endpoints', async ({ page }) => {
  const chart = page.locator('#skyline canvas');
  await chart.scrollIntoViewIfNeeded();
  // Inspect the ink itself, independently of the text in the hover preview.
  const heights = () => chart.evaluate((canvas, count) => {
    const { width, height } = canvas;
    const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;
    const visible = Array(count).fill(0);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = Math.floor(x * count / width);
        if (!visible[i] && pixels[(y * width + x) * 4 + 3] > 16) visible[i] = height - y;
      }
    }
    const peak = Math.max(...visible);
    return visible.map(h => h / peak);
  }, months.length);
  const rates = months.map(m => m.laterChange / m.bothHelpful);
  const expected = rates.map(rate => rate / Math.max(...rates));
  await expect.poll(async () => {
    const actual = await heights();
    return Math.max(...expected.map((rate, i) => Math.abs(rate - actual[i])));
  }).toBeLessThan(.01);
});

test.describe('month overview on a phone', () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true });

  async function decemberPoint(page) {
    const chart = page.locator('#skyline canvas');
    await chart.scrollIntoViewIfNeeded();
    const { x, y, width, height } = await chart.boundingBox();
    const index = months.findIndex(m => m.month === '2024-12');
    return { x: x + width * (index + .5) / months.length, y: y + height * .75 };
  }

  test('a tap selects a month and keeps its preview in sync', async ({ page }) => {
    const { x, y } = await decemberPoint(page);
    await page.touchscreen.tap(x, y);
    await expect(page.locator('#skyline .peek')).toHaveText('Dec 2024 44.8%');
    await expectChart(page, months.find(m => m.month === '2024-12'));
    await expect(page).toHaveURL(/#data\/2024-12$/);
  });

  test('a cancelled touch and a vertical scroll leave the chosen month alone', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Native touch drag requires CDP');
    const client = await page.context().newCDPSession(page);
    const touch = (type, ...touchPoints) => client.send('Input.dispatchTouchEvent', { type, touchPoints });
    const { x, y } = await decemberPoint(page);
    const preview = page.locator('#skyline .peek');
    const before = await page.evaluate(() => scrollY);
    const original = page.url();
    for (const end of ['touchCancel', 'touchEnd']) {
      await touch('touchStart', { x, y });
      await expect(preview).toHaveText('Dec 2024 44.8%');
      if (end === 'touchEnd') {
        for (const dy of [40, 80, 120]) await touch('touchMove', { x, y: y - dy });
      }
      await touch(end);
      await expect(preview).toHaveText('Sep 2024 21.0%');
      await expectChart(page, months[1]);
      await expect(page).toHaveURL(original);
    }
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before);
  });
});
