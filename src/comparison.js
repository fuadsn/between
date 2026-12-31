import { project, returnSteps } from "./history.js";

// The on-screen comparison and the downloaded illustration use the same record.
export const status = { H: "Helpful", R: "Needs More Ratings", N: "Not Helpful" };
export const labels = {
  first: "First decision", firstAt: "First decision at",
  latest: "Latest decision", latestAt: "Latest decision at",
  current: "Last recorded status", currentAt: "Last scored at", changedAt: "Last change at",
};
export const trips = n => `${n} ${n === 1 ? "return" : "returns"}`;
export const fieldValue = v => v === null || v === -1 ? "—" : status[v] || `Step ${v}`;
const words = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven"];

/** Geometry shared by the editable SVG and the PNG. Start in Needs More Ratings. */
export function traceSegments(trace, returnsAt) {
  let helpful = false;
  return [...trace].map((to, i) => {
    const from = trace[i - 1] ?? "R";
    const kind = to === "H" ? (returnsAt.includes(i + 1) ? "back" : "on") : (helpful ? "out" : "before");
    helpful ||= to === "H";
    return {
      to, kind,
      x0: i ? i - .5 : 0, midpoint: i || .25, x1: i + .5,
      y0: "HRN".indexOf(from) + .5, y1: "HRN".indexOf(to) + .5,
    };
  });
}

export function compareHistories(a, b) {
  const first = project(a), second = project(b);
  if (a.length !== b.length) throw new RangeError("Expected histories of the same length");
  const changed = Object.keys(labels).filter(key => first[key] !== second[key]);
  const steps = [returnSteps(a), returnSteps(b)];
  const [ra, rb] = steps.map(list => list.length);
  const n = changed.length;
  const verdict = n ? `${words[n]} ${n === 1 ? "field differs" : "fields differ"}.` : "All seven fields match.";
  let head, detail;
  if (n) {
    head = ["Two histories,", `${words[n].toLowerCase()} ${n === 1 ? "field" : "fields"} apart.`];
    const key = changed[0];
    detail = n === 1
      ? `${labels[key]}: ${fieldValue(first[key])} in A, ${fieldValue(second[key])} in B.`
      : "The marked fields distinguish these histories.";
    if (a === "HHHRH" && b === "HNHRH") {
      detail = "In B, N briefly replaces H. The return at step 3 resets the time of the latest decision.";
    }
  } else if (a === b) {
    head = ["One history,", "told twice."];
    detail = "The histories are identical.";
  } else if (ra === rb) {
    head = ["Two histories,", "one record."];
    detail = `Different histories with the same number of returns: ${ra}.`;
  } else {
    head = [`${trips(ra)} or ${rb}?`, "The fields can’t say."];
    detail = `A shows ${trips(ra)} and B shows ${trips(rb)}. These seven fields can’t distinguish them.`;
  }
  return { first, second, changed, steps, head, verdict, detail };
}
