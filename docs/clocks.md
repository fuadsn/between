# Three clocks, three answers

Consider notes whose first status other than Needs More Ratings (NMR) was
Helpful and whose current status is also Helpful. How many have a timestamp
**strictly later than first Helpful**?
The answer depends on which field you compare.

| Timestamp | All 28 creation months | September 2024 |
| --- | ---: | ---: |
| Latest non-NMR status | 0 | 0 |
| Most recent status change | 34,385 | 1,332 |
| Current score | 202,709 | 6,345 |

These are complete counts in the [pinned snapshot](data.md), not estimates.
Every matching note had the same first and latest non-NMR label **and time**.
Those pairs alone cannot distinguish the later changes. Every current score
was later than the last change. Counting later scores would therefore include
168,324 notes (5,013 in September) with no later change detected.

## Why the chart can switch clocks

All five required timestamps were valid 13-digit integers. Every matching row
satisfied `creation < first = latest ≤ last change < current score`.
There were no duplicate note IDs among the matching endpoints.

Because the two strict comparisons with first Helpful give **none** for
latest and **all** for current, the same answers hold in every subset.
For any UTC creation day or month from August 2024 through November 2026,
the chart can use `0`, `laterChange` and `bothHelpful`, respectively, from
the corresponding cohort bin. Only the middle count varies independently.
Recheck these equalities before using another snapshot.

The timestamps are observations. A departure through NMR and return to
Helpful is an [inference under updater and clock assumptions](invariants.md),
not an observed sequence. Two notes outside September had a last change
strictly after the recorded lock time and after first Helpful. This ordering
does not establish how the lock was enforced or whether a live lock allowed
a status change.

## Reproduce

From the project root, with Python 3.11+ and the local ZIP described in
[the cohort instructions](data.md):

```sh
python3 -B tools/inspect_times.py /path/to/history.zip | cmp - data/clocks.json
node --test tests/clocks.test.js
```

The independent scanner verifies the full ZIP’s SHA-256, streams all
3,701,126 rows and keeps a temporary set of matching IDs only to count
duplicates. It emits aggregates only. `cmp` is silent on a byte-for-byte match.

## One day apart

X’s [29 December 2026 export](https://ton.twimg.com/birdwatch-public-data/2026/12/29/noteStatusHistory/noteStatusHistory-00000.zip)
gives the same three counts in every month. To check whether changes cancelled
out, we joined the two sets of matching Helpful endpoints by exact `noteId`.
All 202,709 were present in both. The creation times matched, as did the
first and latest pairs, the last recorded label and the last-change time.

**Only the last-score clock moved**, on 100 notes, two from September 2024.
It was already later than first Helpful in each case. This directly illustrates
why the score clock alone cannot establish a change. No record in this join
shows a new return between the two captures.

These are repeated observations of the same group. The full files differ:
the older one has 3,696,652 rows, with 2,379,068 in the 28 creation months.
The main results use only 30 December. This check gives no information
about the stability of younger notes outside that window.

To repeat, keep both ZIPs outside the project. The optional comparison
verifies both full digests, retains matching rows in memory for the join
and prints counts only. The 29 December ZIP is 199,589,459 bytes,
SHA-256 `068a51d85fdc676fbdd556e505c2597df33cb5c733e040cbf4c1faa4c8b3a847`.

```sh
python3 -B tools/inspect_times.py /path/to/dec30.zip --earlier /path/to/dec29.zip
```

Expect `unchanged` 202609, `newerScoreOnly` 100, `septemberNewerScoreOnly` 2
and zeros for `earlierOnly`, `laterOnly` and `otherEdits`. The [SQL check](sql.md)
can also be run on each ZIP separately after verifying its digest.
