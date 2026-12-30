import assert from "node:assert/strict";
import { openAsBlob } from "node:fs";
import test from "node:test";
import { ChecksumError, recount, tallySeptember } from "../src/archive.js";

const start = Date.UTC(2024, 8, 1);
const end = Date.UTC(2024, 9, 1);
const helpful = "CURRENTLY_RATED_HELPFUL";

function tally(...rows) {
  const counts = {
    rows: 0, total: 0, firstHelpful: 0, bothHelpful: 0,
    laterChange: 0, samePair: 0, withinHour: 0, atLeastDay: 0,
  };
  for (const {
    created = start, first = helpful, current = helpful, firstAt = start,
    latest = helpful, latestAt = firstAt, changed = start + 1,
  } of rows) {
    const fields = Array(24).fill("");
    Object.assign(fields, {
      2: created, 3: firstAt, 4: first, 5: end, 6: current,
      7: latestAt, 8: latest, 17: changed,
    });
    tallySeptember(counts, fields.join("\t"));
  }
  return counts;
}

test("creation month is half-open UTC, independent of decision dates", () => {
  assert.deepEqual(tally(
    { created: start - 1 }, { created: end }, { first: "" },
    { current: "NEEDS_MORE_RATINGS" }, {},
    { created: end - 1, firstAt: end, changed: end + 1 },
  ), {
    rows: 6, total: 4, firstHelpful: 3, bothHelpful: 2,
    laterChange: 2, samePair: 2, withinHour: 2, atLeastDay: 0,
  });
});

test("requires two positive times and a strictly later change, not rescoring", () => {
  const counts = tally(
    { firstAt: "" }, { firstAt: -1 }, { firstAt: 0 }, { changed: "" },
    { changed: -1 }, { changed: start }, { changed: start - 1 },
  );
  assert.equal(counts.bothHelpful, 7);
  assert.equal(counts.laterChange, 0);
});

test("inclusive gap limits and both parts of the latest pair", () => {
  assert.deepEqual(tally(
    { changed: start + 3_600_000, latestAt: start + 1 },
    { changed: start + 3_600_001 },
    { changed: start + 86_399_999, latest: "" },
    { changed: start + 86_400_000 },
  ), {
    rows: 4, total: 4, firstHelpful: 4, bothHelpful: 4,
    laterChange: 4, samePair: 2, withinHour: 1, atLeastDay: 1,
  });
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

test("full pinned ZIP matches the published September aggregates", {
  skip: !process.env.BETWEEN_ZIP,
}, async () => {
  const progress = [];
  const file = await openAsBlob(process.env.BETWEEN_ZIP);
  const counts = await recount(file, (n) => progress.push(n));
  assert.deepEqual(counts, {
    rows: 3_701_126, total: 79_412, firstHelpful: 8_367, bothHelpful: 6_345,
    laterChange: 1_332, samePair: 1_332, withinHour: 16, atLeastDay: 724,
    sha256: "6aacc679fd886861ff3a0f0f3a193cd477dabb727aebab926f9ddb9adbf42b5d",
  });
  assert.equal(progress[0], 0);
  assert.equal(progress.at(-1), 1);
  assert.ok(progress.length > 40 && progress.length <= 51);
  assert.ok(progress.every((n, i) => !i || n > progress[i - 1]));
});
