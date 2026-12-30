import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { project } from "../src/history.js";

const oracle = JSON.parse(readFileSync(new URL("../data/oracle.json", import.meta.url), "utf8"));
const lengths = [1, 2, 3, 4, 5, 6, 7, 8, 9];

test("the fixture covers all 29,523 traces the projector accepts", () => {
  assert.deepEqual(Object.keys(oracle.sha256ByLength), lengths.map(String));
  assert.equal(lengths.reduce((sum, length) => sum + 3 ** length, 0), 29_523);
  assert.throws(() => project("H".repeat(lengths.length + 1)), RangeError);
});

test("the projector reproduces every Python example", () => {
  const traces = ["HHH", "HRH", "HNH", "HHHRH", "HRHRH", "HNHRH", "HHHRHH", "HRHRHH"];
  assert.deepEqual(Object.keys(oracle.examples), traces);
  for (const trace of traces) {
    assert.deepEqual(project(trace), oracle.examples[trace], trace);
  }
});

test("a return through R moves only the last change; through N, also the latest time", () => {
  const { HHH, HRH, HNH } = oracle.examples;
  assert.equal(HHH.changedAt, 1);
  assert.deepEqual(HRH, { ...HHH, changedAt: 3 });
  assert.deepEqual(HNH, { ...HRH, latestAt: 3 });
});

test("one return, two returns, and the Not Helpful control", () => {
  const { HHHRH, HRHRH, HNHRH } = oracle.examples;
  assert.deepEqual(HHHRH, HRHRH);
  assert.equal(HRHRH.latestAt, 1);
  assert.deepEqual(HNHRH, { ...HRHRH, latestAt: 3 });
});

test("one or two returns still match when the last score only repeats H", () => {
  const { HRHRH, HHHRHH, HRHRHH } = oracle.examples;
  assert.deepEqual(HHHRHH, HRHRHH);
  assert.deepEqual(HRHRHH, { ...HRHRH, currentAt: 6 });
  assert.ok(HRHRHH.changedAt < HRHRHH.currentAt);
});

for (const length of lengths) {
  test(`pinned Python updater: all ${3 ** length} traces of length ${length}`, () => {
    const hash = createHash("sha256");
    for (let i = 0; i < 3 ** length; i++) {
      const digits = i.toString(3).padStart(length, "0");
      const trace = digits.replace(/\d/g, (digit) => "HRN"[digit]);
      hash.update(JSON.stringify([trace, project(trace)]) + "\n");
    }
    assert.equal(hash.digest("hex"), oracle.sha256ByLength[length]);
  });
}
