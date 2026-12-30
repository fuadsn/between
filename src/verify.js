import oracle from "../data/oracle.json" with { type: "json" };
import { project } from "./history.js";

const lengths = Array.from({ length: 9 }, (_, i) => i + 1);
const total = lengths.reduce((sum, length) => sum + 3 ** length, 0);

/** Reproduce the Python fixture's HRN product order and newline-delimited JSON. */
async function digestLength(length, count, signal) {
  const lines = [];
  for (let i = 0; i < count; i++) {
    if (i && i % 512 === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      signal?.throwIfAborted();
    }
    const digits = i.toString(3).padStart(length, "0");
    const trace = digits.replace(/\d/g, (digit) => "HRN"[digit]);
    lines.push(JSON.stringify([trace, project(trace)]) + "\n");
  }
  const bytes = new TextEncoder().encode(lines.join(""));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Compare every projection through length nine with the pinned Python digests.
 * @param {(progress: {length: number, tested: number, total: number, matched: boolean}) => void} [onProgress] Cumulative results after each length.
 * @param {AbortSignal} [signal] Reject with the abort reason if cancelled.
 */
export async function verifyHistory(onProgress = () => {}, signal) {
  signal?.throwIfAborted();
  if (!globalThis.crypto?.subtle?.digest) {
    throw new Error("Verification requires Web Crypto in a secure context.");
  }

  const rows = [];
  let tested = 0;
  let matched = true;
  for (const length of lengths) {
    const count = 3 ** length;
    const digest = await digestLength(length, count, signal);
    signal?.throwIfAborted();
    const expected = oracle.sha256ByLength[length];
    const row = { length, count, digest, expected, matched: digest === expected };
    rows.push(row);
    tested += count;
    matched &&= row.matched;
    onProgress({ length, tested, total, matched });
    signal?.throwIfAborted();
  }
  return { tested, total, matched, revision: oracle.revision, rows };
}
