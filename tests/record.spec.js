import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

const site = new URL("../dist/index.html", import.meta.url).href;
const { months } = JSON.parse(readFileSync(new URL("../data/cohort.json", import.meta.url)));
const september = months.find(m => m.month === "2024-09");
const format = n => n.toLocaleString("en-US");
const desktop = { width: 1366, height: 900 };
const phone = { width: 390, height: 844 };
const dayHash = day => "#data/2024-09" + (day > 1 ? `/change/${day}` : "");

async function open(page, hash = "") {
  await page.goto(site + hash);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("#record")).toHaveAttribute("data-step", hash.split("/")[1] || "0");
}

const poles = page => page.locator(".stage .knot").evaluateAll(nodes =>
  nodes.map(node => {
    const { left, top } = node.getBoundingClientRect();
    return [Math.round(left), Math.round(top)];
  }));

async function dailyReading(caption) {
  await expect(caption).toContainText(/\b\d{1,2} Sep/);
  const text = await caption.innerText();
  const day = Number(text.match(/\b(\d{1,2}) Sep/)[1]);
  const { laterChange, bothHelpful } = september.days[day - 1];
  expect(text).toContain(`${laterChange} of ${bothHelpful}`);
  await expect(caption).toBeInViewport({ ratio: .99 });
  return day;
}

test("moving across the fan previews different creation days without changing the link", async ({ page }) => {
  await page.setViewportSize(desktop);
  await open(page);
  const caption = page.locator(".stage .caption");
  const initial = await caption.innerText();
  await page.mouse.move(1250, 370);
  const day = await dailyReading(caption);
  await page.mouse.move(950, 370);
  expect(await dailyReading(caption)).toBeLessThan(day);
  await page.mouse.move(20, 350);
  await expect(caption).toHaveText(initial);
  await expect(page).toHaveURL(site);
});

test("pin a thread, leave the fan and follow the matching UTC day in the chart", async ({ page }) => {
  await page.setViewportSize(desktop);
  await open(page);
  const caption = page.locator(".stage .caption");
  const link = page.locator("#thread-link");
  const initial = await caption.innerText();
  await page.mouse.click(1250, 370);
  const day = await dailyReading(caption);
  await page.mouse.move(20, 350, { steps: 4 });
  await expect(link).toHaveAttribute("href", dayHash(day));
  await expect(link).toHaveAccessibleName(new RegExp(`Open ${day} September in the chart`));
  await expect(page).toHaveURL(site);
  await page.keyboard.press("Escape");
  await expect(caption).toHaveText(initial);
  await expect(link).toHaveCount(0);
  await page.mouse.click(1250, 370);
  await link.click();
  await expect(page).toHaveURL(site + dayHash(day));
  await expect(page.locator("#calendar")).toBeFocused();
  await expect(page.locator("#day")).toHaveValue(String(day));
  await expect(page.locator("#clock-change")).toBeChecked();
  await expect(page.locator("#day-result")).toContainText(`September ${day} · ${september.days[day - 1].laterChange} of`);
  await page.goBack();
  await expect(page).toHaveURL(site);
  await expect(page.locator("#finding")).toBeInViewport();
});

test("Enter at either end of the keyboard preview opens the chart and clears the pin", async ({ page }) => {
  await page.setViewportSize(phone);
  for (const [key, day] of [["End", 30], ["Home", 1]]) {
    await open(page, "#record/0");
    await page.locator("#thread-day").focus();
    await page.keyboard.press(key);
    const link = page.locator("#thread-link");
    await expect(link).toHaveAttribute("href", dayHash(day));
    await expect(link).toHaveAttribute("tabindex", "-1");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(site + dayHash(day));
    await expect(page.locator("#calendar")).toBeFocused();
    await expect(page.locator("#day")).toHaveValue(String(day));
    await expect(link).toHaveCount(0);
    await page.goBack();
    await expect(page.locator("#finding")).toBeFocused();
  }
});

