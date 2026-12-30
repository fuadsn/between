import assert from "node:assert/strict";
import test from "node:test";
import { family } from "../src/count.js";
import { analyse, returns } from "../src/history.js";

test("five instants give four histories with one or two returns", () => {
  assert.deepEqual(family(5), {
    total: 4n,
    distribution: [
      { returns: 1, count: 3n, example: "HHHRH" },
      { returns: 2, count: 1n, example: "HRHRH" },
    ],
  });
});

test("all buckets and their first lexical examples match exhaustive H/N/R replay", () => {
  for (let n = 3; n <= 9; n++) {
    const { record, paths } = analyse("H" + "R".repeat(n - 2) + "H");
    assert.deepEqual(record, {
      first: "H",
      firstAt: 1,
      latest: "H",
      latestAt: 1,
      current: "H",
      currentAt: n,
      changedAt: n,
    });
    const byReturns = Map.groupBy(paths, returns);
    const distribution = [...byReturns.keys()].sort((a, b) => a - b).map((r) => ({
      returns: r,
      count: BigInt(byReturns.get(r).length),
      example: byReturns.get(r)[0],
    }));
    assert.deepEqual(family(n), { total: BigInt(paths.length), distribution });
  }
});

test("positive exact counts partition the family through 64 instants", () => {
  for (let n = 3; n <= 64; n++) {
    const { total, distribution } = family(n);
    assert.equal(total, 2n ** BigInt(n - 3));
    assert.equal(distribution.length, Math.floor((n - 1) / 2));
    let sum = 0n;
    for (const [i, row] of distribution.entries()) {
      assert.equal(row.returns, i + 1);
      assert.ok(row.count > 0n);
      sum += row.count;
      assert.equal(row.example.length, n);
      assert.match(row.example, /^H[HR]*RH$/);
      assert.equal(row.example.match(/RH/g).length, row.returns);
    }
    assert.equal(sum, total);
  }
  assert.equal(family(64).distribution[15].count, 465_428_353_255_261_088n);
});

test("rejects inputs outside the integer domain without coercion", () => {
  for (const n of [2, 65, 4.5, NaN, Infinity, "5", 5n, null, undefined]) {
    assert.throws(() => family(n), RangeError);
  }
});
