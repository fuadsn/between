// Which extra field would settle the return count? Synthetic histories only.
// See docs/fields.md for the counterexamples and the limits of these counts.
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { compare, describe } from "../src/fields.js";
export { compare, describe };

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