test("the clock example separates first decision, last switch and subsequent score", async ({ page }) => {
  await page.setViewportSize(phone);
  await open(page, "#record/2");
  await page.locator(".see-example").click();
  await expect(page.locator("#file h2")).toBeFocused();
  const example = page.locator(".clock-example");
  await expect(example).toBeInViewport({ ratio: .99 });
  await expect(example.locator("li")).toHaveText([
    "09:00 Helpful", "10:00 Needs More Ratings", "11:00 Helpful", "12:00 Helpful",
  ]);
  await expect(example.locator("dt")).toHaveText(["Latest decision", "Last change", "Last score"]);
  await expect(example.locator("dd")).toHaveText(["09:00", "11:00", "12:00"]);
  await page.goBack();
  await expect(page.locator("#clock h2")).toBeFocused();
});

test("the keyboard can read each of the 30 days, then leave the preview", async ({ page, browserName }) => {
  await page.setViewportSize(phone);
  await open(page);
  const caption = page.locator(".stage .caption");
  const day = page.locator("#record").getByRole("slider", { name: /September/ });
  await page.locator(".beat:first-child .onward").focus();
  await page.keyboard.press("Tab");
  await expect(day).toBeFocused();
  await page.keyboard.press("Home");
  for (const row of september.days) {
    if (row.day > 1) await page.keyboard.press("ArrowRight");
    expect(await dailyReading(caption)).toBe(row.day);
    await expect(day).toHaveAttribute("aria-valuetext", new RegExp(`${row.day} September.*${row.laterChange} of ${row.bothHelpful}`));
  }
  await page.keyboard.press("Tab");
  await expect(page.locator(".timeline :checked")).toBeFocused();
  await expect(caption).toHaveText("All 6,345 on the line.");
  await expect(page.locator("#thread-link")).toHaveCount(0);
  // Safari's default keyboard settings include links with Option-Tab.
  await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
  await expect(page.locator("#file .onward")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator(".tell :checked")).toBeFocused();
  await expect(page).toHaveURL(site);
});

const times = ["09:00", "10:00", "11:00", "12:00"];
async function expectExample(page, i) {
  const example = page.locator(".clock-example");
  await expect(example.locator(":checked")).toHaveValue(times[i]);
  await expect(example.locator("dd")).toHaveText([times[0], times[Math.min(i, 2)], times[i]]);
  await expect(example.locator("li[data-future]")).toHaveCount(3 - i);
  await expect(example.locator("path[data-future]")).toHaveCount(3 - i);
  await expect(page.locator("#score-event")).toContainText([
    "All three", "Left Helpful", "Back to Helpful", "Still Helpful",
  ][i]);
  await expect(page.locator(".tell :checked")).toHaveValue("change");
  await expect(page).toHaveURL(site + "#record/1");
}

test("replay a single return, then follow the counts to the minimum departures", async ({ page, browserName }) => {
  await page.setViewportSize(phone);
  await open(page, "#record/1");
  const timeline = page.getByRole("radiogroup", { name: "One invented history" });
  await page.keyboard.press("Tab");
  for (const i of [3, 2, 1, 0]) {
    if (i !== 3) await page.keyboard.press("ArrowLeft");
    await expectExample(page, i);
    await expect(timeline.getByRole("radio", { checked: true })).toBeFocused();
    await expect(page.locator("#score-event")).toBeInViewport({ ratio: .99 });
  }
  await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
  await page.keyboard.press("Enter");
  await expect(page.locator("#clock h2")).toBeFocused();
  await page.locator(".see-out").press("Enter");
  await expect(page.locator("#out h2")).toBeFocused();
  await expect(page.locator("#out .addition dd")).toHaveText(["2,022", "+ 1,332", "= 3,354"]);
  await expect(page.locator("#out .words")).toBeInViewport({ ratio: .99 });
  await page.goBack();
  await expect(page.locator("#clock h2")).toBeFocused();
  await page.goBack();
  await expect(page.locator("#file h2")).toBeFocused();
  await expectExample(page, 0);
});

