// A separate thought experiment. None of these extra fields enter project()
// or the recount of X's archive. The CLI and the page group the same histories.
import { analyse, groups, returns } from "./history.js";
import { status, trips } from "./comparison.js";

export const variants = {
  none: { label: "No extra fields", keys: [] },
  label: { label: "Status before the last change", keys: ["before"] },
  time: { label: "Time of the second-last change", keys: ["secondLastAt"] },
  changes: { label: "Number of status changes", keys: ["changes"] },
  three: { label: "All three together", keys: ["before", "secondLastAt", "changes"] },
  entries: { label: "Entries into Helpful", keys: ["entries"] },
};

// Four more scores follow the final change in both examples.
export const example = ["HNRNHHHHH", "HRHNHHHHH"];

const explanations = {
  none: "The seven fields agree. Both records show Helpful at step 1 and a last change at step 5. Only B returned at step 3.",
  label: "Both histories came back from Not Helpful at step 5. The previous label misses B’s earlier return at step 3.",
  time: "Both switched at steps 4 and 5. Keeping the time of one more switch still misses B’s return at step 3.",
  changes: "Both switch five times. After the first Helpful, A spends four switches on one trip away. B uses them for two trips.",
  three: "Both switch five times, change at step 4 and return from Not Helpful at step 5. All ten fields match. B also returned at step 3.",
  entries: "A enters Helpful twice. B enters three times. After the first entry, every new entry is a return. A history without any entries has no returns.",
};

/** The initial R opens a run. Holding it is not a change; leaving it is. */
export function describe(trace) {
  const count = returns(trace); // Also rejects an invalid trace.
  const runs = Array.from(`R${trace}`.matchAll(/(.)\1*/g), run => ({ label: run[1], at: run.index }));
  const isH = run => run.label === "H";
  return {
    returns: count,
    before: runs.at(-2)?.label ?? null,
    secondLastAt: runs.length > 2 ? runs.at(-2).at : -1,
    changes: runs.length - 1,
    entries: runs.filter(isH).length,
    exits: runs.slice(0, -1).filter(isH).length,
  };
}

/** Subdivide each seven-field record by the extra values. Count the histories
 * in a row if they disagree on how often the note returned to Helpful. */
export function compare(length, keys, unresolved) {
  let distinct = 0, ambiguous = 0, histories = 0;
  for (const paths of groups(length).values()) {
    const rows = new Map();
    for (const trace of paths) {
      const seen = describe(trace);
      const key = keys.map(k => seen[k]).join(",");
      if (!rows.has(key)) rows.set(key, { paths: [], first: seen.returns, differs: false });
      const row = rows.get(key);
      row.paths.push(trace);
      row.differs ||= seen.returns !== row.first;
    }
    distinct += rows.size;
    for (const row of rows.values()) {
      if (!row.differs) continue;
      ambiguous++;
      histories += row.paths.length;
      if (unresolved) for (const path of row.paths) unresolved(path);
    }
  }
  return { distinct, ambiguous, histories };
}

// Keep every dot in the same place as the reader changes the experiment.
// The last score picks a square. The preceding eight scores pick a row and
// column, four ternary digits apiece, in the order H, R, N.
const alphabet = "HRN";
export const side = 3 ** 4;
export const perEnding = side * side;
export const total = perEnding * 3;

export function dotIndex(trace) {
  if (typeof trace !== "string" || !/^[HRN]{9}$/.test(trace)) throw new RangeError("Expected nine scores");
  let x = 0, y = 0;
  for (let i = 0; i < 8; i += 2) {
    x = 3 * x + alphabet.indexOf(trace[i]);
    y = 3 * y + alphabet.indexOf(trace[i + 1]);
  }
  return alphabet.indexOf(trace[8]) * perEnding + y * side + x;
}

export function traceAt(index) {
  if (!Number.isInteger(index) || index < 0 || index >= total) throw new RangeError("Unknown history");
  let x = index % side, y = Math.floor(index / side) % side;
  let trace = alphabet[Math.floor(index / perEnding)];
  for (let i = 0; i < 4; i++) {
    trace = alphabet[x % 3] + alphabet[y % 3] + trace;
    x = Math.floor(x / 3);
    y = Math.floor(y / 3);
  }
  return trace;
}

