import assert from "node:assert/strict";
import { openAsBlob } from "node:fs";
import test from "node:test";
import { ChecksumError, createTally, recount } from "../src/archive.js";
import { compareRecount } from "../src/checks.js";
import cohort from "../data/cohort.json" with { type: "json" };

const start = Date.UTC(2024, 8, 1);
const end = Date.UTC(2024, 9, 1);
const helpful = "CURRENTLY_RATED_HELPFUL";

function scan(...rows) {
  const { counts, add } = createTally();
  for (const {
    created = start, first = helpful, current = helpful, firstAt = start,
    latest = helpful, latestAt = firstAt, changed = start + 1, score = end,
  } of rows) {
    const fields = Array(24).fill("");
    Object.assign(fields, {
      2: created, 3: firstAt, 4: first, 5: score, 6: current,
      7: latestAt, 8: latest, 17: changed,
    });
    add(fields.join("\t"));
  }
  return counts;
}

function tally(...rows) {
  const { rows: n, months } = scan(...rows);
  const { month, days, ...september } = months.find(m => m.month === "2024-09");
  return { rows: n, ...september };
}

test("the offline calendar includes every day, independent of row order and local time", () => {
  const start = Date.UTC(2024, 7, 1);
  const end = Date.UTC(2026, 11, 1);
  const rows = Array.from({ length: 852 }, (_, i) => {
    const created = start + 86_400_000 * i;
    return { created, firstAt: created + 1, changed: created + 1 + i % 2, score: end };
  });
  const counts = scan({ created: start - 1 }, { created: end }, { created: end - 1, first: "" }, ...rows.reverse());
  assert.equal(counts.rows, 855);
  assert.equal(counts.clockExceptions, 0);
  assert.deepEqual(counts.months.map(m => m.month), cohort.months.map(m => m.month));
  let i = 0;
  for (const [j, m] of counts.months.entries()) {
    assert.equal(m.days.length, cohort.months[j].days.length);
    assert.equal(m.total, m.days.length + Number(j === 27));
    assert.equal(m.bothHelpful, m.days.length);
    for (const [d, day] of m.days.entries()) {
      assert.deepEqual(day, { day: d + 1, bothHelpful: 1, laterChange: i++ % 2 });
    }
    assert.equal(m.laterChange, m.days.reduce((sum, d) => sum + d.laterChange, 0));
  }
  assert.equal(i, 852);
});

test("recheck the chart's three-clock order for matching notes whether or not they changed", () => {
  const created = start - 1;
  const records = [
    { changed: start, latestAt: start + 1 }, { latest: "" }, { changed: start - 1 },
    { score: start + 1 }, { score: "" }, { created: start }, { latestAt: `${start}.0` },
  ];
  for (const row of records) assert.equal(scan({ created, ...row }).clockExceptions, 1);
  const counts = scan({ created, changed: start }, { created }, { current: "NEEDS_MORE_RATINGS" },
    { current: "CURRENTLY_RATED_NOT_HELPFUL" }, { created, current: "NEEDS_MORE_RATINGS" });
  assert.equal(counts.clockExceptions, 0);
  assert.deepEqual(counts.departures[1], { nmr: 1, notHelpful: 1, laterChange: 2 });
  assert.deepEqual(counts.departures[0], { nmr: 1, notHelpful: 0, laterChange: 2 });
  assert.throws(() => scan({ created: "bad" }), /creation time/);
});

test("departure check uses the timestamp even when a note ended elsewhere", () => {
  const current = "NEEDS_MORE_RATINGS";
  const counts = scan({ current, changed: start }, { current, score: start },
    { current, firstAt: "" }, { current, score: start + 1 },
    { first: current }, { current: "unknown" });
  assert.deepEqual(counts.departures[1], { nmr: 4, notHelpful: 0, laterChange: 3 });
  assert.equal(counts.clockExceptions, 3);
  assert.equal(counts.months[1].firstHelpful, 5);
  assert.equal(counts.months[1].bothHelpful, 0);
});

test("creation month is half-open UTC, independent of decision dates", () => {
  assert.deepEqual(tally(
    { created: start - 1 }, { created: end }, { first: "" },
    { current: "NEEDS_MORE_RATINGS" }, {},
    { created: end - 1, firstAt: end, changed: end + 1 },
  ), {
    rows: 6, total: 4, firstHelpful: 3, bothHelpful: 2,
    laterChange: 2, samePair: 2, withinHour: 2, atLeastDay: 0, missingChange: 0,
  });
});

test("requires two positive times and a strictly later change, not rescoring", () => {
  const counts = tally(
    { firstAt: "" }, { firstAt: -1 }, { firstAt: 0 }, { changed: "" },
    { changed: -1 }, { changed: start }, { changed: start - 1 },
  );
  assert.equal(counts.bothHelpful, 7);
  assert.equal(counts.laterChange, 0);
  assert.equal(counts.missingChange, 5);
  for (const changed of ["1.9e12", "99999999999999", "0123456789123", `${start + 1} `]) {
    assert.equal(tally({ changed }).missingChange, 1);
    assert.equal(tally({ changed }).laterChange, 0);
  }
});