test.describe("score times by touch", () => {
  test.use({ viewport: { width: 320, height: 480 }, hasTouch: true });
  test("each time is a full touch target and the readings fit on a short phone", async ({ page }) => {
    await open(page, "#record/1");
    for (const i of [0, 1, 2, 3]) {
      const target = page.locator(".timeline input").nth(i);
      const { width, height } = await target.boundingBox();
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
      await target.tap();
      await expectExample(page, i);
      await expect(page.locator(".clock-example")).toBeInViewport({ ratio: .99 });
    }
  });
});

for (const [width, height] of [[320, 480], [320, 667], [375, 667], [480, 320], [568, 320], [667, 375], [844, 390]]) {
  test(`the lead and clocks clear both ends of the drawing at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const [[, top], [, bottom]] = await poles(page);
    const caption = await page.locator(".stage .caption").boundingBox();
    const brand = await page.locator(".mast .brand").boundingBox();
    const start = await page.locator(".pole").first().boundingBox();
    const end = await page.locator(".pole + .pole").boundingBox();
    expect(start.y).toBeGreaterThanOrEqual(brand.y + brand.height);
    expect(caption.x).toBeGreaterThan(end.x + end.width);
    expect(caption.y + caption.height).toBeLessThanOrEqual(height);
    const fits = async selector => {
      const box = await page.locator(selector).boundingBox();
      expect(box.y, selector).toBeGreaterThan(top + 4);
      expect(box.y + box.height, selector).toBeLessThan(bottom - 4);
    };
    await fits(".beat:first-child .words");
    await page.locator(".beat:first-child .onward").press("Enter");
    await expect(page.locator("#record")).toHaveAttribute("data-step", "2");
    if (width > height) {
      const rows = await page.locator(".tell label").evaluateAll(labels =>
        labels.map(label => Math.round(label.getBoundingClientRect().top)));
      expect(new Set(rows).size).toBe(1);
    }
    for (const value of ["latest", "score", "change"]) {
      await page.locator(`.tell [value="${value}"]`).check();
      await fits("#clock .words");
    }
    await page.locator(".see-example").press("Enter");
    await expect(page.locator("#file h2")).toBeFocused();
    await fits("#file .words");
    await expect(page.locator(".clock-example time:visible")).toHaveText(["09:00", "10:00", "11:00", "12:00"]);
    await expect(page.locator(".clock-example dd:visible")).toHaveText(["09:00", "11:00", "12:00"]);
    await page.goto(site + "#out");
    await expect(page.locator("#out h2")).toBeFocused();
    await fits("#out .words");
  });
}

for (const reducedMotion of ["no-preference", "reduce"]) {
  test.describe(`story, motion: ${reducedMotion}`, () => {
    test.use({ reducedMotion });

    test("the three record links keep both endpoints fixed and bring the right text into view", async ({ page }) => {
      await page.setViewportSize(desktop);
      await open(page);
      const endpoints = await poles(page);
      expect(endpoints).toHaveLength(2);
      expect(endpoints[0][0]).toBe(endpoints[1][0]);
      expect(endpoints[0][1]).toBeLessThan(endpoints[1][1]);
      for (const step of [1, 2, 0]) {
        await open(page, `#record/${step}`);
        const beat = page.locator(".beat").nth(step);
        await expect(beat.locator("h1, h2")).toBeInViewport({ ratio: .99 });
        expect(await poles(page)).toEqual(endpoints);
      }
      await expect(page.locator(".mast")).toBeInViewport();
    });

    test.describe("touch", () => {
      test.use({ viewport: phone, hasTouch: true });

      test("the story link and clock choices work with a tap", async ({ page }) => {
        await open(page);
        await page.locator(".beat:first-child .onward").tap();
        await expect(page.locator("#record")).toHaveAttribute("data-step", "2");
        const note = page.locator("#tell-note");
        const explanations = new Set();
        for (const [value, count] of [["latest", 0], ["score", september.bothHelpful], ["change", september.laterChange]]) {
          const clock = page.locator(`.tell input[value="${value}"]`);
          await clock.tap();
          await expect(clock).toBeChecked();
          await expect(clock).toBeInViewport({ ratio: .99 });
          await expect(clock.locator("..").locator("b")).toHaveText(format(count));
          await expect(note).not.toBeEmpty();
          explanations.add(await note.textContent());
        }
        expect(explanations.size).toBe(3);
        await expect(page.locator("#out")).toContainText(format(september.firstHelpful - september.bothHelpful));
        await expect(page.locator("#out")).toContainText(format(september.firstHelpful - september.bothHelpful + september.laterChange));
        await expect(page.locator("#out")).toContainText("40.1%");
      });
    });
  });
}

