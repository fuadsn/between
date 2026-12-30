# One more score, twice as many histories

At five scoring instants, `HHHRH` returns to Helpful once and `HRHRH`
returns twice. All seven fields agree. At 64 instants, one record fits
**2,305,843,009,213,693,952 histories**, with anywhere from 1 to 31 returns.

## What stays fixed

Choose `n` regularly spaced synthetic scoring instants, numbered 1 through `n`.
Use the [same updater model](updater.md) for every history: start in R
(Needs More Ratings), score at every instant, and keep the note unlocked.
For each `n`, hold this entire record fixed:

```js
{ first: "H", firstAt: 1, latest: "H", latestAt: 1,
  current: "H", currentAt: n, changedAt: n }
```

Only the final two timestamps advance when comparing different lengths.
These are counts of possible status strings under the model, not probabilities,
observed scoring schedules, or reconstructions of a real note.

## Why the count doubles

The first and last labels must be H. An N (Not Helpful) anywhere between
them would make the next H reset `latestAt` to a time after 1. R does not
reset it. Since the last score changed the label to H, the preceding label
must therefore be R. Conversely, every string starting with H, ending in RH,
and containing only H and R gives exactly this record. That leaves `n − 3`
independent binary choices, or **2^(n − 3)** histories.

## How many return exactly r times?

Every return needs a departure and a re-entry. Starting and ending in H
means exactly `2r` switches, the last one forced. Choose the other `2r − 1`
switches among the `n − 2` earlier gaps between scores. The starting H and
those gaps determine every label, so the count is **C(n − 2, 2r − 1)**.
The possible values of `r` run from 1 through `floor((n − 1) / 2)`.

To see an example, put every switch as late as possible: write `n − 2r`
copies of H, then `r` copies of RH. This is the first string alphabetically
for that return count. `family(n).distribution[r - 1]` gives its `example`
and exact `count` for integer `n` from 3 through 64 and valid `r`.
Changing `r` selects a different group without changing the record.

Run `node --test tests/count.test.js` to compare every group through nine
instants with exhaustive replay over all three labels, including N.