test("inclusive gap limits and both parts of the latest pair", () => {
  assert.deepEqual(tally(
    { changed: start + 3_600_000, latestAt: start + 1 },
    { changed: start + 3_600_001 },
    { changed: start + 86_399_999, latest: "" },
    { changed: start + 86_400_000 },
  ), {
    rows: 4, total: 4, firstHelpful: 4, bothHelpful: 4,
    laterChange: 4, samePair: 2, withinHour: 1, atLeastDay: 1, missingChange: 0,
  });
});

const success = "SHA-256 and 3,701,126 rows verified. All 28 months and 852 days match, including 1,332 later changes in September 2024. The clock order holds for all 202,709 notes with Helpful at both ends. Of 250,362 first rated Helpful, 82,038 changed later.";

// Last labels among first Helpful, independently tabulated by tools/departures.sql.
const lastNotHelpful = [0, 0, 0, 1, 2, 3, 0, 0, 2, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 0, 0, 1, 0, 3, 2, 1, 0, 0];
const departures = cohort.months.map(({ firstHelpful, bothHelpful, laterChange }, i) => ({
  nmr: firstHelpful - bothHelpful - lastNotHelpful[i],
  notHelpful: lastNotHelpful[i], laterChange: firstHelpful - bothHelpful + laterChange,
}));

test("a matching headline alone cannot pass the archive comparison", () => {
  const matching = { ...cohort, departures, clockExceptions: 0 };
  assert.equal(compareRecount(matching), success);
  for (const [alter, reason] of [
    [r => r.sha256 = "", /SHA-256/],
    [r => r.rows++, /row count/],
    [r => r.months.pop(), /number of creation months/],
    [r => r.months[0].missingChange++, /2024-08.*missingChange/],
    [r => r.months[4].days.pop(), /Day count.*2024-12/],
    [r => r.months[27].days[29].laterChange++, /2026-11-30/],
    [r => r.months[1].days[0].bothHelpful--, /2024-09-01/],
    [r => r.clockExceptions++, /timestamps/],
    [r => r.departures.pop(), /number of departure counts/],
    [r => r.departures[2].laterChange++, /Departure count.*2024-10/],
    [r => r.departures[3].nmr--, /Last statuses.*2024-11/],
    [r => { r.departures[1].nmr--; r.departures[1].notHelpful++; }, /Needs More Ratings/],
    [r => { r.departures[2].nmr--; r.departures[2].notHelpful++; }, /Not Helpful/],
  ]) {
    const copy = structuredClone(matching);
    alter(copy);
    assert.match(compareRecount(copy), reason);
  }
});

const failure = { message: "Could not verify the complete 2026-12-30 status history ZIP." };

test("rejects invalid inputs and wrong sizes before hashing without leaking input", async (t) => {
  const digest = t.mock.method(crypto.subtle, "digest", () => assert.fail());
  for (const file of [null, { size: 199_779_189 }, new ArrayBuffer(57), new File(["private"], "private.zip")]) {
    await assert.rejects(recount(file), failure);
  }
  assert.equal(digest.mock.callCount(), 0);
});

test("a wrong digest gives a specific error before decompression", async (t) => {
  // Simulate the expected size without allocating a 200 MB fixture.
  t.mock.getter(Blob.prototype, "size", () => 199_779_189);
  const digest = t.mock.method(crypto.subtle, "digest");
  const inflate = t.mock.method(globalThis, "DecompressionStream");
  const progress = [];
  await assert.rejects(recount(new Blob(["private"]), (n) => progress.push(n)), ChecksumError);
  assert.deepEqual(progress, [0]);
  assert.equal(digest.mock.callCount(), 1);
  assert.equal(digest.mock.calls[0].arguments[0], "SHA-256");
  assert.equal(inflate.mock.callCount(), 0);
});

test("the caller cannot modify a transferred ZIP after verification begins", async (t) => {
  const bytes = new ArrayBuffer(199_779_189);
  t.mock.method(crypto.subtle, "digest", async () => new ArrayBuffer(32));
  const seen = [];
  await assert.rejects(recount(bytes, () => seen.push(bytes.byteLength)), ChecksumError);
  assert.deepEqual(seen, [0]);
});

test("the full pinned ZIP reproduces all 28 months, 852 days and clock identities", {
  skip: !process.env.BETWEEN_ZIP,
}, async () => {
  const progress = [];
  const file = await openAsBlob(process.env.BETWEEN_ZIP);
  const counts = await recount(file, (n) => progress.push(n));
  assert.deepEqual(counts, {
    rows: 3_701_126, months: cohort.months, clockExceptions: 0, departures,
    sha256: "6aacc679fd886861ff3a0f0f3a193cd477dabb727aebab926f9ddb9adbf42b5d",
  });
  assert.equal(compareRecount(counts), success);
  assert.equal(progress[0], 0);
  assert.equal(progress.at(-1), 1);
  assert.ok(progress.length > 40 && progress.length <= 51);
  assert.ok(progress.every((n, i) => !i || n > progress[i - 1]));
});
