const MAX_LENGTH = 64;
const FIELDS = ["first", "firstAt", "latest", "latestAt", "current", "currentAt", "changedAt"];

// All of the past that later writes depend on: the current label, then the
// latest non-R label ("-" for none). A current H or N is always the latest.
const STATES = ["R-", "RH", "RN", "HH", "NN"];

// A clock keeps its last event: one at that instant, none after it. -1 is never.
const keeps = (clock, instant, event) =>
  instant === clock ? event : instant < clock || !event;

// A complete history crosses one edge per instant. For each edge, every
// prefix reaching it can be followed by every suffix counted behind it.
function byStep(layers) {
  let prefixes = { "R-": { total: 1n, withH: 0n } };
  return layers.map(edges => {
    const counts = { H: 0n, N: 0n, R: 0n, returns: 0n };
    const later = {};
    for (const { from, to, suffixes } of edges) {
      const prior = prefixes[from];
      if (!prior) continue;
      const label = to[0];
      counts[label] += prior.total * suffixes;
      if (label === "H" && from[0] !== "H") counts.returns += prior.withH * suffixes;
      const next = (later[to] ??= { total: 0n, withH: 0n });
      next.total += prior.total;
      next.withH += label === "H" ? prior.total : prior.withH;
    }
    prefixes = later;
    return counts;
  });
}

/**
 * Summarise every H/N/R history that saves exactly this seven-field record,
 * scored once at each instant 1…currentAt (at most 64) and starting in R.
 * @param {{first: "H"|"N"|null, firstAt: number|null, latest: "H"|"N"|null,
 *   latestAt: number|null, current: "H"|"N"|"R", currentAt: number, changedAt: number}} record
 * @param {{positions?: boolean}} options Include exact status and return counts at every step.
 * @returns {{total: bigint, minReturns: number, maxReturns: number, minExample: string,
 *   maxExample: string, positions?: {H: bigint, N: bigint, R: bigint, returns: bigint}[]} | null} Exact count and bounds, each
 *   bound with its alphabetically first history. Null if malformed or impossible.
 */
export function compatible(record, { positions = false } = {}) {
  if (!record || typeof record !== "object" || Array.isArray(record) ||
      Reflect.ownKeys(record).length !== FIELDS.length ||
      !FIELDS.every(key => Object.hasOwn(record, key))) return null;
  const { first, firstAt, latest, latestAt, current, currentAt, changedAt } = record;
  const isTime = (value) => Number.isInteger(value) && value >= 1 && value <= currentAt;
  const isPair = (label, time) =>
    label === null ? time === null : (label === "H" || label === "N") && isTime(time);

  // Types and ranges only. Fields that contradict each other fit no history.
  if (
    !isTime(currentAt) || currentAt > MAX_LENGTH ||
    !isPair(first, firstAt) || !isPair(latest, latestAt) ||
    !["H", "N", "R"].includes(current) ||
    !(changedAt === -1 || isTime(changedAt))
  ) return null;

  // Work back from the end: endings[state] sums every way to finish from there.
  let endings = {
    [current + (latest ?? "-")]: { total: 1n, min: 0, max: 0, minExample: "", maxExample: "" },
  };
  const layers = positions ? Array.from({ length: currentAt }, () => []) : null;
  for (let instant = currentAt; instant >= 1; instant--) {
    const earlier = {};
    for (const state of STATES) {
      const [now, seen] = state;
      for (const next of "HNR") {
        // Only R fits before the first non-R label, which must arrive at firstAt.
        if (seen === "-" && next !== (instant === firstAt ? first : "R")) continue;
        const flips = next !== "R" && next !== seen;
        if (!keeps(latestAt ?? -1, instant, flips)) continue;
        if (!keeps(changedAt, instant, next !== now)) continue;
        const to = next + (flips ? next : seen);
        const rest = endings[to];
        if (!rest) continue;
        if (layers) layers[instant - 1].push({ from: state, to, suffixes: rest.total });

        // Bound the entries into H. Trying labels in alphabetical order and
        // comparing strictly keeps the alphabetically first example of each.
        const entry = next === "H" && now !== "H" ? 1 : 0;
        const sum = (earlier[state] ??= { total: 0n, min: Infinity, max: -Infinity });
        sum.total += rest.total;
        if (rest.min + entry < sum.min) {
          sum.min = rest.min + entry;
          sum.minExample = next + rest.minExample;
        }
        if (rest.max + entry > sum.max) {
          sum.max = rest.max + entry;
          sum.maxExample = next + rest.maxExample;
        }
      }
    }
    endings = earlier;
  }

  const all = endings["R-"];
  if (!all) return null;
  // The first entry into H is not a return. Either every history of a record
  // contains H or none does, so subtracting it cannot change the examples.
  const result = {
    total: all.total,
    minReturns: Math.max(0, all.min - 1),
    maxReturns: Math.max(0, all.max - 1),
    minExample: all.minExample,
    maxExample: all.maxExample,
  };
  if (layers) result.positions = byStep(layers);
  return result;
}
