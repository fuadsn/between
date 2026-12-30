import assert from "node:assert/strict";
import test from "node:test";
import { compatible } from "../src/compatible.js";
import { family } from "../src/count.js";
import { groups, project, returns } from "../src/history.js";

const helpful = {
  first: "H", firstAt: 1, latest: "H", latestAt: 1, current: "H", currentAt: 5, changedAt: 5,
};
const untouched = {
  first: null, firstAt: null, latest: null, latestAt: null,
  current: "R", currentAt: 5, changedAt: -1,
};
const upTo = (n) => Array.from({ length: n }, (_, i) => i + 1);

/** Every well-typed record of length n with clocks at these instants, possible or not. */
function* candidates(n, instants) {
  const pairs = [[null, null], ...instants.flatMap((at) => [["H", at], ["N", at]])];
  for (const [first, firstAt] of pairs) {
    for (const [latest, latestAt] of pairs) {
      for (const current of "HNR") {
        for (const changedAt of [-1, ...instants]) {
          yield { first, firstAt, latest, latestAt, current, currentAt: n, changedAt };
        }
      }
    }
  }
}

/** Read the record off a finished string. Unlike project(), it takes any length. */
function read(trace) {
  const firstAt = trace.search(/[HN]/) + 1;
  const latestAt = trace.search(/(H[HR]*|N[NR]*)$/) + 1;
  return {
    first: trace[firstAt - 1] ?? null,
    firstAt: firstAt || null,
    latest: trace[latestAt - 1] ?? null,
    latestAt: latestAt || null,
    current: trace.at(-1),
    currentAt: trace.length,
    changedAt: `R${trace}`.search(/(.)\1*$/) || -1,
  };
}

/** returns() without its nine-letter limit. */
const countReturns = (trace) => Math.max(0, trace.split(/H+/).length - 2);

/** A second derivation, with no states: multiply the choices between the clocks. */
function closedForm({ first, firstAt, latest, latestAt, current, changedAt }) {
  if (first === null || latest === null) {
    const onlyR = first === latest && current === "R" && changedAt === -1;
    return onlyR ? { total: 1n, minReturns: 0, maxReturns: 0 } : null;
  }
  const d = latestAt - firstAt;
  const e = changedAt - latestAt;
  if (d < 0 || e < 0 || (current !== latest && current !== "R")) return null;

  // Any labels fit between the pairs if the last non-R one opposes the latest.
  // After it only that label and R fit, and the last change forces the one before.
  const middle = d === 0
    ? BigInt(first === latest)
    : (3n ** BigInt(d - 1) - 1n) / 2n + BigInt(first !== latest);
  const tail = e < 2 ? BigInt((e === 0) === (current === latest)) : 2n ** BigInt(e - 2);
  if (middle * tail === 0n) return null;

  // Count runs of H through latestAt, then any later ones through changedAt.
  const [f, l, c] = [first, latest, current].map((label) => Number(label === "H"));
  const fewest = (d === 0 ? f : 1 + f * l) + (e === 0 ? 0 : l * c);
  const most = Math.floor((d + f + l) / 2) + l * Math.floor((e - 1 + c) / 2);
  return {
    total: middle * tail,
    minReturns: Math.max(0, fewest - 1),
    maxReturns: Math.max(0, most - 1),
  };
}

test("one record with N inside and R at the end fits sixteen histories", () => {
  const record = { ...helpful, latestAt: 4, current: "R", currentAt: 9, changedAt: 8 };
  assert.deepEqual(compatible(record), {
    total: 16n,
    minReturns: 1,
    maxReturns: 2,
    minExample: "HHNHHHHRR",
    maxExample: "HHNHHRHRR",
  });
});

