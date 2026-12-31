import test from "node:test";
import assert from "node:assert/strict";
import { compareHistories, fieldValue, labels, traceSegments } from "../src/comparison.js";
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
