import assert from "node:assert/strict";
import test from "node:test";
import { project } from "../src/history.js";

// Start at first non-NMR = H. Every subsequent write is strictly later.
// The last three flags describe the path, not fields in the saved row.
const first = {
  current: "H", latest: "H", changedLater: false, latestLater: false,
  left: false, returned: false, sawN: false,
};

function step(s, next) {
  const flip = next !== "R" && next !== s.latest;
  return {
    current: next,
    latest: flip ? next : s.latest,
    changedLater: s.changedLater || next !== s.current,
    latestLater: s.latestLater || flip,
    left: s.left || next !== "H",
    returned: s.returned || (s.current !== "H" && next === "H"),
    sawN: s.sawN || next === "N",
  };
}

test("closure after first Helpful: last change detects returns; latest pair detects N", () => {
  // Map iteration visits appended entries. Keep one short witness per state.
  const reachable = new Map([[JSON.stringify(first), "H"]]);
  for (const [key, trace] of reachable) {
    const s = JSON.parse(key);
    if (s.current === "H") {
      assert.equal(s.changedLater, s.left, trace);
      assert.equal(s.left, s.returned, trace);
      assert.equal(s.latest, "H", trace);
      assert.equal(s.latestLater, s.sawN, trace);
    }
    for (const next of "HRN") {
      const t = step(s, next);
      const path = trace + next;
      const id = JSON.stringify(t);
      if (!reachable.has(id)) reachable.set(id, path);

      // Cross-check every representative edge, including loops. The closure
      // itself never depends on the bounded projector or its return counter.
      const row = project(path);
      assert.deepEqual(
        [row.first, row.firstAt, row.current, row.latest,
          row.changedAt > row.firstAt, row.latestAt > row.firstAt],
        ["H", 1, t.current, t.latest, t.changedLater, t.latestLater],
        path,
      );
    }
  }
});

test("even evidence of N need not identify either end of the excursion", () => {
  const row = project("HNRH");
  assert.deepEqual(row, project("HRNH"));
  assert.deepEqual(row, project("HNNH"));
  assert.equal(row.latestAt, 4);
});
