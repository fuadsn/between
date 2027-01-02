import { expect, test } from "@playwright/test";
import { previewDay } from "./preview.js";

const app = new URL("../dist/index.html", import.meta.url).href;
const site = "https://fuadsn.github.io/between/";
const papers = { A4: { width: 210, height: 297 }, Letter: { width: 215.9, height: 279.4 } };
const margin = 15;
const px = mm => mm * 96 / 25.4;
const pages = pdf => pdf.toString("latin1").match(/\/Type\s*\/Page\b/g).length;
const controls = "nav, select, input, .ring, .onward, .stage, .lab-actions, #view-fields, .length-control button, .chapter-foot, .replay-rail, #edit-histories, .replay-legend, .field-key, #advance-replay";

async function open(page, hash) {
  await page.goto(app + hash);
  await page.evaluate(() => document.fonts.ready);
}

const layout = page => page.evaluate(() =>
  [...document.querySelectorAll("header, nav, main *, dialog, footer")].map(el => {
    const { width, height } = el.getBoundingClientRect();
    return `${el.id || el.className || el.tagName} ${Math.round(width)}x${Math.round(height)}`;
  }));

for (const step of [0, 1, 2]) {
  test(`step ${step} prints the whole finding and all three readings`, async ({ page, browserName }) => {
    await open(page, step ? `#record/${step}` : "");
    await expect(page.locator("#record")).toHaveAttribute("data-step", String(step));
    await expect(page.locator(".stage")).toBeVisible();
    const position = await page.evaluate(() => scrollY);
    await page.emulateMedia({ media: "print" });
    // CSS switches immediately. Wait for the print media event too, or a
    // quick switch back can coalesce both events before the first paint.
    await expect(page.locator("#print-data")).toHaveAttribute("href", "https://fuadsn.github.io/between/#data/2024-09");
    await expect(page.locator(".stage")).toBeHidden();
    await expect(page.locator("#record h1:visible")).toContainText("1,332");
    await expect(page.locator(".clock-example dd:visible")).toHaveText(["09:00", "11:00", "12:00"]);
    await expect(page.locator(".tell label b:visible")).toHaveText(["0", "1,332", "6,345"]);
    await expect(page.locator("#out")).toContainText("40.1%");
    await expect(page.locator("#record")).toHaveCSS("display", "block");
    await page.emulateMedia({ media: null });
    await expect(page.locator(".stage")).toBeVisible();
    await expect(page.locator("#record")).toHaveAttribute("data-step", String(step));
    await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(position, 0);
    if (browserName === "chromium" && step === 2) {
      // Native printing also dispatches beforeprint and afterprint. Starting
      // this far down, the paper layout is too short to hold the scroll.
      expect(pages(await page.pdf())).toBe(3);
      await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(position, 0);
      await expect(page.locator("#clock h2")).toBeInViewport({ ratio: .99 });
    }
  });
}

test("prints the chosen clock and comparison without controls or dialog, then restores the screen", async ({ page, browserName }) => {
  await open(page, "#lab/HHHRH/HNHRH");
  await expect(page.locator("#lab")).toHaveAttribute("data-b", "HNHRH");
  await expect(page.locator("#print-lab")).toBeHidden();
  await expect(page.locator("#print-data")).toBeHidden();
  await page.locator("label[for=clock-score]").click();
  await page.locator("#method-open").click();
  const dialog = page.locator("dialog#method:modal");
  await expect(dialog).toBeVisible();
  // Clicking the masthead scrolls from the chart to the opening. Its
  // caption updates on the next frame, before we measure the screen.
  const record = page.locator("#record");
  await expect(record).toHaveAttribute("data-step", "0");
  const position = await page.evaluate(() => scrollY);
  const before = await layout(page);
  const restored = async () => {
    await expect(record).toHaveAttribute("data-step", "0");
    await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(position, 0);
    await expect.poll(() => layout(page)).toEqual(before);
  };
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".clocks label").filter({ visible: true })).toHaveText(["Last score"]);
  await expect(page.locator("#chart-rate:visible")).toHaveText("100.0%");
  await expect(page.locator("#fields > div").filter({ visible: true })).toHaveCount(7);
  await expect(page.locator("#fields .different:visible")).toHaveText(/Latest decision at.*Step 1.*Step 3/);
  await expect(page.locator(".steps b").filter({ visible: true })).toHaveText([..."HHHRHHNHRH"]);
  await expect(page.locator("#print-lab:visible")).toHaveAttribute("href", "https://fuadsn.github.io/between/#lab/HHHRH/HNHRH");
  await expect(page.locator("#print-data:visible")).toHaveAttribute("href", "https://fuadsn.github.io/between/#data/2024-09/score/1");
  await expect(page.locator("#lab-heading")).toHaveText("How many returns?", { useInnerText: true });
  await expect(page.locator(controls).filter({ visible: true })).toHaveCount(0);
  await expect(page.locator("dialog")).toBeHidden();
  await page.emulateMedia({ media: null });
  await restored();
  if (browserName === "chromium") {
    // An open modal locks scrolling. It must not clip the print to one page.
    expect(pages(await page.pdf())).toBeGreaterThanOrEqual(3);
    await restored();
  }
  await expect(dialog).toBeVisible();
  await expect(page.locator("#clock-score")).toBeChecked();
});

