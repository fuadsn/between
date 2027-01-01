const SIZE = 199_779_189;
const SHA256 = "6aacc679fd886861ff3a0f0f3a193cd477dabb727aebab926f9ddb9adbf42b5d";
// Only valid after authenticating the entire ZIP. Its single local header
// occupies 30 bytes plus the 27-byte filename, with no extra fields.
const OFFSET = 57;
const COMPRESSED = 199_779_021;
const EXPANDED = 984_037_952;
const ROWS = 3_701_126;
const HEADER = [
  "noteId", "noteAuthorParticipantId", "createdAtMillis",
  "timestampMillisOfFirstNonNMRStatus", "firstNonNMRStatus",
  "timestampMillisOfCurrentStatus", "currentStatus",
  "timestampMillisOfLatestNonNMRStatus", "mostRecentNonNMRStatus",
  "timestampMillisOfStatusLock", "lockedStatus", "timestampMillisOfRetroLock",
  "currentCoreStatus", "currentExpansionStatus", "currentGroupStatus",
  "currentDecidedBy", "currentModelingGroup", "timestampMillisOfMostRecentStatusChange",
  "timestampMillisOfNmrDueToMinStableCrhTime", "currentMultiGroupStatus",
  "currentModelingMultiGroup", "timestampMinuteOfFinalScoringOutput",
  "timestampMillisOfFirstNmrDueToMinStableCrhTime", "timestampMillisAbovePcrhThreshold",
].join("\t");

const START = Date.UTC(2024, 7, 1);
const END = Date.UTC(2026, 11, 1);
const DAY = 86_400_000;
const HELPFUL = "CURRENTLY_RATED_HELPFUL";
const timestamp = text => /^[1-9]\d{12}$/.test(text) ? Number(text) : 0;

export class ChecksumError extends Error {}

/** Independent UTC calendar. The worker never receives the published counts. */
export function createTally() {
  const months = [], departures = [], calendar = [];
  const counts = { rows: 0, months, departures, clockExceptions: 0 };
  for (let time = START; time < END; time += DAY) {
    const date = new Date(time);
    if (date.getUTCDate() === 1) {
      months.push({
        month: date.toISOString().slice(0, 7), total: 0, firstHelpful: 0, bothHelpful: 0,
        laterChange: 0, samePair: 0, withinHour: 0, atLeastDay: 0, missingChange: 0, days: [],
      });
      departures.push({ nmr: 0, notHelpful: 0, laterChange: 0 });
    }
    const month = months.at(-1);
    const day = { day: date.getUTCDate(), bothHelpful: 0, laterChange: 0 };
    month.days.push(day);
    calendar.push({ month, day, exits: departures.at(-1) });
  }

  function add(line) {
    counts.rows++;
    // Read the creation time first. No per-note dates, IDs or rows are kept.
    const start = line.indexOf("\t", line.indexOf("\t") + 1) + 1;
    const created = timestamp(line.slice(start, line.indexOf("\t", start)));
    if (!created) throw new Error("Invalid creation time");
    const bucket = calendar[Math.floor((created - START) / DAY)];
    if (!bucket) return;
    const { month, day, exits } = bucket;
    month.total++;
    const fields = line.split("\t", 18);
    if (fields[4] !== HELPFUL) return;
    month.firstHelpful++;
    // Count changes before filtering on the final label. This checks the
    // departure view independently of the arithmetic used to draw it.
    const first = timestamp(fields[3]), score = timestamp(fields[5]), changed = timestamp(fields[17]);
    if (first && changed > first) exits.laterChange++;
    if (fields[6] !== HELPFUL) {
      if (fields[6] === "NEEDS_MORE_RATINGS") exits.nmr++;
      if (fields[6] === "CURRENTLY_RATED_NOT_HELPFUL") exits.notHelpful++;
      if (!first || changed <= first || score < changed) counts.clockExceptions++;
      return;
    }
    month.bothHelpful++;
    day.bothHelpful++;
    const same = fields[8] === HELPFUL && timestamp(fields[7]) === first;
    // The two constant clocks in the daily chart depend on these identities
    // holding for *every* matching endpoint, including those with no return.
    if (!(same && created < first && first <= changed && changed < score)) counts.clockExceptions++;
    if (!first || !changed) month.missingChange++;
    if (!first || changed <= first) return;
    month.laterChange++;
    day.laterChange++;
    if (same) month.samePair++;
    if (changed - first <= 3_600_000) month.withinHour++;
    if (changed - first >= DAY) month.atLeastDay++;
  }
  return { counts, add };
}

async function digest(buffer) {
  const hash = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

function compressedStream(source) {
  const end = OFFSET + COMPRESSED;
  // Bound each inflate input without copying or reopening the ZIP.
  let offset = OFFSET;
  return new ReadableStream({
    pull(controller) {
      const length = Math.min(64 * 1024, end - offset);
      controller.enqueue(new Uint8Array(source, offset, length));
      offset += length;
      if (offset === end) controller.close();
    },
  });
}

async function scan(source, sha256, onProgress) {
  const { counts, add } = createTally();
  const reader = compressedStream(source)
    .pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  let bytes = 0;
  let step = 0;
  let tail = "";
  let header = true;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > EXPANDED) throw new Error();
      const lines = (tail + decoder.decode(value, { stream: true })).split("\n");
      tail = lines.pop();
      for (const line of lines) {
        if (header) {
          if (line !== HEADER) throw new Error();
          header = false;
        } else {
          add(line);
        }
      }
      const next = Math.floor((bytes / EXPANDED) * 48);
      if (next > step && next < 48) {
        step = next;
        onProgress((step + 2) / 50);
      }
    }
    // The pinned TSV ends in LF, so even a partial final row is an error.
    if (bytes !== EXPANDED || tail || decoder.decode() || counts.rows !== ROWS) {
      throw new Error();
    }
    return { ...counts, sha256 };
  } finally {
    await reader.cancel();
  }
}

/**
 * Verify the complete 2026-12-30 export before streaming the 28-month recount.
 * @param {Blob|ArrayBuffer} file Original ZIP. Passing a buffer transfers ownership.
 * @param {(fraction: number) => void} onProgress Synchronous progress callback.
 */
export async function recount(file, onProgress = () => {}) {
  try {
    // Own the bytes through hashing and inflation, including across callbacks.
    let bytes;
    if (file instanceof ArrayBuffer) {
      if (file.byteLength !== SIZE) throw new Error();
      bytes = structuredClone(file, { transfer: [file] });
    } else {
      const blob = Blob.prototype.slice.call(file);
      if (blob.size !== SIZE) throw new Error();
      bytes = await blob.arrayBuffer();
    }
    onProgress(0);
    const sha256 = await digest(bytes);
    if (sha256 !== SHA256) throw new ChecksumError("The ZIP’s SHA-256 does not match.");
    onProgress(0.04);
    const counts = await scan(bytes, sha256, onProgress);
    onProgress(1);
    return counts;
  } catch (error) {
    if (error instanceof ChecksumError) throw error;
    throw new Error("Could not verify the complete 2026-12-30 status history ZIP.");
  }
}
