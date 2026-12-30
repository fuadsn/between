// Independent seven-field model of X Corp.'s Community Notes status updater.
// See docs/updater.md for the source revision and the bounds of the comparison.
const MAX_LENGTH = 9;
const indexes = new Map();

function checkLength(length) {
  if (!Number.isInteger(length) || length < 1 || length > MAX_LENGTH) {
    throw new RangeError(`Expected 1–${MAX_LENGTH} scoring instants`);
  }
}

function checkTrace(trace) {
  if (typeof trace !== "string") throw new TypeError("Expected a trace string");
  checkLength(trace.length);
  if (/[^HNR]/.test(trace)) throw new TypeError("Expected only H, N or R");
}

/**
 * Replay the seven status fields of _update_single_note_status_history for
 * a modern, unlocked note scored at every instant, starting in NMR (R).
 * @param {string} trace One final status per instant (H, N or R).
 */
export function project(trace) {
  checkTrace(trace);
  let first = null;
  let firstAt = null;
  let latest = null;
  let latestAt = null;
  let current = "R";
  let changedAt = -1;

  for (let i = 0; i < trace.length; i++) {
    const status = trace[i];
    if (status !== current) changedAt = i + 1;
    current = status;

    // R affects changedAt but never interrupts a run of the same non-R label.
    if (status !== "R" && status !== latest) {
      first ??= status;
      firstAt ??= i + 1;
      latest = status;
      latestAt = i + 1;
    }
  }

  return { first, firstAt, latest, latestAt, current, currentAt: trace.length, changedAt };
}

/** One-based starts of Helpful runs after the first, even if the trace ends elsewhere. */
export function returnSteps(trace) {
  checkTrace(trace);
  return Array.from(trace.matchAll(/H+/g), run => run.index + 1).slice(1);
}

export function returns(trace) {
  return returnSteps(trace).length;
}

// Lexical traversal visits each path once. Across all lengths the private
// indexes hold at most 3 + 3² + … + 3⁹ = 29,523 synthetic paths.
function indexFor(length) {
  checkLength(length);
  if (indexes.has(length)) return indexes.get(length);

  const index = new Map();
  function visit(trace) {
    if (trace.length < length) {
      for (const status of "HNR") visit(trace + status);
      return;
    }
    const key = JSON.stringify(project(trace));
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(trace);
  }
  visit("");
  indexes.set(length, index);
  return index;
}

/** @returns {Map<string, string[]>} Independent groups keyed by serialized record. */
export function groups(length) {
  const result = new Map();
  for (const [key, paths] of indexFor(length)) result.set(key, paths.slice());
  return result;
}

/** Find all compatible histories and exact return bounds at these fixed instants. */
export function analyse(trace) {
  const record = project(trace);
  const paths = indexFor(trace.length).get(JSON.stringify(record)).slice();
  const counts = paths.map(returns);
  return {
    record,
    paths,
    minReturns: Math.min(...counts),
    maxReturns: Math.max(...counts),
  };
}