test("printing a day preview always uses the selected day for the chart, count and link", async ({ page }) => {
  const hash = "#data/2024-09/latest/30";
  await open(page, hash);
  await expect(page.locator("#calendar")).toBeFocused();
  await previewDay(page, 8);
  await expect(page.locator("#day-result")).toContainText("September 8 ");
  // Keep a pointer move and a scroll callback in flight when print starts.
  // Chromium can observe the new media type a frame before dispatching change.
  await page.locator("#day").evaluate(input => {
    const rect = input.getBoundingClientRect();
    const print = matchMedia("print");
    function move() {
      input.dispatchEvent(new PointerEvent("pointermove", {
        pointerType: "mouse", clientX: rect.left + rect.width / 4, clientY: rect.top + rect.height / 2,
      }));
      if (print.matches) return;
      window.dispatchEvent(new Event("scroll"));
      requestAnimationFrame(move);
    }
    move();
  });
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("#print-data:visible")).toHaveAttribute("href", site + hash);
  await expect(page.locator(".axis .selected:visible")).toHaveText("30");
  await expect(page.locator("#day-result")).toHaveText("September 30 · 0 of 234 had a later decision 0.0%");
  await page.emulateMedia({ media: null });
  await expect(page.locator("#day")).toHaveValue("30");
  await expect(page).toHaveURL(app + hash);
});

test("a phone prints three exact selections and returns to the same step and position", async ({ page, browserName }) => {
  const hashes = ["#data/2025-09/latest/30", "#compare/2025-06/2025-08", "#lab/HHHRH/HRHRH/3"];
  await page.setViewportSize({ width: 390, height: 844 });
  for (const hash of hashes) await open(page, hash);
  const heading = page.locator("#saved-heading");
  await expect(heading).toBeFocused();
  const position = await page.evaluate(() => scrollY);
  const restored = async () => {
    await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(position, 0);
    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport({ ratio: .99 });
    await expect(page.locator("#replay-steps :checked")).toHaveValue("3");
    await expect(page).toHaveURL(app + hashes[2]);
  };
  await page.emulateMedia({ media: "print" });
  for (const hash of hashes) {
    const link = page.locator(`#print-${hash.slice(1).split("/")[0]}:visible`);
    await expect(link).toHaveAttribute("href", site + hash);
    await expect(link).toHaveText(site.slice(8) + hash);
  }
  await expect(page.locator(".pair-picks .full-name:visible")).toHaveText(["June 2025", "August 2025"]);
  await expect(page.locator(".measure-return .pair-value span:last-child:visible")).toHaveText(["531 of 4,973", "535 of 5,012"]);
  await expect(page.locator(".measure-return .measure-copy b:visible")).toContainText("Less than 0.1");
  await expect(page.locator(".pair-note")).toHaveText("Differences use unrounded shares.", { useInnerText: true });
  await expect(page.locator("#lab-heading")).toHaveText("What changed so far?", { useInnerText: true });
  await expect(page.locator("#after-step:visible")).toHaveText("After step 3 of 5");
  await expect(page.locator(".trace [data-future] b:visible")).toHaveText([..."RHRH"]);
  await expect(page.locator("#fields .different:visible")).toHaveText(/Last change at.*Step 1.*Step 3/);
  await expect(page.locator(controls).filter({ visible: true })).toHaveCount(0);
  await page.emulateMedia({ media: null });
  await restored();
  if (browserName === "chromium") {
    for (const format of Object.keys(papers)) {
      const pdf = await page.pdf({ format });
      expect(pages(pdf)).toBe(3);
      // Check the PDF's actual clickable destinations in addition to the DOM.
      for (const hash of hashes) expect(pdf.toString("latin1")).toContain(`/URI (${site}${hash})`);
      await restored();
    }
  }
});