/** One bit of information per invented history: is the return count open? */
export function experiment(field) {
  if (!Object.hasOwn(variants, field)) throw new RangeError("Unknown field experiment");
  const { keys, label } = variants[field];
  const plots = Object.fromEntries([...alphabet].map(key => [key, { count: 0, marks: new Uint8Array(perEnding) }]));
  const counts = compare(9, keys, trace => {
    const plot = plots[trace[8]];
    plot.count++;
    plot.marks[dotIndex(trace) % perEnding] = 1;
  });
  return { ...counts, field, label, plots };
}

// When an extra field rules out B, name the first value that separates it
// from A. With no second-last change, the updater's sentinel reads as “none”.
function distinction(key, a, b) {
  const label = {
    before: "Previous status", secondLastAt: "Second-last change",
    changes: "Changes", entries: "Entries into Helpful",
  }[key];
  const value = n => n === null || n === -1 ? "none" : status[n] ?? (key === "secondLastAt" ? `step ${n}` : n);
  return `${label}: ${value(a[key])} in A, ${value(b[key])} in B.`;
}

/** For a single dot show a counterexample, or explain what rules it out.
 * The two histories always agree on the original seven fields. */
export function inspect(field, a = example[0]) {
  if (!Object.hasOwn(variants, field)) throw new RangeError("Unknown field experiment");
  const index = dotIndex(a);
  const { keys } = variants[field];
  const count = { 7: "seven", 8: "eight", 10: "ten" }[7 + keys.length];
  const first = describe(a);
  // A single seven-field row can contain over a thousand histories. Group
  // the matches as we check the extra fields; retain one example per count.
  const byCount = [];
  let fits = 0, counterexample, excluded;
  for (const path of analyse(a).paths) {
    const other = keys.length ? describe(path) : { returns: returns(path) };
    const n = other.returns;
    if (!keys.every(key => first[key] === other[key])) {
      if (n !== first.returns) excluded ??= path;
      continue;
    }
    fits++;
    if (n !== first.returns) counterexample ??= path;
    const group = byCount[n] ??= { returns: n, count: 0, example: path };
    group.count++;
    // Prefer a second history to compare with A when one is available.
    if (group.example === a) group.example = path;
  }
  const distribution = byCount.filter(Boolean);
  const result = { index, a, fits, distribution, open: !!counterexample };
  if (a === example[0]) return { ...result, b: example[1], detail: explanations[field] };
  if (field === "three" && a === "HNRNRNRNH") {
    return { ...result, b: "HNHNHNHNH",
      detail: "All ten fields match. Both switch at every score. A returns only at step 9. B returns at steps 3, 5, 7 and 9." };
  }

  const fit = fits === 1 ? "Only A fits" : `${fits.toLocaleString("en-US")} histories fit`;
  const summary = `${fit} all ${count} fields.`;
  if (counterexample) {
    const evidence = {
      none: "A and B agree on every saved value, yet their return counts differ.",
      label: `Both last switched from ${status[first.before]}.`,
      time: `Both made their second-last switch at step ${first.secondLastAt}.`,
      changes: `Both switched ${first.changes} times.`,
      three: `Both switched ${first.changes} times. The second-last switch was at step ${first.secondLastAt}, the last from ${status[first.before]}.`,
    };
    return { ...result, b: counterexample, detail: `${summary} ${evidence[field]}` };
  }
  // If the original seven fields were ambiguous, show a history that the
  // extra information excludes. Otherwise show a second valid match, if any.
  const b = excluded ?? (fits > 1 ? distribution[0].example : undefined);
  if (!b) return { ...result, detail: `${summary} On this nine-step schedule, the saved values fix every score.` };
  if (!excluded) return { ...result, b, detail: `${summary} Every match has ${trips(first.returns)}, including A and B.` };
  const second = describe(b);
  const key = keys.find(key => first[key] !== second[key]);
  const proof = distinction(key, first, second);
  const resolved = fits === 1 ? "" : ` Each has ${trips(first.returns)}.`;
  return { ...result, b, detail: `${summary}${resolved} B matches the original seven. ${proof}` };
}
