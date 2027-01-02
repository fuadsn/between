import assert from "node:assert/strict";
import test from "node:test";
import cohort from "../data/cohort.json" with { type: "json" };
import { bands, compareDepartures, compareMonths, comparisonView, monthName } from "../src/months.js";

const { months } = cohort;
const row = month => months.find(m => m.month === month);
const sep = row("2024-09"), dec = row("2024-12");

test("the two shares use different denominators and subtract before rounding", () => {
  const pair = compareMonths(sep, dec);
  assert.deepEqual([pair.end.left.count, pair.end.right.count], ["6,345 of 8,367", "9,213 of 12,222"]);
  assert.deepEqual([pair.return.left.count, pair.return.right.count], ["1,332 of 6,345", "4,129 of 9,213"]);
  assert.deepEqual([pair.end.left.share, pair.end.right.share], ["75.8%", "75.4%"]);
  assert.deepEqual([pair.return.left.share, pair.return.right.share], ["21.0%", "44.8%"]);
  assert.equal(pair.end.gap, "0.5 percentage points apart");
  assert.equal(pair.return.gap, "23.8 percentage points apart");
  assert.equal(monthName(dec.month, "short"), "Dec 2024");
});

test("a shared display value need not be an exact tie", () => {
  const { return: close } = compareMonths(row("2025-06"), row("2025-08"));
  assert.equal(close.left.share, close.right.share);
  assert.ok(close.left.rate > close.right.rate);
  assert.equal(close.gap, "Less than 0.1 percentage point apart");
  assert.equal(compareMonths(sep, { ...sep, month: "2024-12" }).end.gap, "Equal shares");
});

function expectCalculation(text, measures) {
  const expected = measures.flatMap(({ left, right }) => {
    const shares = [left, right].map(d => `${(100 * d.n / d.total).toFixed(4)}%`);
    assert.notEqual(...shares); // Even when the chart shows the same tenth.
    const numerator = Math.abs(left.n * right.total - right.n * left.total);
    const gap = 100 * numerator / (left.total * right.total);
    assert.ok(text.indexOf(left.month) >= 0 && text.indexOf(left.month) < text.indexOf(right.month));
    return [...shares, gap.toFixed(4)];
  });
  assert.deepEqual([...text.matchAll(/<b>([^<]+)<\/b>/g)].map(m => m[1]), expected);
}

test("the departure bound counts notes once, including returns and both other final statuses", () => {
  const { left, right, gap } = compareDepartures(sep, dec);
  assert.deepEqual([left.out, left.back, left.same], [2022, 1332, 5013]);
  assert.deepEqual([right.out, right.back, right.same], [3007 + 2, 4129, 5084]);
  assert.deepEqual([left.count, right.count], ["3,354 of 8,367", "7,138 of 12,222"]);
  assert.deepEqual([left.share, right.share], ["40.1%", "58.4%"]);
  assert.equal(gap, "18.3 percentage points apart");
  const all = months.map(m => compareDepartures(m, dec).left);
  const sum = key => all.reduce((s, item) => s + item[key], 0);
  assert.deepEqual(["out", "back", "same", "n", "total"].map(sum), [47653, 34385, 168324, 82038, 250362]);
});

test("each base partitions all first Helpful notes, and the gap compares unrounded lower bounds", () => {
  let tiny = 0;
  for (const a of months) for (const b of months) {
    if (a.month === b.month) continue;
    const { left, right, difference, gap } = compareDepartures(a, b);
    const { chart: figure, math } = comparisonView(a, b, "departures");
    expectCalculation(math, [{ left, right }]);
    assert.doesNotMatch(figure, /NaN|undefined|Infinity/);
    const bound = m => m.firstHelpful - (m.bothHelpful - m.laterChange);
    const exact = 100 * Math.abs(bound(a) * b.firstHelpful - bound(b) * a.firstHelpful) / (a.firstHelpful * b.firstHelpful);
    assert.ok(Math.abs(exact - difference) < 1e-12);
    if (exact < .1) {
      assert.equal(gap, "Less than 0.1 percentage point apart");
      tiny++;
    } else assert.equal(parseFloat(gap), Number(exact.toFixed(1)));
    for (const [m, v] of [[a, left], [b, right]]) {
      assert.equal(v.n, bound(m));
      assert.equal(v.total, m.firstHelpful);
      assert.equal(v.out + v.back + v.same, v.total);
      assert.equal(v.share, `${(100 * bound(m) / m.firstHelpful).toFixed(1)}%`);
      assert.ok(figure.includes(v.count) && figure.includes(v.share));
      let end = 0;
      const segments = bands(v);
      assert.deepEqual(segments.map(s => s.key), ["out", "back", "same"]);
      for (const s of segments) {
        assert.equal(s.start, end);
        assert.ok(Math.abs((s.end - s.start) / 1000 - v[s.key] / v.total) < 1e-12);
        assert.ok(figure.includes(`M${s.start} 290H${s.end}`));
        for (const path of s.paths) assert.ok(path && figure.includes(path));
        end = s.end;
      }
      assert.equal(end, 1000);
    }
  }
  assert.equal(tiny, 8);
});

test("every pair uses exact fractions, and both slopes stay within their labeled half of the scale", () => {
  let tiny = 0;
  for (const a of months) for (const b of months) {
    if (a.month === b.month) continue;
    const pair = compareMonths(a, b);
    const { chart: figure, math } = comparisonView(a, b, "returns");
    expectCalculation(math, [pair.end, pair.return]);
    assert.doesNotMatch(figure, /NaN|undefined|Infinity/);
    const lines = [...figure.matchAll(/y1="([\d.]+)%" y2="([\d.]+)%"/g)];
    assert.equal(lines.length, 2);
    for (const [i, values] of [pair.end, pair.return].entries()) {
      const [n, d] = i ? ["laterChange", "bothHelpful"] : ["bothHelpful", "firstHelpful"];
      const exact = Math.abs(a[n] * b[d] - b[n] * a[d]) * 100 / (a[d] * b[d]);
      assert.ok(Math.abs(exact - values.difference) < 1e-12);
      if (exact < .1) {
        assert.match(values.gap, /Less than 0\.1/);
        tiny++;
      } else assert.equal(parseFloat(values.gap), Number(exact.toFixed(1)));
      for (const [j, m] of [a, b].entries()) {
        const v = j ? values.right : values.left;
        const y = Number(lines[i][j + 1]);
        assert.ok(y > 0 && y < 100);
        assert.ok(Math.abs(100 - 50 * i - y / 2 - 100 * m[n] / m[d]) < 1e-12);
        assert.equal(v.n, m[n]);
        assert.equal(v.total, m[d]);
        assert.equal(v.share, `${(100 * m[n] / m[d]).toFixed(1)}%`);
        assert.ok(figure.includes(v.count) && figure.includes(v.share));
      }
    }
  }
  assert.equal(tiny, 28);
});