test("every group through nine instants matches replay; every other record is null", () => {
  let matched = 0;
  let impossible = 0;
  for (let n = 1; n <= 9; n++) {
    const index = groups(n);
    for (const record of candidates(n, upTo(n))) {
      const key = JSON.stringify(record);
      const paths = index.get(key);
      const result = compatible(record, { positions: true });
      if (!paths) {
        assert.equal(result, null, key);
        impossible++;
        continue;
      }
      const counts = paths.map(returns);
      const minReturns = Math.min(...counts);
      const maxReturns = Math.max(...counts);
      const positions = Array.from({ length: n }, () => ({ H: 0n, N: 0n, R: 0n, returns: 0n }));
      for (const path of paths) {
        for (let i = 0; i < n; i++) {
          positions[i][path[i]]++;
          if (path[i] === "H" && path[i - 1] !== "H" && path.slice(0, i).includes("H")) positions[i].returns++;
        }
      }
      assert.deepEqual(result, {
        positions,
        total: BigInt(paths.length),
        minReturns,
        maxReturns,
        minExample: paths[counts.indexOf(minReturns)],
        maxExample: paths[counts.indexOf(maxReturns)],
      });
      assert.deepEqual(project(result.minExample), record);
      assert.deepEqual(project(result.maxExample), record);
      assert.equal(returns(result.minExample), minReturns);
      assert.equal(returns(result.maxExample), maxReturns);

      // Qualify the unbounded helpers and closed form used for longer histories.
      assert.deepEqual(closedForm(record), { total: result.total, minReturns, maxReturns });
      for (const path of paths) {
        assert.equal(JSON.stringify(read(path)), key);
        assert.equal(countReturns(path), returns(path));
      }
      index.delete(key);
      matched++;
    }
    assert.equal(index.size, 0, `unvisited groups at length ${n}`);
  }
  assert.deepEqual({ matched, impossible }, { matched: 1_979, impossible: 29_863 });
});

test("the fixed family matches its binomial counts from 3 through 64 instants", () => {
  for (let n = 3; n <= 64; n++) {
    const { total, distribution } = family(n);
    const fewest = distribution[0];
    const most = distribution.at(-1);
    assert.deepEqual(compatible({ ...helpful, currentAt: n, changedAt: n }), {
      total,
      minReturns: fewest.returns,
      maxReturns: most.returns,
      minExample: fewest.example,
      maxExample: most.example,
    });
    const { positions } = compatible({ ...helpful, currentAt: n, changedAt: n }, { positions: true });
    assert.equal(positions.length, n);
    assert.deepEqual(positions.at(-1), { H: total, N: 0n, R: 0n, returns: total });
    assert.deepEqual(positions.at(-2), { H: 0n, N: 0n, R: total, returns: 0n });
    for (let i = 1; i < n - 2; i++) {
      assert.deepEqual(positions[i], { H: total / 2n, N: 0n, R: total / 2n, returns: i === 1 ? 0n : total / 4n });
    }
    assert.equal(positions.reduce((sum, step) => sum + step.returns, 0n),
      distribution.reduce((sum, bin) => sum + bin.count * BigInt(bin.returns), 0n));
  }
});

test("starting with N preserves non-power-of-two counts beyond Number precision", () => {
  const { total, positions } = compatible({
    first: "N", firstAt: 1, latest: "H", latestAt: 64, current: "H", currentAt: 64, changedAt: 64,
  }, { positions: true });
  // Erasing R, the last preceding decision must be N. Among the 3^62
  // middles, the all-R middle breaks the H/N symmetry in favor of N.
  assert.equal(total, (3n ** 62n + 1n) / 2n);
  const half = (3n ** 61n + 1n) / 2n;
  assert.deepEqual(positions[1], { H: half - 1n, N: half, R: half, returns: 0n });
  // With only N or R in between, the last step is the first H.
  assert.deepEqual(positions[63], { H: total, N: 0n, R: 0n, returns: total - 2n ** 62n });
});

test("arbitrary records of 10 through 64 instants match a closed form and their examples", () => {
  for (let n = 10; n <= 64; n++) {
    for (const record of candidates(n, [1, 2, n >> 1, n - 1, n])) {
      const expected = closedForm(record);
      if (!expected) {
        // Already exhaustive through nine instants, so recheck only the longest.
        if (n === 64) assert.equal(compatible(record), null, JSON.stringify(record));
        continue;
      }
      const { minExample, maxExample, ...bounds } = compatible(record);
      assert.deepEqual(bounds, expected);
      assert.deepEqual(read(minExample), record);
      assert.deepEqual(read(maxExample), record);
      assert.equal(countReturns(minExample), bounds.minReturns);
      assert.equal(countReturns(maxExample), bounds.maxReturns);
    }
  }
});

