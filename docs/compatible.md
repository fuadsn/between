# Count the histories behind any record

`HHNHHHHRR` returns to Helpful (H) once and `HHNHHRHRR` returns twice, yet both
save the same seven fields. So do fourteen other histories.
[`compatible(record)`](../src/compatible.js) finds this without listing them:

```js
compatible({ first: "H", firstAt: 1, latest: "H", latestAt: 4,
  current: "R", currentAt: 9, changedAt: 8 });
// { total: 16n, minReturns: 1, maxReturns: 2,
//   minExample: "HHNHHHHRR", maxExample: "HHNHHRHRR" }
```

Try the same calculation in a terminal with Node 22+. It works for any
synthetic record of 1–64 scoring instants, including the [doubling example](count.md).

```sh
node tools/history.js --record '{"first":"H","firstAt":1,"latest":"H","latestAt":4,"current":"R","currentAt":9,"changedAt":8}'
```

Add `--json` for a machine-readable result. The CLI serializes the total and
per-step counts as decimal strings to preserve integers above `Number.MAX_SAFE_INTEGER`.

## Which returns are certain?

```sh
node tools/history.js --record '{"first":"H","firstAt":1,"latest":"H","latestAt":1,"current":"H","currentAt":5,"changedAt":5}' --positions
```

| Step | H | N | R | Returns to H |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 4 | 0 | 0 | 0 |
| 2 | 2 | 0 | 2 | 0 |
| 3 | 2 | 0 | 2 | 1 |
| 4 | 0 | 0 | 4 | 0 |
| 5 | 4 | 0 | 0 | 4 |

[All four histories](https://fuadsn.github.io/between/#lab/HHHRH/HRHRH)
return at step 5. Two are Helpful at step 3, but only `HRHRH` returns then:
in `HHHRH`, Helpful simply continues. Each row counts the same four possibilities.
These counts assign no probability to a history.

## Input and output

Assume the [updater model](updater.md): a modern, unlocked note starts in R
(Needs More Ratings) and gets one final status at each instant from 1 through
`currentAt`. Pass exactly the seven fields above.

* `first` and `latest` are `"H"` or `"N"` (Not Helpful). `current` can also be
  `"R"`. Times are integers in that range.
* If the note never left R, both pairs are `null` and `changedAt` is −1.
  Neither appears without the other.
* `total` is an exact BigInt. A return is any entry into H after the first,
  wherever the history ends. Each example is the alphabetically first history
  at its bound. If the bounds differ, the two examples are a counterexample:
  same record, different returns.
* `compatible(record, { positions: true })` also returns `positions`, one
  `{ H, N, R, returns }` object per step, starting at index 0 for step 1.
  These are BigInts. `H + N + R` equals `total`; `returns` counts a subset of `H`.
* `null` means malformed **or** impossible. Nothing is coerced.

## How it counts

Later writes depend on two past labels: the current one and the latest non-R
one. That makes five states. Histories in the same state share every possible
ending, so work back from the last instant. For each state, add up the endings
after each next label and keep the fewest and most entries into H. At most
5 × 64 = 320 summaries replace 3^64 strings.

The record limits the next label:

* Before `firstAt`, only R. At `firstAt`, the label in `first`.
* At `latestAt`, the non-R label switches or first appears. Never later.
* At `changedAt`, the label changes. Never later.

Contradictory fields leave no route, hence `null`.

For per-step counts, keep each allowed transition and the number of endings
that follow it. A forward pass counts how many prefixes reach the transition.
Multiply these two counts to get the number of complete histories taking it.
For entries into H, only prefixes that have already seen H contribute a return.

## Check the sixteen by hand

H at 4 is a switch only if N came last before it, so instants 2–3 are HN, NN,
RN or NR. Another N would move `latestAt`, so 5–7 hold only H and R. The change
to R at 8 needs H at 7, leaving four choices for 5–6. 4 × 4 = 16.

## Why the schedule matters

Instants are step numbers. A real row has millisecond timestamps, and the
export omits the scores between them. Converting a row would invent that
schedule, so these are neither counts for a real note nor probabilities. In an
export, −1 is [unresolved](invariants.md), and a brand-new note's first score
[counts as a change](updater.md) even in R. The module reads no export, makes
no requests and hashes nothing.

## Reproduce

`node --test tests/compatible.test.js` replays all 1,979 records through nine
instants and checks that 29,863 impossible ones give `null`. It compares longer
ones with `family(n)` and a closed form. The [Python comparison](updater.md)
covers the same nine; beyond them, its rules are assumed.
