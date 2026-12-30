import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const load = name => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
const { all28, "2024-09": september, ...audit } = load("clocks");
const cohort = load("cohort");

test("clock audit covers the pinned archive without invalid creation times or duplicate endpoints", () => {
  assert.deepEqual(audit, {
    sha256: "6aacc679fd886861ff3a0f0f3a193cd477dabb727aebab926f9ddb9adbf42b5d",
    rows: 3_701_126, invalidCreationAllRows: 0, duplicateEndpointRows: 0,
  });
  assert.equal(audit.sha256, cohort.sha256);
  assert.equal(audit.rows, cohort.rows);
});

function check(group, months, { locked, laterChangeLocked, atLock, afterLock }) {
  const sum = key => months.reduce((total, m) => total + m[key], 0);
  const n = sum("bothHelpful");
  const later = sum("laterChange");
  const unlocked = n - locked;
  assert.equal(sum("missingChange"), 0);
  assert.equal(sum("samePair"), later);

  // Exact keys: the scanner emits extra counters for malformed clocks or unexpected relations.
  assert.deepEqual(group, {
    bothHelpful: n, ordered: n, latestHelpful: n, samePair: n,
    "created_first.later": n, "first_latest.equal": n,
    "first_change.equal": n - later, "first_change.later": later,
    "latest_change.equal": n - later, "latest_change.later": later,
    "change_current.later": n, "first_current.later": n,
    laterChangeSamePair: later, laterCurrentOnly: n - later,
    locked, unlocked, laterChangeLocked, laterChangeUnlocked: later - laterChangeLocked,
    lockBeforeFirst: 0, lockLabelNotHelpful: 0, lockPresenceMismatch: 0,
    "lock.blank": unlocked, "lock_change.unknown": unlocked,
    "lock_change.earlier": locked - atLock - afterLock, "lock_change.equal": atLock,
    ...(afterLock ? { "lock_change.later": afterLock } : {}),
    postLockAndLaterThanFirst: afterLock,
  });
}

test("all 28 months: first and latest pairs agree, current scores are strictly later", () => {
  assert.equal(cohort.months.length, 28);
  check(all28, cohort.months, {
    locked: 193_328, laterChangeLocked: 32_745, atLock: 1_804, afterLock: 2,
  });
});

test("September 2024 independently matches the cohort and has no post-lock changes", () => {
  check(september, [cohort.months.find(m => m.month === "2024-09")], {
    locked: 5_639, laterChangeLocked: 1_172, atLock: 110, afterLock: 0,
  });
});
