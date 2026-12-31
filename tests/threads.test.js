import assert from "node:assert/strict";
import { test } from "node:test";
import cohort from "../data/cohort.json" with { type: "json" };
import { angle, bandAt, edgeAt, FAN_START, layOut, LINE } from "../src/threads.js";

const { days, bothHelpful, firstHelpful, laterChange } = cohort.months.find(m => m.month === "2024-09");
const out = firstHelpful - bothHelpful;

test("every September note first rated Helpful has one place in the drawing", () => {
  const [taut, returned, gone] = layOut({ days, out });
  // A thread consists of a position in the fan, two variations of its
  // appearance, and a movement group. Only the returning ones group by day.
  assert.equal(taut.length / 4, bothHelpful - laterChange);
  assert.equal(returned.length / 4, laterChange);
  assert.equal(gone.length / 4, out);
  const daily = days.map(() => ({ taut: 0, returned: 0 }));
  for (const rows of [taut, returned, gone]) {
    for (let i = 0; i < rows.length; i += 4) {
      const index = Math.floor(rows[i] ** 2 * days.length);
      assert.equal(rows[i + 3], rows === returned ? index : LINE);
      if (rows !== gone) daily[index][rows === taut ? "taut" : "returned"]++;
    }
  }
  assert.deepEqual(daily, days.map(d => ({
    taut: d.bothHelpful - d.laterChange, returned: d.laterChange,
  })));
  assert.deepEqual(layOut({ days, out }), [taut, returned, gone]);
});

test("a point on any returning thread maps back to its creation day, around the text too", () => {
  const [, returned] = layOut({ days, out });
  const poles = { x: 196, first: 135, last: 801 };
  const middle = (poles.first + poles.last) / 2;
  const half = middle - poles.first;
  const clearance = y => Math.max(0, 580 - Math.abs(y - middle) * 2);
  for (const fan of [1.65, 2.6]) {
    for (let i = 0; i < returned.length; i += 4) {
      const phi = FAN_START + returned[i] * (fan - FAN_START);
      const center = -half / Math.tan(phi);
      const radius = Math.hypot(half, center);
      for (const fraction of [-.85, -.3, 0, .3, .85]) {
        const y = middle + radius * Math.sin(phi * fraction);
        const x = center + radius * Math.cos(phi * fraction);
        const c = clearance(y);
        const px = poles.x + (x < 2 * c ? c + x ** 2 / (4 * c) : x);
        const measured = angle(poles, px, y, c);
        const day = bandAt(measured, fan, days.length);
        assert.equal(day, returned[i + 3]);
      }
    }
  }
});

test("the edge of a line is continuous between samples and clamps at the poles", () => {
  const outline = [0, 60, 30];
  assert.deepEqual([-.1, 0, .25, .5, .75, 1, 1.1].map(y => edgeAt(outline, y)), [0, 0, 30, 60, 45, 30, 30]);
});

test("a pointer outside the arc never wraps around to a valid day", () => {
  const fan = 2.4;
  for (const phi of [0, FAN_START - .001, fan, Math.PI]) {
    assert.equal(bandAt(phi, fan, days.length), -1);
  }
  assert.equal(bandAt(FAN_START, fan, days.length), 0);
  assert.equal(bandAt(fan - .001, fan, days.length), days.length - 1);
});