test("the departure print keeps its minimum, both groups and a link back to the same pair", async ({ page, browserName }) => {
  const hash = "#compare/2024-12/2024-09/departures";
  await page.setViewportSize({ width: 705, height: 942 });
  await open(page, hash);
  await expect(page.locator("#compare")).toBeFocused();
  await page.locator("#pair-math").evaluate(el => { el.open = true; });
  const y = await page.evaluate(() => scrollY);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("#pair-math")).toBeHidden();
  await expect(page.locator("#print-compare:visible")).toHaveAttribute("href", site + hash);
  await expect(page.locator(".pair-picks .full-name:visible")).toHaveText(["December 2024", "September 2024"]);
  await expect(page.locator(".departures .measure-copy p:visible")).toHaveText(/Minimum share.*first rated Helpful/);
  await expect(page.locator(".departures strong:visible")).toHaveText(["58.4%", "40.1%"]);
  await expect(page.locator(".outcomes td:visible")).toHaveText([
    "3,009", "2,022", "4,129", "1,332", "7,138", "3,354", "5,084", "5,013",
  ]);
  await expect(page.locator("#compare :is(svg, input, select, button):visible")).toHaveCount(0);
  for (const i of [0, 1]) {
    const label = await page.locator(".pair-picks .month-label").nth(i).boundingBox();
    const value = await page.locator(".departure-value").nth(i).boundingBox();
    expect(label.x + label.width).toBeCloseTo(value.x + value.width, 0);
  }
  await page.emulateMedia({ media: null });
  await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(y, 0);
  if (browserName === "chromium") {
    for (const format of Object.keys(papers)) {
      const pdf = await page.pdf({ format });
      expect(pages(pdf)).toBe(3);
      expect(pdf.toString("latin1")).toContain(`/URI (${site}${hash})`);
    }
  }
  await expect(page.locator("#view-departures")).toBeChecked();
  await expect(page.locator("#calculations")).toBeVisible();
  await expect(page.locator(".departure-value svg:visible")).toHaveCount(2);
  await expect(page).toHaveURL(app + hash);
});

test("the departure comparison has room for another line of text on Letter paper", async ({ page }) => {
  const { width, height } = papers.Letter;
  await page.setViewportSize({ width: Math.round(px(width)), height: Math.round(px(height)) });
  await open(page, "#data/2024-09/latest/30");
  await open(page, "#compare/2024-09/2025-09/departures");
  await expect(page.locator("#view-departures")).toBeChecked();
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("#print-compare")).toHaveAttribute("href", /departures$/);
  // Chromium on Linux wrapped a line that fit on macOS. Allow another
  // 2 mm per side and reserve space for at least one extra line.
  const available = px(width - 2 * (margin + 2));
  await page.evaluate(w => { document.body.style.width = `${w}px`; }, available);
  const data = page.locator("#data");
  expect((await data.boundingBox()).height).toBeLessThan(px(height - 2 * margin) - 24);
  expect(await data.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(available + 1);
  await expect(data.locator("#data-heading")).toHaveText("December 2024: 44.8% returned.");
  await expect(data.locator("#print-data")).toHaveAttribute("href", /latest\/30$/);
});

test("the open experiment prints the chosen field, counts, example and exact link", async ({ page, browserName }) => {
  const hash = "#extra/three/HHHHHHRHH";
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, hash);
  await expect(page.locator("#extra-heading")).toBeFocused();
  await expect(page.locator("#dots-H")).toBeVisible();
  const y = await page.evaluate(() => scrollY);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("#print-extra:visible")).toHaveAttribute("href", site + hash);
  await expect(page.locator("#extra-options label:visible")).toHaveText("All three together");
  await expect(page.locator("#unknown-count:visible, .squares b:visible")).toHaveText(["11,688", "4,585", "3,338", "3,765"]);
  await expect(page.locator(".sample code:visible")).toHaveText(["HHHHHHRHH", "HHHHRHRHH"]);
  await expect(page.locator("#extra-why:visible")).toContainText("Changes: 3 in A, 5 in B.");
  await expect(page.locator("#extra :is(input, button, canvas, .dot-key, #dot-help, .witness-actions):visible")).toHaveCount(0);
  await page.emulateMedia({ media: null });
  await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(y, 0);
  if (browserName === "chromium") {
    for (const format of Object.keys(papers)) {
      const pdf = await page.pdf({ format });
      expect(pages(pdf)).toBe(4);
      expect(pdf.toString("latin1")).toContain(`/URI (${site}${hash})`);
      await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(y, 0);
    }
  }
  await expect(page.locator("#dots-H")).toBeVisible();
  await expect(page.locator("#extra-heading")).toBeFocused();
  await expect(page.locator("#dot-index")).toHaveValue("2");
  await open(page, "#extra/three/HNRNRNRNH");
  await expect(page.locator("#matches-heading")).toHaveText("43 histories match A");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("#match-groups span:visible")).toHaveText(["1 history", "10 histories", "24 histories", "8 histories"]);
  await expect(page.locator(".breakdown p, .breakdown svg, .dot-controls").filter({ visible: true })).toHaveCount(0);
  await expect(page.locator("#print-extra")).toHaveAttribute("href", site + "#extra/three/HNRNRNRNH");
  await page.emulateMedia({ media: null });
});

