import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { analyse } from "../src/history.js";

const cli = fileURLToPath(new URL("../tools/history.js", import.meta.url));

function run(status, ...args) {
  const result = spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
  assert.ifError(result.error);
  assert.equal(result.status, status, result.stderr);
  if (status === 2) {
    assert.equal(result.stdout, "");
    assert.doesNotMatch(result.stderr, /\n\s+at /);
    return result.stderr;
  }
  assert.equal(result.stderr, "");
  return result.stdout;
}

test("default example compares all seven fields, not return counts", () => {
  const text = run(0);
  assert.match(text, /Trace +HHHRH +HRHRH/);
  assert.match(text, /Helpful returns +1 +2/);
  for (const [key, value] of Object.entries(analyse("HHHRH").record)) {
    assert.match(text, new RegExp(`^${key} +${value} +${value}$`, "m"));
  }
  assert.match(text, /Differing fields: none/);
  assert.match(text, /4 matching, 1\.\.2 Helpful returns/);
});

test("a mismatch identifies the differing field and keeps both records", () => {
  const text = run(1, "HHHRH", "HNHRH");
  assert.match(text, /latestAt +1 +3/);
  assert.match(text, /Differing fields: latestAt$/m);
  const { histories, differences } = JSON.parse(run(1, "--json", "HHHRH", "HNHRH"));
  assert.deepEqual(differences, ["latestAt"]);
  assert.deepEqual(histories.map(h => h.matchCount), [4, 1]);
  assert.deepEqual(histories.map(h => h.returns), [1, 2]);
});

test("single analysis caps examples only in text; JSON distinguishes no comparison", () => {
  const trace = "HRHRHRHRH";
  const text = run(0, trace);
  assert.match(text, /all with --json/);
  assert.doesNotMatch(text, /Differing fields/);
  const result = JSON.parse(run(0, trace, "--json"));
  assert.deepEqual(result, {
    histories: [{ trace, returns: 4, matchCount: 64, ...analyse(trace) }],
    differences: null,
  });
  assert.deepEqual(JSON.parse(run(0, "--json")).differences, []);
});

test("help and invalid invocations", () => {
  assert.match(run(0, "--help"), /Usage:.*\n.*H = Helpful/);
  for (const args of [[""], ["HH", "X", "--json"], ["H".repeat(10)], ["--bad"], ["H", "R", "N"]]) {
    assert.match(run(2, ...args), /Usage:/);
  }
});

test("solve a saved record without enumerating all matching histories", () => {
  const { record } = JSON.parse(run(0, "HHHRH", "--json")).histories[0];
  const text = run(0, "--record", JSON.stringify(record));
  assert.match(text, /4 matching at 5 scoring instants/);
  assert.match(text, /Minimum Helpful returns: 1 +HHHRH/);
  assert.match(text, /Maximum Helpful returns: 2 +HRHRH/);
  const extended = { ...record, currentAt: 64, changedAt: 64 };
  const big = JSON.parse(run(0, "--json", "--record", JSON.stringify(extended)));
  assert.equal(big.total, "2305843009213693952");
  assert.equal(big.minReturns, 1);
  assert.equal(big.maxReturns, 31);
  assert.equal(big.minExample.length, 64);
  assert.equal(big.maxExample.length, 64);
});

test("unresolved records give a diagnostic and no invented history", () => {
  assert.match(run(2, "--record", "{"), /JSON/);
  assert.match(run(2, "--record", "--positions"), /one JSON object after --record/);
  assert.match(run(2, "--positions", "--record", "{}", "{}"), /one JSON object after --record/);
  for (const raw of ["null", "{}", JSON.stringify({ ...analyse("HRH").record, changedAt: 2 })]) {
    assert.match(run(2, "--record", raw), /Unresolved/);
  }
});

test("the optional step counts distinguish a possible return from a forced one", () => {
  const { record } = analyse("HHHRH");
  const text = run(0, "--record", JSON.stringify(record), "--positions");
  assert.match(text, /^ *3 +2 +0 +2 +1$/m);
  assert.match(text, /^ *5 +4 +0 +0 +4$/m);
  const extended = JSON.stringify({ ...record, currentAt: 64, changedAt: 64 });
  const result = JSON.parse(run(0, "--positions", "--json", "--record", extended));
  assert.equal(result.positions.length, 64);
  assert.equal(result.positions[2].returns, "576460752303423488");
  assert.equal(result.positions.at(-1).returns, result.total);
  const fromN = { ...record, first: "N", latestAt: 64, currentAt: 64, changedAt: 64 };
  const exact = JSON.parse(run(0, "--record", JSON.stringify(fromN), "--positions", "--json"));
  assert.equal(exact.positions.at(-1).returns, String((3n ** 62n + 1n) / 2n - 2n ** 62n));
  assert.match(run(2, "--positions", "H"), /requires --record/);
});