// Check what was actually painted. The three clocks show a colored fan, a
// straight line (the CSS underlay) or all 6,345 notes fanned out in white.
async function drawingMode(page) {
  return page.locator(".stage canvas:visible").evaluate(canvas => {
    const context = canvas.getContext("2d");
    if (!context || !canvas.width || !canvas.height) return null;
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let blue = 0, gold = 0, white = 0;
    for (let i = 0; i < data.length; i += 16) {
      if (data[i + 3] < 4) continue;
      if (data[i + 2] - data[i] > 25) blue++;
      if (data[i] - data[i + 2] > 25) gold++;
      if (Math.min(data[i], data[i + 1], data[i + 2]) > 80) white++;
    }
    if (blue > 50 && gold > 50) return "change";
    if (white > 50) return "score";
    // The line is drawn entirely in CSS. Even a faint arc is a stale frame.
    return data.some(Boolean) ? "transition" : "latest";
  });
}

test.describe("high density drawing", () => {
  test.use({ viewport: phone, deviceScaleFactor: 3 });
  test("the 2D drawing follows all three clocks and stays sharp after a resize", async ({ page }) => {
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        if (type !== "2d") throw Error(`Unexpected graphics dependency: ${type}`);
        return get.call(this, type, ...args);
      };
    });
    await open(page);
    await expect.poll(() => drawingMode(page)).toBe("change");
    const pixels = () => page.locator(".stage canvas").evaluate(c => c.width / c.clientWidth);
    await expect.poll(pixels).toBeGreaterThanOrEqual(1.9);
    await page.setViewportSize(desktop);
    await open(page, "#record/2");
    for (const clock of ["latest", "score", "change"]) {
      await page.locator(`.tell input[value="${clock}"]`).check();
      await expect.poll(() => drawingMode(page)).toBe(clock);
    }
    await expect.poll(pixels).toBeGreaterThan(1.5);
    expect(errors).toEqual([]);
  });
});

test("rapid clock changes during animation settle on the last choice", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize(desktop);
  await open(page, "#record/2");
  await expect.poll(() => drawingMode(page)).toBe("change");
  for (const value of ["score", "change", "score", "latest"]) {
    await page.locator(`.tell input[value="${value}"]`).check();
  }
  await expect.poll(() => drawingMode(page)).toBe("latest");
  await page.locator(".tell input[value=change]").check();
  await expect.poll(() => drawingMode(page)).toBe("change");
});

test("the latest decision clears the fan at normal and low frame rates", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize(phone);
  await page.clock.install({ time: 1000 });
  await page.clock.pauseAt(60_000);
  await page.goto(site + "#record/2");
  await page.evaluate(() => document.fonts.ready);
  const choose = value => page.locator(`.tell input[value="${value}"]`).evaluate(input => input.click());
  await choose("score");
  await page.clock.runFor(2000);
  expect(await drawingMode(page)).toBe("score");
  await choose("latest");
  await page.clock.runFor(2000);
  expect(await drawingMode(page)).toBe("latest");

  await choose("change");
  await page.clock.runFor(2000);
  expect(await drawingMode(page)).toBe("change");
  await choose("latest");
  // fastForward delivers only one animation frame per jump (four per second).
  await page.clock.fastForward(250);
  expect(await drawingMode(page)).toBe("change");
  for (let i = 1; i < 12; i++) await page.clock.fastForward(250);
  expect(await drawingMode(page)).toBe("latest");
});