test("twelve instants: totals over all records account for every history once", () => {
  let sum = 0n;
  for (const record of candidates(12, upTo(12))) sum += compatible(record)?.total ?? 0n;
  assert.equal(sum, 3n ** 12n);
});

test("null pairs, current R and changedAt -1 stand or fall together", () => {
  for (let n = 1; n <= 64; n++) {
    const example = "R".repeat(n);
    assert.deepEqual(compatible({ ...untouched, currentAt: n }), {
      total: 1n, minReturns: 0, maxReturns: 0, minExample: example, maxExample: example,
    });
  }
  for (const change of [
    { changedAt: 1 }, // Saved by a brand-new note with no prior status, not by one in R.
    { changedAt: 5 }, { changedAt: null }, { current: "H" }, { current: "N" },
    { first: "H" }, { firstAt: 1 }, { first: "H", firstAt: 1 },
    { latest: "N" }, { latestAt: 1 }, { latest: "N", latestAt: 1 },
  ]) {
    assert.equal(compatible({ ...untouched, ...change }), null, JSON.stringify(change));
  }
  for (const change of [
    { changedAt: -1 }, { first: null, firstAt: null }, { latest: null, latestAt: null },
    { first: null, firstAt: null, latest: null, latestAt: null },
  ]) {
    assert.equal(compatible({ ...helpful, ...change }), null, JSON.stringify(change));
  }
});

test("one score may set every clock, but tied or reversed clocks cannot disagree", () => {
  const tied = { ...helpful, firstAt: 3, latestAt: 3, currentAt: 3, changedAt: 3 };
  assert.deepEqual(compatible(tied), {
    total: 1n, minReturns: 0, maxReturns: 0, minExample: "RRH", maxExample: "RRH",
  });
  for (const change of [
    { latest: "N" }, { current: "R" }, { current: "N" }, // Two labels at instant 3.
    { firstAt: 2 }, // H at 2 and a new H at 3 leave no room for N.
    { currentAt: 4, changedAt: 4 }, // H at 3 and a change to H at 4 leave no room for R.
    { latestAt: 2 }, { changedAt: 2 }, // Reversed.
  ]) {
    assert.equal(compatible({ ...tied, ...change }), null, JSON.stringify(change));
  }
});

test("malformed input is null without coercion", () => {
  for (const value of [
    undefined, null, true, 5, 5n, "HHHRH", Symbol("H"), [], {}, [helpful], () => helpful,
    JSON.stringify(helpful), { ...helpful, trace: "HHHRH" }, Object.create(helpful),
    { ...helpful, [Symbol("extra")]: true }, Object.defineProperty({ ...helpful }, "extra", { value: true }),
  ]) {
    assert.equal(compatible(value), null);
  }
  for (const record of [helpful, untouched]) {
    for (const key of Object.keys(record)) {
      const { [key]: valid, ...missing } = record;
      assert.equal(compatible(missing), null, `missing ${key}`);
      for (const value of [
        undefined, null, true, "", "h", "HN", "5", 5n, Symbol("H"), [], ["H"], [5], {},
        new String("H"), new Number(5), NaN, Infinity, -Infinity, 1.5, 0, -0, -1, -2, -5, 65,
      ]) {
        if (value === valid) continue; // null pairs and -1 belong in the untouched record.
        assert.equal(compatible({ ...record, [key]: value }), null, `${key}: ${String(value)}`);
      }
    }
  }
});

test("field order is irrelevant; the input is untouched and results are fresh", () => {
  const frozen = Object.freeze(Object.fromEntries(Object.entries(helpful).reverse()));
  const result = compatible(frozen);
  assert.deepEqual(result, compatible(helpful));
  result.total = 0n;
  assert.equal(compatible(frozen).total, 4n);
});
