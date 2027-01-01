import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { groups, project, returns } from "../src/history.js";
import { readLink, writeLink } from "../src/link.js";
import { dotIndex, example, experiment, inspect, perEnding, side, total, traceAt, variants } from "../src/fields.js";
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

test("each dot represents one history and keeps its place and canonical link across all six choices", () => {
  assert.equal(side, 81);
  assert.equal(perEnding, 6_561);
  assert.equal(total, 19_683);
  const fields = Object.keys(variants);
  assert.deepEqual(fields, ["none", "label", "time", "changes", "three", "entries"]);
  assert.deepEqual(Object.values(variants).map(v => v.keys), additions.map(([, keys]) => keys));
  const positions = new Set();
  for (const trace of all(9)) {
    const i = dotIndex(trace);
    assert.equal(traceAt(i), trace);
    assert.equal("HRN"[Math.floor(i / perEnding)], trace[8]);
    assert.equal(positions.has(i), false);
    positions.add(i);
    for (const field of fields) {
      const state = { section: "extra", field, trace };
      const hash = writeLink(state);
      assert.equal(hash, `#extra/${field}` + (trace === example[0] ? "" : `/${trace}`));
      const target = readLink(hash);
      assert.equal(target.field, field);
      assert.equal(target.trace ?? example[0], trace);
    }
  }
  assert.equal(positions.size, total);
  assert.equal(traceAt(0), "HHHHHHHHH");
  assert.equal(traceAt(1), "HHHHHHRHH");
  assert.equal(traceAt(81), "HHHHHHHRH");
  assert.equal(traceAt(total - 1), "NNNNNNNNN");
  for (const invalid of [-1, 19_683, 4.5, "1", null]) assert.throws(() => traceAt(invalid), RangeError);
  for (const invalid of ["", "HRH", "HHHHHHHHX", null]) assert.throws(() => dotIndex(invalid), RangeError);
  for (const field of ["unknown", "constructor"]) {
    assert.throws(() => experiment(field), RangeError);
    assert.throws(() => inspect(field), RangeError);
  }
});

test("the six maps agree dot by dot with an independent grouping of the saved values", () => {
  // Group on the entire augmented row in one pass, independently of compare().
  const histories = all(9).map(trace => ({ trace, record: project(trace), facts: describe(trace) }));
  for (const [field, { keys }] of Object.entries(variants)) {
    const result = experiment(field);
    const rows = new Map();
    for (const { trace, record, facts } of histories) {
      const key = JSON.stringify([record, ...keys.map(k => facts[k])]);
      if (!rows.has(key)) rows.set(key, { paths: [], counts: new Set() });
      rows.get(key).paths.push(trace);
      rows.get(key).counts.add(facts.returns);
    }
    assert.equal(result.distinct, rows.size);
    const ends = { H: 0, R: 0, N: 0 };
    let ambiguous = 0;
    for (const { paths, counts } of rows.values()) {
      const open = counts.size > 1;
      if (open) ambiguous++;
      const split = Map.groupBy(paths, returns);
      for (const trace of paths) {
        const end = trace[8];
        if (open) ends[end]++;
        const i = dotIndex(trace);
        assert.equal(result.plots[end].marks[i % perEnding], Number(open), `${field}: ${trace}`);
        // Exercise the inspector across the square, including all four corners.
        if (i % 127 && ![0, 80, 6480, 6560].includes(i % perEnding)) continue;
        const choice = inspect(field, trace);
        assert.equal(choice.index, i);
        assert.equal(choice.fits, paths.length);
        assert.equal(choice.open, open);
        assert.doesNotMatch(choice.detail, /undefined|null|step -1/);
        assert.deepEqual(choice.distribution.map(d => [d.returns, d.count]),
          [...split].sort(([a], [b]) => a - b).map(([n, set]) => [n, set.length]));
        for (const group of choice.distribution) {
          assert.ok(split.get(group.returns).includes(group.example));
          if (group.count > 1) assert.notEqual(group.example, trace);
          if (paths.length > 1) {
            const second = group.example === trace ? choice.b : trace;
            assert.ok(paths.includes(second));
            assert.notEqual(group.example, second);
          }
        }
        const { a, b } = choice;
        assert.equal(a, trace);
        if (b) {
          assert.notEqual(a, b);
          assert.deepEqual(project(a), project(b));
          assert.equal(paths.includes(b) && returns(a) !== returns(b), open);
        } else assert.equal(paths.length, 1);
      }
    }
    assert.equal(result.ambiguous, ambiguous);
    assert.deepEqual(Object.values(result.plots).map(p => p.count), Object.values(ends));
    assert.equal(result.histories, ends.H + ends.R + ends.N);
  }
});

