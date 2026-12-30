import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

const file = readFileSync(new URL("../data/cohort.json", import.meta.url));
const { months, ...provenance } = JSON.parse(file);
const counts = [
  "total", "firstHelpful", "bothHelpful", "laterChange", "samePair",
  "withinHour", "atLeastDay", "missingChange",
];

function sum(bins, field) {
  return bins.reduce((total, bin) => total + bin[field], 0);
}

function checkCounts(bin, fields, label) {
  assert.deepEqual(Object.keys(bin).sort(), [...fields].sort(), label);
  for (const field of fields) {
    assert.ok(Number.isSafeInteger(bin[field]) && bin[field] >= 0, `${label}: ${field}`);
  }
}

test("only the complete December 30 export's provenance accompanies the cohorts", () => {
  assert.deepEqual(provenance, {
    source: "https://ton.twimg.com/birdwatch-public-data/2026/12/30/noteStatusHistory/noteStatusHistory-00000.zip",
    sha256: "6aacc679fd886861ff3a0f0f3a193cd477dabb727aebab926f9ddb9adbf42b5d",
    bytes: 199_779_189,
    rows: 3_701_126,
    snapshot: "2026-12-30",
  });
});

test("only aggregate counts for every UTC day of August 2024 through November 2026", () => {
  assert.ok(Array.isArray(months));
  assert.equal(months.length, 28);
  for (const [i, { month, days, ...bin }] of months.entries()) {
    const start = new Date(Date.UTC(2024, 7 + i, 1));
    assert.equal(month, start.toISOString().slice(0, 7));
    checkCounts(bin, counts, month);
    assert.ok(bin.bothHelpful <= bin.firstHelpful && bin.firstHelpful <= bin.total, month);
    assert.equal(bin.missingChange, 0, month);
    assert.equal(bin.samePair, bin.laterChange, month);
    assert.ok(bin.withinHour + bin.atLeastDay <= bin.laterChange, month);

    assert.ok(Array.isArray(days), month);
    assert.equal(days.length, new Date(Date.UTC(2024, 8 + i, 0)).getUTCDate(), month);
    for (const [j, { day, ...daily }] of days.entries()) {
      assert.equal(day, j + 1, month);
      const label = `${month} day ${day}`;
      checkCounts(daily, ["bothHelpful", "laterChange"], label);
      assert.ok(0 < daily.laterChange && daily.laterChange <= daily.bothHelpful, label);
    }
    for (const field of ["bothHelpful", "laterChange"]) {
      assert.equal(sum(days, field), bin[field], `${month}: ${field}`);
    }
  }
  assert.deepEqual(Object.fromEntries(counts.map(key => [key, sum(months, key)])), {
    total: 2_379_074, firstHelpful: 250_362, bothHelpful: 202_709,
    laterChange: 34_385, samePair: 34_385, withinHour: 212, atLeastDay: 18_632,
    missingChange: 0,
  });
});

test("September and December have similar matching shares but different inferred return shares", () => {
  const { days: septemberDays, ...september } = months.find(m => m.month === "2024-09");
  const { days: decemberDays, ...december } = months.find(m => m.month === "2024-12");
  assert.deepEqual(september, {
    month: "2024-09", total: 79_412, firstHelpful: 8_367, bothHelpful: 6_345,
    laterChange: 1_332, samePair: 1_332, withinHour: 16, atLeastDay: 724, missingChange: 0,
  });
  assert.equal(september.firstHelpful - september.bothHelpful, 2_022);
  assert.equal(september.bothHelpful - september.laterChange, 5_013);
  assert.deepEqual(december, {
    month: "2024-12", total: 94_602, firstHelpful: 12_222, bothHelpful: 9_213,
    laterChange: 4_129, samePair: 4_129, withinHour: 34, atLeastDay: 1_669, missingChange: 0,
  });
  const pair = [september, december];
  const percent = (n, d) => Number((100 * n / d).toFixed(1));
  assert.deepEqual(pair.map(m => percent(m.bothHelpful, m.firstHelpful)), [75.8, 75.4]);
  assert.deepEqual(pair.map(m => percent(m.laterChange, m.bothHelpful)), [21.0, 44.8]);
  const left = september.firstHelpful - september.bothHelpful + september.laterChange;
  assert.deepEqual([left, percent(left, september.firstHelpful)], [3_354, 40.1]);
  const rate = m => m.laterChange / m.bothHelpful;
  assert.equal(rate(december), Math.max(...months.map(rate)));
  assert.equal(percent(sum(months, "laterChange"), sum(months, "bothHelpful")), 17.0);
});

test("gaps ≤1 hour occurred in all seven earlier cohorts and none from March 2025 onward", () => {
  const before = months.filter(m => m.month < "2025-03");
  const since = months.filter(m => m.month >= "2025-03");
  assert.deepEqual(before.map(m => m.withinHour), [6, 16, 37, 38, 34, 43, 38]);
  assert.deepEqual([sum(before, "withinHour"), sum(before, "laterChange")], [212, 17_251]);
  assert.deepEqual([sum(since, "withinHour"), sum(since, "laterChange")], [0, 17_134]);
});

test("pinned aggregate bytes guard against offsetting edits and duplicate keys hidden by JSON.parse", () => {
  assert.equal(createHash("sha256").update(file).digest("hex"),
    "3f78bd1814389ae7d5c7fbb0473ea70cd8a26002bfd5445ad5f0fba97a0806a0");
});
