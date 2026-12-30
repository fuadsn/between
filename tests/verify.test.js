import assert from "node:assert/strict";
import test from "node:test";
import oracle from "../data/oracle.json" with { type: "json" };
import { verifyHistory } from "../src/verify.js";

test("reports cumulative progress and all nine Python digests", async () => {
  const progress = [];
  const result = await verifyHistory((update) => progress.push(update));
  const total = 29_523;
  let tested = 0;
  const rows = Object.entries(oracle.sha256ByLength).map(([key, expected]) => {
    const length = Number(key);
    const count = 3 ** length;
    tested += count;
    assert.deepEqual(progress[length - 1], { length, tested, total, matched: true });
    return { length, count, digest: expected, expected, matched: true };
  });
  assert.equal(progress.length, 9);
  assert.deepEqual(result, { tested: total, total, matched: true, revision: oracle.revision, rows });
});

test("a corrupted expectation fails verification without changing computed digests", async (t) => {
  const original = oracle.sha256ByLength[2];
  t.after(() => {
    oracle.sha256ByLength[2] = original;
  });
  oracle.sha256ByLength[2] = "0".repeat(64);
  const result = await verifyHistory();
  assert.equal(result.matched, false);
  assert.equal(result.tested, 29_523);
  assert.equal(result.rows[1].digest, original);
  assert.equal(result.rows[1].expected, oracle.sha256ByLength[2]);
  assert.deepEqual(result.rows.filter((row) => !row.matched).map((row) => row.length), [2]);
});

test("unavailable Web Crypto produces an actionable error", async (t) => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  t.after(() => Object.defineProperty(globalThis, "crypto", descriptor));
  Object.defineProperty(globalThis, "crypto", { value: undefined, configurable: true });
  await assert.rejects(verifyHistory(), /Web Crypto.*secure context/);
});

test("pre-aborted verification never reports progress", async () => {
  await assert.rejects(verifyHistory(assert.fail, AbortSignal.abort()), { name: "AbortError" });
});

test("a timer can cancel enumeration before the next progress update", async () => {
  const controller = new AbortController();
  const progress = [];
  const verification = verifyHistory(({ length }) => {
    progress.push(length);
    if (length === 8) setTimeout(() => controller.abort(), 0);
  }, controller.signal);
  await assert.rejects(verification, { name: "AbortError" });
  assert.deepEqual(progress, [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("cancellation in the final callback still rejects", async () => {
  const controller = new AbortController();
  const verification = verifyHistory(({ tested, total }) => {
    if (tested === total) controller.abort();
  }, controller.signal);
  await assert.rejects(verification, { name: "AbortError" });
});
