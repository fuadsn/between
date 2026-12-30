import { analyse, returns } from "../src/history.js";
import { compatible } from "../src/compatible.js";

const usage = "Usage: node tools/history.js [TRACE [OTHER]] [--json]";
const legend = "H = Helpful, N = Not Helpful, R = Needs More Ratings (NMR)";
const help = `${usage}
Use 1–9 letters per trace: ${legend}.
Each letter is one scoring instant, starting from R before instant 1.
With no traces, compare HHHRH and HRHRH. With one, explain its record.
Or: node tools/history.js --record '<JSON>' [--positions] [--json]
Supply the seven saved fields, with currentAt from 1 to 64. Example:
  '{"first":"H","firstAt":1,"latest":"H","latestAt":1,"current":"H","currentAt":5,"changedAt":5}'
--json  Include all matches for traces; for --record, report the exact total
        as a decimal string and give one example at each extreme.
--positions  For --record only: count H, N, R and returns at each step.
--help  Show this help.
Exit: 0 single or identical records, 1 differing records, 2 invalid or unresolved input.`;

function explain(trace) {
  const result = analyse(trace);
  return { trace, returns: returns(trace), matchCount: result.paths.length, ...result };
}

function printTable(histories, differences) {
  const row = (label, values) =>
    console.log(label.padEnd(18), values.map(v => String(v).padStart(10)).join("  "));
  console.log(legend);
  console.log("first/latest exclude R. Times are 1-based instants; -1 means no change.\n");
  row("Trace", histories.map(h => h.trace));
  row("Helpful returns", histories.map(h => h.returns));
  for (const key of Object.keys(histories[0].record)) {
    row(key, histories.map(h => h.record[key]));
  }
  if (differences) console.log("Differing fields:", differences.join(", ") || "none");

  console.log("\nMatching traces at the same scoring instants:");
  const groups = differences?.length ? histories : histories.slice(0, 1);
  for (const { trace, matchCount, minReturns, maxReturns, paths } of groups) {
    const label = groups.length === 1 ? "Record" : trace;
    const examples = paths.slice(0, 6).join(" ");
    console.log(`${label}: ${matchCount} matching, ${minReturns}..${maxReturns} Helpful returns`);
    console.log(examples + (matchCount > 6 ? " … (all with --json)" : ""));
  }
}

function invalid(message) {
  console.error(`${message}. See --help.\n${usage}`);
  process.exitCode = 2;
}

function solve(value, json, positions) {
  let record;
  try {
    record = JSON.parse(value);
  } catch {
    return invalid("Expected one JSON object after --record");
  }
  const result = compatible(record, { positions });
  if (!result) return invalid("Unresolved: invalid fields or no compatible history at these scoring instants");
  if (json) return console.log(JSON.stringify(result, (_, v) => typeof v === "bigint" ? String(v) : v));
  console.log(legend);
  console.log(`${result.total} matching at ${record.currentAt} scoring instants`);
  console.log(`Minimum Helpful returns: ${result.minReturns}  ${result.minExample}`);
  console.log(`Maximum Helpful returns: ${result.maxReturns}  ${result.maxExample}`);
  if (positions) {
    const width = Math.max(String(result.total).length, 7);
    const row = values => values.map((v, i) => String(v).padStart(i ? width : 4)).join("  ");
    console.log("\nMatching histories by step:");
    console.log(row(["Step", "H", "N", "R", "Returns"]));
    result.positions.forEach(({ H, N, R, returns }, i) => console.log(row([i + 1, H, N, R, returns])));
  }
}

function main(args) {
  if (args.length === 1 && args[0] === "--help") return console.log(help);
  const json = args.includes("--json");
  const positions = args.includes("--positions");
  const traces = args.filter(arg => arg !== "--json" && arg !== "--positions");
  if (traces[0] === "--record") {
    if (traces.length !== 2) return invalid("Expected one JSON object after --record");
    return solve(traces[1], json, positions);
  }
  if (positions) return invalid("--positions requires --record");
  const option = traces.find(arg => arg.startsWith("-"));
  if (option) return invalid(`Unexpected option: ${option}`);
  if (traces.length > 2) return invalid("Expected at most two traces");
  let histories;
  try {
    histories = (traces.length ? traces : ["HHHRH", "HRHRH"]).map(explain);
  } catch (error) {
    if (error instanceof TypeError || error instanceof RangeError) return invalid(error.message);
    throw error;
  }

  const [left, right] = histories;
  const differences = right
    ? Object.keys(left.record).filter(key => left.record[key] !== right.record[key])
    : null;
  if (json) console.log(JSON.stringify({ histories, differences }));
  else printTable(histories, differences);
  if (differences?.length) process.exitCode = 1;
}

main(process.argv.slice(2));
