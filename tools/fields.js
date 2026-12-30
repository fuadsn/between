// Which extra field would settle the return count? Synthetic histories only.
// See docs/fields.md for the counterexamples and the limits of these counts.
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { groups, returns } from "../src/history.js";

const LAB = "https://fuadsn.github.io/between/#lab";

/** What is saved beside the seven fields in each row of the comparison. */
export const additions = [
  ["Seven fields only", []],
  ["+ label before the last change", ["before"]],
  ["+ time of the second-last change", ["secondLastAt"]],
  ["+ number of changes", ["changes"]],
  ["+ all three", ["before", "secondLastAt", "changes"]],
  ["+ entries into H", ["entries"]],
];

/** Histories in each set share all seven fields but not a return count. */
export const examples = [
  ["HNRNH", "HRHNH"],
  ["HHHHHRH", "HHHRHRH", "HRHRHRH"],
  ["NRNH", "NHNH"],
];

/**
 * Read the candidate fields off a trace. The note holds R before instant 1, so
 * that R opens the first run: leaving it is a change, but holding it is not.
 * @param {string} trace One final status per instant (H, N or R).
 */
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

/** Group every history of this length by its saved row, then find rows with several return counts. */
export function compare(length, fields) {
  const rows = new Map();
  for (const [record, traces] of groups(length)) {
    for (const trace of traces) {
      const seen = describe(trace);
      const key = JSON.stringify([record, ...fields.map(field => seen[field])]);
      if (!rows.has(key)) rows.set(key, { histories: 0, returns: new Set() });
      const row = rows.get(key);
      row.histories++;
      row.returns.add(seen.returns);
    }
  }
  const ambiguous = [...rows.values()].filter(row => row.returns.size > 1);
  return {
    distinct: rows.size,
    ambiguous: ambiguous.length,
    histories: ambiguous.reduce((sum, row) => sum + row.histories, 0),
  };
}

/** The Markdown table in docs/fields.md. */
export function table(length = 9) {
  const number = value => value.toLocaleString("en-US");
  return [
    "| Saved | Distinct rows | Ambiguous rows | Histories in them |",
    "| --- | ---: | ---: | ---: |",
    ...additions.map(([name, fields]) =>
      `| ${[name, ...Object.values(compare(length, fields)).map(number)].join(" | ")} |`),
  ].join("\n");
}

function main(args) {
  if (args.length) {
    console.error("Usage: node tools/fields.js (takes no arguments)");
    process.exitCode = 2;
    return;
  }
  console.log(`All ${(3 ** 9).toLocaleString("en-US")} synthetic nine-step histories, not observed notes:\n\n${table()}`);
  for (const [first, ...others] of examples) {
    console.log("\nSame seven fields:");
    for (const trace of [first, ...others]) console.log(`  ${trace}`, JSON.stringify(describe(trace)));
    for (const other of others) console.log(`  ${LAB}/${first}/${other}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main(process.argv.slice(2));
}
