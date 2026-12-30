import assert from "node:assert/strict";
import test from "node:test";
import { analyse, groups, project, returns } from "../src/history.js";

test("one or two returns can leave all seven fields identical", () => {
  const record = {
    first: "H",
    firstAt: 1,
    latest: "H",
    latestAt: 1,
    current: "H",
    currentAt: 5,
    changedAt: 5,
  };
  assert.deepEqual(Object.keys(project("HHHRH")), Object.keys(record));
  assert.deepEqual(analyse("HHHRH"), {
    record,
    paths: ["HHHRH", "HHRRH", "HRHRH", "HRRRH"],
    minReturns: 1,
    maxReturns: 2,
  });
  assert.deepEqual(analyse("HRHRH"), analyse("HHHRH"));
  assert.deepEqual(project("HNHRH"), { ...record, latestAt: 3 });
  assert.equal(returns("HHHRH"), 1);
  assert.equal(returns("HRHRH"), 2);
});

test("rescoring advances currentAt without necessarily changing status", () => {
  assert.deepEqual(project("RRR"), {
    first: null,
    firstAt: null,
    latest: null,
    latestAt: null,
    current: "R",
    currentAt: 3,
    changedAt: -1,
  });
  assert.deepEqual(project("RNNRR"), {
    first: "N",
    firstAt: 2,
    latest: "N",
    latestAt: 2,
    current: "R",
    currentAt: 5,
    changedAt: 4,
  });
  assert.equal(project("HHH").changedAt, 1);
  assert.equal(returns("NRNRN"), 0);
  assert.equal(returns("RHHNHHR"), 1);
});

test("every trace through length six belongs to exactly its record group", () => {
  for (let length = 1; length <= 6; length++) {
    const seen = new Set();
    for (const [key, paths] of groups(length)) {
      assert.deepEqual(paths, paths.toSorted());
      // Each H preceded by a non-H after the first H is another return.
      const counts = paths.map((trace) => {
        const afterFirst = trace.slice(trace.indexOf("H") + 1);
        return afterFirst.match(/[NR]H/g)?.length ?? 0;
      });
      for (const trace of paths) {
        assert.equal(trace.length, length);
        assert.equal(seen.has(trace), false);
        seen.add(trace);
        assert.equal(JSON.stringify(project(trace)), key);
        assert.deepEqual(analyse(trace), {
          record: JSON.parse(key),
          paths,
          minReturns: Math.min(...counts),
          maxReturns: Math.max(...counts),
        });
      }
    }
    assert.equal(seen.size, 3 ** length);
  }
});

test("nine instants allow four returns; public results never alias the index", () => {
  const trace = "HRHRHRHRH";
  const expected = analyse(trace);
  assert.equal(expected.maxReturns, 4);
  const copy = groups(9);
  const key = JSON.stringify(expected.record);
  copy.get(key).pop();
  copy.clear();
  const result = analyse(trace);
  result.paths.length = 0;
  result.record.first = "N";
  assert.deepEqual(analyse(trace), expected);
  assert.deepEqual(groups(9).get(key), expected.paths);
});

test("reject unsupported traces and lengths without coercion", () => {
  for (const fn of [project, analyse, returns]) {
    for (const value of [null, undefined, 1, ["H"], "h", "H?", "R\n"]) {
      assert.throws(() => fn(value), TypeError);
    }
    for (const value of ["", "H".repeat(10)]) {
      assert.throws(() => fn(value), RangeError);
    }
  }
  for (const length of [0, 10, -1, 1.5, NaN, Infinity, "3", null]) {
    assert.throws(() => groups(length), RangeError);
  }
});
