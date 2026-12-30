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

const START = Date.UTC(2024, 8, 1);
const END = Date.UTC(2024, 9, 1);
const HELPFUL = "CURRENTLY_RATED_HELPFUL";

/** Accumulate one data line in the pinned column order, counting all rows. */
export function tallySeptember(counts, line) {
  counts.rows++;
  // Skip allocating the other columns for rows outside the creation month.
  const start = line.indexOf("\t", line.indexOf("\t") + 1) + 1;
  const created = Number(line.slice(start, line.indexOf("\t", start)));
  if (!(created >= START && created < END)) return;
  counts.total++;
  const fields = line.split("\t", 18);
  if (fields[4] !== HELPFUL) return;
  counts.firstHelpful++;
  if (fields[6] !== HELPFUL) return;
  counts.bothHelpful++;
  const first = Number(fields[3]);
  const changed = Number(fields[17]);
  if (!(first > 0 && changed > first)) return;
  counts.laterChange++;
  if (fields[8] === HELPFUL && Number(fields[7]) === first) counts.samePair++;
  if (changed - first <= 3_600_000) counts.withinHour++;
  if (changed - first >= 86_400_000) counts.atLeastDay++;
}

async function digest(buffer) {
  const hash = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

function compressedStream(source) {
  const end = OFFSET + COMPRESSED;
  if (source instanceof Blob) return source.slice(OFFSET, end).stream();
  // Bound each inflate input when reading from a transferred buffer.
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
  const counts = {
    rows: 0, total: 0, firstHelpful: 0, bothHelpful: 0, laterChange: 0,
    samePair: 0, withinHour: 0, atLeastDay: 0, sha256,
  };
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
          tallySeptember(counts, line);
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
    return counts;
  } finally {
    await reader.cancel();
  }
}

/**
 * Verify the complete 2026-12-30 export before streaming its September recount.
 * @param {Blob} file Original ZIP, not the extracted TSV.
 * @param {(fraction: number) => void} onProgress Synchronous progress callback.
 * @param {() => Promise<ArrayBuffer>} [readFallback] Document read for workers without Blob access.
 */
export async function recount(file, onProgress = () => {}, readFallback) {
  try {
    // Ignore File subclass overrides and scan only the source we hashed.
    const blob = Blob.prototype.slice.call(file);
    if (blob.size !== SIZE) throw new Error();
    onProgress(0);
    let transferred;
    const bytes = blob.arrayBuffer().catch(async error => {
      if (error.name !== "NotReadableError" || !readFallback) throw error;
      transferred = await readFallback();
      if (!(transferred instanceof ArrayBuffer) || transferred.byteLength !== SIZE) throw new Error();
      return transferred;
    });
    const sha256 = await digest(await bytes);
    if (sha256 !== SHA256) throw new Error();
    onProgress(0.04);
    const counts = await scan(transferred ?? blob, sha256, onProgress);
    onProgress(1);
    return counts;
  } catch {
    throw new Error("Could not verify the complete 2026-12-30 status history ZIP.");
  }
}