test("one ten-field record admits every positive return count possible in nine scores", () => {
  const choice = inspect("three", "HNRNRNRNH");
  assert.equal(choice.fits, 43);
  assert.deepEqual(choice.distribution, [
    { returns: 1, count: 1, example: "HNRNRNRNH" },
    { returns: 2, count: 10, example: "HNHNRNRNH" },
    { returns: 3, count: 24, example: "HNHNHNRNH" },
    { returns: 4, count: 8, example: "HNHNHNHNH" },
  ]);
  assert.equal(choice.b, choice.distribution.at(-1).example);
  assert.deepEqual(project(choice.a), {
    first: "H", firstAt: 1, latest: "H", latestAt: 9, current: "H", currentAt: 9, changedAt: 9,
  });
  for (const { example, returns: n } of choice.distribution) {
    assert.deepEqual(project(example), project(choice.a));
    assert.deepEqual(three(describe(example)), { before: "N", secondLastAt: 8, changes: 9 });
    assert.equal(returns(example), n);
  }
  const zero = inspect("three", "NRNRNRNNH");
  assert.deepEqual(zero.distribution.map(d => [d.returns, d.count]), [[0, 1], [1, 5], [2, 12], [3, 4]]);
});

test("the starting pair agrees even on all three additions, but the entry counter separates it", () => {
  const [a, b] = example;
  assert.deepEqual(project(a), project(b));
  assert.deepEqual([a, b].map(returns), [1, 2]);
  assert.deepEqual([a, b].map(describe).map(three), Array(2).fill({ before: "N", secondLastAt: 4, changes: 5 }));
  assert.deepEqual([a, b].map(trace => describe(trace).entries), [2, 3]);
  for (const field of Object.keys(variants)) {
    const sample = inspect(field);
    assert.deepEqual([sample.a, sample.b], example);
    assert.equal(sample.open, field !== "entries");
  }
  assert.equal(inspect("three").fits, 3);
  assert.match(inspect("changes", "HHHHHHHRH").detail, /7 histories.*Each has 1 return.*Changes: 3 in A, 5 in B/);
  assert.match(inspect("none", "HHNHHHHHH").detail, /Every match has 1 return/);
  assert.equal(inspect("none", "RRRRRRRRR").b, undefined);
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

test("the document links to the exact lab comparisons and field experiments", () => {
  const hashes = new Set([...doc.matchAll(/https:\/\/fuadsn\.github\.io\/between\/(#[^)\s]*)/g)].map(match => match[1]));
  const links = [...hashes].map(hash => {
    const link = readLink(hash);
    assert.ok(link && ["lab", "extra"].includes(link.section), hash);
    assert.equal(writeLink(link), hash);
    return link;
  });
  assert.deepEqual(links.filter(link => link.section === "lab").map(link => [link.a, link.b]).sort(),
    examples.flatMap(([first, ...others]) => others.map(other => [first, other])).sort());
  assert.deepEqual(links.filter(link => link.section === "extra").map(link => writeLink(link)).sort(), [
    "#extra/changes/HHHHHHHRH", "#extra/entries", "#extra/none", "#extra/none/HHHHHHHRH", "#extra/three/HNRNRNRNH",
  ]);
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
