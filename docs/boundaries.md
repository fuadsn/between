# Where the inference stops

[The proof](invariants.md) assumes every score was saved in full, at its own
time. This check breaks those assumptions on made-up notes, using X's pinned
updater.

H is Helpful, R Needs More Ratings, N Not Helpful. F is the first H, C the last
change. The pairs are the first and latest status other than R, with times.

**C > F still meant a return. Matching pairs could hide an N.**

## Run

With `src` and `work` from
[Rebuild independently](updater.md#rebuild-independently):

```sh
"$work/env/bin/python" -B tools/boundaries.py "$src"
```

It verifies both upstream files and compares rows exactly. Expect ten PASS
lines. Any FAIL exits 1. Nothing is saved.

## What can hide

| These save the same row | Hidden |
| --- | --- |
| `HRH` and `HHH`, all at F | The return: C = F |
| `HNH` and `HHH` at F, each then `RH` | N, though C > F |
| `HRH` and an `HNH` whose N lacks `createdAtMillis_sn` | N, at distinct times |

Equal rows stay equal under the same later scores, so waiting reveals nothing.
Notes created before 19 May 2022 never update the pairs; none are in the
[counted months](data.md).

## Locks and new notes

With a stand-in trusted rule, locks began just past 14 days and moved none of
the [seven fields](updater.md). Handed an R after an H lock, the updater saves R.
Upstream chooses that status earlier, ending with `ScoringDriftGuard` then
`InsufficientExplanation`. Neither runs here, so this does not show that a
locked note can change.

A new note's first score sets C even if R, so C alone does not show a change.

## What this licenses

* **“It returned at least once”** when C > F. This held in all 3,456 five-score
  histories from H to H, mixing ties and missing creation times. C moves only on
  a change, so length does not matter.
* **“It was never N”** from matching pairs only if no other score shares F and
  no N skipped them. Ties after F are harmless.
* **Nothing about real notes.** None are read. In the pinned pipeline both
  creation times come from one table, so a missing one looks unreachable.

The first two assume one continuous history from this updater.
