import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { groups, project, returns } from "../src/history.js";
import { readLink } from "../src/link.js";
import { additions, compare, describe, examples, table } from "../tools/fields.js";

const doc = readFileSync(new URL("../docs/fields.md", import.meta.url), "utf8");
const tool = fileURLToPath(new URL("../tools/fields.js", import.meta.url));
const all = length => [...groups(length).values()].flat();
const three = ({ before, secondLastAt, changes }) => ({ before, secondLastAt, changes });

test("nine-step counts are pinned, and the document prints the same table", () => {
  assert.deepEqual(additions.map(([, fields]) => Object.values(compare(9, fields))), [
    [737, 344, 18_010],
    [835, 394, 17_946],
    [1_661, 550, 17_406],
    [2_041, 424, 12_790],
    [3_815, 710, 11_688],
    [1_220, 0, 0],
  ]);
  assert.ok(doc.includes(`\n\n${table()}\n\n`));
  assert.equal(doc.match(/^\| ---/gm).length, 1);
});

test("the starting R is not a change, but leaving it is", () => {
  const none = { returns: 0, before: null, secondLastAt: -1, changes: 0, entries: 0, exits: 0 };
  const toH = { ...none, before: "R", changes: 1, entries: 1 };
  assert.deepEqual(describe("RRR"), none);
  assert.deepEqual(describe("H"), toH);
  assert.deepEqual(describe("RRH"), toH);
  assert.deepEqual(describe("RRHR"), { ...toH, before: "H", secondLastAt: 3, changes: 2, exits: 1 });
  assert.throws(() => describe("HX"), TypeError);
  assert.throws(() => describe("H".repeat(10)), RangeError);
});

test("fields read off runs match a step-by-step replay of all nine-step histories", () => {
  for (const trace of all(9)) {
    let [current, before, changedAt, secondLastAt] = ["R", null, -1, -1];
    let [changes, entries, exits] = [0, 0, 0];
    for (const [i, label] of [...trace].entries()) {
      if (label === current) continue;
      if (label === "H") entries++;
      if (current === "H") exits++;
      [before, secondLastAt, changedAt, current] = [current, changedAt, i + 1, label];
      changes++;
    }
    assert.deepEqual(describe(trace), { returns: returns(trace), before, secondLastAt, changes, entries, exits }, trace);
    assert.equal(changedAt, project(trace).changedAt, trace);
  }
});

test("two example sets defeat all three additions; only the change count separates the other", () => {
  const facts = examples.map(set => set.map(describe));
  for (const set of examples) for (const trace of set) assert.deepEqual(project(trace), project(set[0]));
  assert.deepEqual(facts.map(set => set.map(fact => fact.returns)), [[1, 2], [1, 2, 3], [0, 1]]);
  assert.deepEqual(facts[0].map(three), Array(2).fill({ before: "N", secondLastAt: 4, changes: 5 }));
  assert.deepEqual(facts[1].map(three), [3, 5, 7].map(changes => ({ before: "R", secondLastAt: 6, changes })));
  assert.deepEqual(facts[2].map(three), Array(2).fill({ before: "N", secondLastAt: 3, changes: 4 }));
});

test("the main pair still matches after any shared ending through nine steps", () => {
  const [a, b] = examples[0];
  for (const ending of [1, 2, 3, 4].flatMap(all)) {
    assert.deepEqual(project(a + ending), project(b + ending));
    assert.deepEqual(three(describe(a + ending)), three(describe(b + ending)));
    assert.equal(returns(b + ending) - returns(a + ending), 1);
  }
});

test("matching H pairs ending in H rule out N and give changes = 1 + 2 × returns", () => {
  let found = 0;
  for (let length = 1; length <= 9; length++) {
    for (const trace of all(length)) {
      const { first, firstAt, latestAt, current } = project(trace);
      if (first !== "H" || latestAt !== firstAt || current !== "H") continue;
      found++;
      assert.doesNotMatch(trace, /N/);
      assert.equal(describe(trace).changes, 1 + 2 * returns(trace), trace);
    }
  }
  assert.ok(found > 0);
});

test("entries give returns directly; exits do once the current label is known", () => {
  for (const trace of all(9)) {
    const { returns: count, entries, exits } = describe(trace);
    assert.equal(count, Math.max(0, entries - 1), trace);
    assert.equal(entries, exits + (project(trace).current === "H" ? 1 : 0), trace);
  }
  assert.deepEqual(compare(9, ["exits"]), compare(9, ["entries"]));
});

test("every example links to a lab comparison with one record and two return counts", () => {
  const links = [...doc.matchAll(/https:\/\/fuadsn\.github\.io\/between\/(#[^)\s]*)/g)].map(match => readLink(match[1]));
  assert.deepEqual(links.map(link => [link?.a, link?.b]).sort(),
    examples.flatMap(([first, ...others]) => others.map(other => [first, other])).sort());
});

test("the command prints the table and links, and rejects arguments", () => {
  const run = (...args) => spawnSync(process.execPath, [tool, ...args], { encoding: "utf8" });
  const ok = run();
  assert.equal(ok.status, 0, ok.stderr);
  assert.ok(ok.stdout.includes(table()));
  assert.match(ok.stdout, /#lab\/HNRNH\/HRHNH$/m);
  const bad = run("--length=10");
  assert.equal(bad.status, 2);
  assert.equal(bad.stdout, "");
  assert.match(bad.stderr, /^Usage:/);
});