test("a scroll from the shorter page cannot replace the reading position while leaving print", async ({ page }) => {
  // Chromium sometimes reports screen media to a queued scroll callback a
  // frame before the print listener runs. Force this order on every engine.
  await page.addInitScript(() => {
    const add = MediaQueryList.prototype.addEventListener;
    MediaQueryList.prototype.addEventListener = function (type, listener, options) {
      if (type !== "change" || this.media !== "print") return add.call(this, type, listener, options);
      return add.call(this, type, event => {
        if (event.matches) return listener.call(this, event);
        window.dispatchEvent(new Event("scroll"));
        requestAnimationFrame(() => listener.call(this, event));
      }, options);
    };
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "#extra/three/HHHHHHRHH");
  await expect(page.locator("#extra-heading")).toBeFocused();
  const settle = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  for (const delta of [0, 180]) {
    await page.evaluate(dy => scrollBy(0, dy), delta);
    await settle();
    const y = await page.evaluate(() => scrollY);
    await page.emulateMedia({ media: "print" });
    // Paint the preview. Switching media twice in the same frame can
    // coalesce the two events before either listener ever runs.
    await settle();
    await expect(page.locator("#print-extra:visible")).toHaveAttribute("href", /HHHHHHRHH$/);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(y);
    await page.emulateMedia({ media: null });
    await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(y, 0);
  }
});

test("print preview returns to the focused control without moving the reader", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const settle = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  for (const [hash, selector] of [
    ["#data/2024-12/score/23", "#day"],
    ["#compare/2024-09/2024-12/departures", "#right-month"],
    ["#lab/HHHRH/HRHRH/3", "#replay-steps :checked"],
    ["#extra/three", "#dot-index"],
  ]) {
    await open(page, hash);
    const control = page.locator(selector);
    await control.focus();
    await settle();
    // Read on a little while leaving the control focused.
    await page.evaluate(() => scrollBy(0, 160));
    await settle();
    const position = await page.evaluate(() => scrollY);
    await page.emulateMedia({ media: "print" });
    await expect(control).toBeHidden();
    await settle();
    await page.emulateMedia({ media: null });
    await settle();
    await expect(control).toBeFocused();
    await expect(page).toHaveURL(app + hash);
    expect(await page.evaluate(() => scrollY)).toBeCloseTo(position, 0);
  }
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(app + "#extra/three/HNRNHHRHH");
});

test("a pinned opening day still opens its chart after print preview", async ({ page, browserName }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await open(page, "");
  await page.mouse.click(1250, 370);
  const link = page.locator("#thread-link");
  await expect(link).toBeVisible();
  const hash = await link.getAttribute("href");
  await link.focus();
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("#print-data")).toHaveAttribute("href", site + "#data/2024-09");
  await expect(page.locator(".stage")).toBeHidden();
  await page.emulateMedia({ media: null });
  await expect(link).toBeFocused();
  if (browserName === "chromium") expect(pages(await page.pdf())).toBe(3);
  await expect(link).toBeFocused();
  await expect(link).toHaveAttribute("href", hash);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(app + hash);
  await expect(page.locator("#calendar")).toBeFocused();
});

test("a scrolled source dialog and sorted table keep their own positions after printing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "");
  const preview = async (box, control) => {
    await expect(control).toBeFocused();
    const position = () => box.evaluate(el => [el.scrollTop, el.scrollLeft]);
    const before = await position();
    expect(before[0]).toBeGreaterThan(200);
    await page.emulateMedia({ media: "print" });
    await expect(page.locator("#print-lab:visible")).toHaveAttribute("href", site + "#lab/HHHRH/HRHRH");
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    await page.emulateMedia({ media: null });
    await expect(control).toBeFocused();
    await expect.poll(position).toEqual(before);
  };
  await page.locator("#method-open").click();
  await page.locator("#recount summary").press("Enter");
  const input = page.locator("#recount input");
  await input.focus();
  await expect(input).toBeInViewport();
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  await preview(page.locator("dialog:modal"), input);
  const source = page.locator(".source-links a").last();
  await source.focus();
  await page.locator("#method").evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect(page.locator(".method-bar [aria-current]")).toHaveText("Sources");
  await preview(page.locator("dialog:modal"), source);
  await page.keyboard.press("Escape");
  await page.locator("#all-months summary").press("Enter");
  const table = page.locator(".table-box");
  const button = table.locator("button").last();
  await button.press("Enter");
  await expect(button).toBeInViewport({ ratio: .99 });
  await table.evaluate(el => { el.scrollTop = 400; });
  await preview(table, button);
  await expect(table.locator("tbody th").first()).toHaveText("Oct 2026");
});