test("a missing story canvas hides its instructions and leaves the other drawings usable", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (...args) {
      return this.closest(".stage") ? null : get.apply(this, args);
    };
  });
  await page.setViewportSize(phone);
  await open(page);
  await expect(page.locator(".stage .caption")).toBeHidden();
  await expect(page.locator("#record").getByRole("slider")).toHaveCount(0);
  await expect(page.locator("#finding")).toBeInViewport({ ratio: .99 });
  await page.locator(".beat:first-child .onward").click();
  await page.locator(".tell input[value=score]").check();
  await expect(page.locator(".tell :checked")).toHaveValue("score");
  await page.locator(".mast a[href='#data']").click();
  await expect(page.locator("#skyline")).toBeVisible();
  await expect(page.locator("#marks")).toBeVisible();
  await expect(page.locator("#save-print")).toBeVisible();
  expect(errors).toEqual([]);
});

test("a restored 2D context redraws the threads without needing another scroll", async ({ page }) => {
  await page.setViewportSize(desktop);
  await open(page);
  const drawing = page.locator(".stage canvas");
  const caption = page.locator(".stage .caption");
  await expect(caption).toBeVisible();
  await expect.poll(() => drawingMode(page)).toBe("change");
  await drawing.evaluate(canvas => {
    canvas.dispatchEvent(new Event("contextlost"));
    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
  });
  await expect(caption).toBeHidden();
  await drawing.evaluate(canvas => canvas.dispatchEvent(new Event("contextrestored")));
  await expect(caption).toBeVisible();
  await expect.poll(() => drawingMode(page)).toBe("change");
});

test.describe("phone scrolling", () => {
  test.use({ viewport: phone, hasTouch: true });

  test("a tap leaves the daily count readable after the finger lifts", async ({ page }) => {
    await open(page);
    const caption = page.locator(".stage .caption");
    const initial = await caption.innerText();
    await page.touchscreen.tap(334, 236);
    await dailyReading(caption);
    await page.touchscreen.tap(60, 350);
    await expect(caption).toHaveText(initial);
    await expect(page).toHaveURL(site);
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });

  test("a second tap on the pinned date opens its day without a hover", async ({ page }) => {
    await open(page);
    await page.touchscreen.tap(334, 236);
    const day = await dailyReading(page.locator(".stage .caption"));
    const link = page.locator("#thread-link");
    await expect(link).toBeInViewport({ ratio: .99 });
    expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await link.tap();
    await expect(page).toHaveURL(site + dayHash(day));
    await expect(page.locator("#calendar")).toBeFocused();
    await expect(page.locator("#day")).toHaveValue(String(day));
  });

  test("cancelling a touch clears the preview without advancing the story", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Native touch cancellation requires CDP");
    await open(page);
    const caption = page.locator(".stage .caption");
    const initial = await caption.innerText();
    const client = await page.context().newCDPSession(page);
    await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 334, y: 236 }] });
    await dailyReading(caption);
    await client.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
    await expect(caption).toHaveText(initial);
    await expect(page.locator("#record")).toHaveAttribute("data-step", "0");
  });

  test("a swipe over the threads scrolls the story without changing a clock", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Native touch drag requires CDP");
    await open(page);
    const client = await page.context().newCDPSession(page);
    const touch = (type, ...touchPoints) => client.send("Input.dispatchTouchEvent", { type, touchPoints });
    const x = 352;
    await touch("touchStart", { x, y: 612 });
    for (const y of [542, 486, 378, 322]) await touch("touchMove", { x, y });
    await touch("touchEnd");
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
    await expect(page.locator(".tell input:checked")).toHaveValue("change");
    await expect(page).toHaveURL(site);
  });
});
