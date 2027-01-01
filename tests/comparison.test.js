import test from "node:test";
import assert from "node:assert/strict";
import { compareAt, compareHistories, fieldValue, labels, traceSegments } from "../src/comparison.js";
import { project, returnSteps } from "../src/history.js";

test("both renderers use a common set of seven labeled fields", () => {
  assert.deepEqual(Object.keys(labels), Object.keys(project("R")));
  assert.deepEqual([null, -1, "R", "N", "H", 3].map(fieldValue),
    ["—", "—", "Needs More Ratings", "Not Helpful", "Helpful", "Step 3"]);
  assert.throws(() => compareHistories("H", "RH"), RangeError);
});

test("one change of letter can reveal an otherwise invisible difference", () => {
  const match = compareHistories("HHHRH", "HRHRH");
  assert.deepEqual(match.steps, [[5], [3, 5]]);
  assert.deepEqual(match.changed, []);
  assert.deepEqual(match.first, match.second);
  assert.match(match.verdict, /seven fields match/);
  const control = compareHistories("HHHRH", "HNHRH");
  assert.deepEqual(control.steps, match.steps);
  assert.deepEqual(control.changed, ["latestAt"]);
  assert.deepEqual(control.second, { ...control.first, latestAt: 3 });
  assert.match(control.verdict, /One field differs/);
});

test("the comparison handles equal returns, identical inputs and multiple differences", () => {
  assert.deepEqual(returnSteps("NNHRHHNHR"), [5, 8]);
  assert.deepEqual(returnSteps("RRHHHNRR"), []);
  assert.match(compareHistories("HHRRH", "HHHRH").detail, /same number/);
  assert.match(compareHistories("RR", "RR").detail, /identical/);
  assert.deepEqual(compareHistories("R", "H").changed,
    ["first", "firstAt", "latest", "latestAt", "current", "changedAt"]);
});

test("the third score exposes a return and the fourth overwrites the evidence", () => {
  const pair = ["HHHRH", "HRHRH"];
  const replay = [1, 2, 3, 4, 5].map(n => compareAt(...pair, n));
  assert.deepEqual(replay.map(r => r.changed), [[], ["current", "changedAt"], ["changedAt"], [], []]);
  assert.deepEqual(replay.map(r => r.steps), [[[], []], [[], []], [[], [3]], [[], [3]], [[5], [3, 5]]]);
  assert.deepEqual(replay.map(r => [r.first.changedAt, r.second.changedAt]), [[1, 1], [1, 2], [1, 3], [4, 4], [5, 5]]);
  assert.match(replay[2].detail, /step 3 in B/);
  assert.match(replay[3].detail, /hiding B’s first return/);
  assert.deepEqual(compareAt(...pair), compareHistories(...pair));
  assert.deepEqual(replay[4], compareHistories(...pair));
  for (const step of [0, -1, 1.5, NaN, 6, null, "1"]) assert.throws(() => compareAt(...pair, step), RangeError);
  assert.throws(() => compareAt("HH", "H", 1), RangeError);
});

test("a saved record at a given step cannot depend on either future sequence", () => {
  // Cover every possible nonfinal prefix through length eight.
  let count = 0;
  for (let n = 1; n <= 8; n++) {
    for (let i = 0; i < 3 ** n; i++) {
      const a = i.toString(3).padStart(n, "0").replace(/\d/g, x => "HRN"[x]);
      const b = [...a].reverse().join("");
      const replay = compareAt(a + "H", b + "R", n);
      assert.deepEqual(replay, compareAt(a + "N", b + "H", n));
      assert.deepEqual(replay.first, project(a));
      assert.deepEqual(replay.second, project(b));
      assert.deepEqual(replay.steps, [returnSteps(a), returnSteps(b)]);
      count++;
    }
  }
  assert.equal(count, 9840);
});

test("the lab and export draw the same steps, including the initial R and each return", () => {
  for (const trace of ["R", "N", "RRN", "H", "HHHRH", "HRHRH", "NHNRHHNHR"]) {
    const steps = returnSteps(trace);
    const lines = traceSegments(trace, steps);
    assert.equal(lines[0].y0, 1.5);
    assert.equal(lines[0].x0, 0);
    assert.deepEqual(lines.flatMap((line, i) => line.kind === "back" ? [i + 1] : []), steps);
    for (const [i, line] of lines.entries()) {
      assert.equal(line.x1, i + .5);
      assert.equal("HRN"[line.y1 - .5], trace[i]);
      if (!i) continue;
      assert.equal(line.y0, lines[i - 1].y1);
      assert.equal(line.x0, lines[i - 1].x1);
    }
  }
});