test.describe("script-free print", () => {
  test.use({ javaScriptEnabled: false });
  test("expanded method adds two pages of legible counts, field names and sources", async ({ page, browserName }) => {
    await page.goto(app);
    await page.locator("#method-notes > summary").click();
    for (const detail of await page.locator(".method-detail summary").all()) await detail.click();
    await page.emulateMedia({ media: "print" });
    await expect(page.locator("#method-notes")).toBeVisible();
    await expect(page.locator(".time-fields code:visible")).toHaveCount(4);
    await expect(page.locator("#evidence-counts td:visible")).toHaveCount(8);
    await expect(page.locator(".source-links a:visible")).toHaveCount(5);
    for (const item of ["#evidence-counts td", ".time-fields code", ".source-links a"]) {
      await expect(page.locator(item).first()).toHaveCSS("color", "rgb(41, 52, 68)");
    }
    await page.emulateMedia({ media: null });
    if (browserName === "chromium") {
      for (const format of Object.keys(papers)) {
        const pdf = await page.pdf({ format });
        expect(pages(pdf)).toBe(5);
        expect(pdf.toString("latin1")).toContain("/docs/sql.md)");
      }
    }
  });

  test("the example shares a row with the explanation, and each count aligns with its month", async ({ page, browserName }) => {
    await page.goto(app + "#record/1");
    await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe("loaded");
    await page.setViewportSize({ width: 704, height: 942 });
    await page.emulateMedia({ media: "print" });
    await expect(page.locator(".exit-example .outcomes tr.n td:visible")).toHaveText(["3,354", "7,138"]);
    const example = await page.locator(".clock-example").boundingBox();
    const body = await page.locator(".file-copy").boundingBox();
    expect(example.x).toBeGreaterThan(body.x + body.width);
    expect(example.y).toBeLessThan(body.y + body.height);
    for (const i of [0, 1]) {
      const label = await page.locator(".pair-picks .month-label").nth(i).boundingBox();
      const count = await page.locator(".measure-end .pair-value").nth(i).boundingBox();
      expect(label.x + label.width).toBeCloseTo(count.x + count.width, 0);
    }
    if (browserName === "chromium") {
      for (const format of Object.keys(papers)) expect(pages(await page.pdf({ format }))).toBe(3);
    }
  });
});

for (const [format, paper] of Object.entries(papers)) {
  test(`${format} fits each chapter within one page`, async ({ page, browserName }) => {
    await open(page, "#record/2");
    await expect(page.locator("#record")).toHaveAttribute("data-step", "2");
    // Browsers test breakpoints against the sheet. Lay out inside its margins.
    await page.setViewportSize({ width: Math.round(px(paper.width)), height: Math.round(px(paper.height)) });
    await page.emulateMedia({ media: "print" });
    const { heights, contentWidth } = await page.evaluate(width => {
      Object.assign(document.body.style, { width: `${width}px`, position: "relative" });
      const height = id => document.getElementById(id).getBoundingClientRect().height;
      return { heights: ["record", "data", "lab"].map(height), contentWidth: document.body.scrollWidth };
    }, px(paper.width - 2 * margin));
    expect(contentWidth).toBeLessThanOrEqual(px(paper.width - 2 * margin) + 1);
    for (const id of ["data", "lab"]) await expect(page.locator(`#${id}`)).toHaveCSS("break-before", "page");
    expect(Math.min(...heights)).toBeGreaterThan(300);
    expect(Math.max(...heights)).toBeLessThan(px(paper.height - 2 * margin));
    if (browserName !== "chromium") return;
    const pdf = await page.pdf({ format });
    expect(pages(pdf)).toBe(3);
    await page.locator("#all-months").evaluate(el => { el.open = true; });
    expect(pages(await page.pdf({ format }))).toBe(4);
    const [, width, height] = pdf.toString("latin1").match(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/).map(Number);
    for (const [points, mm] of [[width, paper.width], [height, paper.height]]) {
      expect(Math.abs(points - mm * 72 / 25.4)).toBeLessThan(2);
    }
  });
}
