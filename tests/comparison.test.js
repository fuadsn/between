import test from "node:test";
import assert from "node:assert/strict";
import { compareHistories, fieldValue, labels } from "../src/comparison.js";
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
