# Check the seven saved fields

`node --test tests/oracle.test.js` compares `project(trace)` with the
[Python fixture](../data/oracle.json) for **29,523 traces**: every string the
history lab accepts, of length 1 through 9 over Helpful (H), Needs More
Ratings (R) and Not Helpful (N).
This checks **status bookkeeping**, not how ratings produce a final status.

| Final statuses | First non-R | Latest non-R | Current | Last change |
| --- | --- | --- | --- | --- |
| HHH | H at 1 | H at 1 | H at 3 | 1 |
| HRH | H at 1 | H at 1 | H at 3 | 3 |
| HNH | H at 1 | H at 3 | H at 3 | 3 |
| HHHRH | H at 1 | H at 1 | H at 5 | 5 |
| HRHRH | H at 1 | H at 1 | H at 5 | 5 |
| HNHRH | H at 1 | H at 3 | H at 5 | 5 |
| HHHRHH | H at 1 | H at 1 | H at 6 | 5 |
| HRHRHH | H at 1 | H at 1 | H at 6 | 5 |

R changes the current status but leaves the latest non-R pair alone. N
replaces H in that pair, so the next H writes it again. The generator also
compares the **entire synthetic merged rows**, exact to the millisecond:

* HHH and HRH differ only in `timestampMillisOfMostRecentStatusChange`.
* HRH and HNH differ only in `timestampMillisOfLatestNonNMRStatus`.
  So do HRHRH and HNHRH.
* HHHRH and HRHRH match, with one return and two. So do HHHRHH and HRHRHH.

In the six-step pair the last score only repeats H, so it comes after the
last change. Every later change counted in the [pinned snapshot](clocks.md)
has that order; the five-step pair puts both at step 5. Other model inputs
were held missing, not reconstructed.

## Rebuild independently

From the Between root, supply a local directory containing
[note_status_history.py](https://github.com/twitter/communitynotes/blob/2fd4b7f37488c465577aada358382dd04d79fcbd/scoring/src/scoring/note_status_history.py#L87-L206)
and [constants.py](https://github.com/twitter/communitynotes/blob/2fd4b7f37488c465577aada358382dd04d79fcbd/scoring/src/scoring/constants.py)
from `twitter/communitynotes` revision `2fd4b7f37488c465577aada358382dd04d79fcbd`.
Only these two upstream files are needed. The script also accepts the path to
`note_status_history.py` itself. It verifies both SHA-256s and never fetches code.

```sh
src=/path/to/communitynotes/scoring/src/scoring
work=$(mktemp -d)
uv venv --python 3.12 "$work/env"
uv pip install --python "$work/env/bin/python" numpy==1.26.4 pandas==2.2.2
"$work/env/bin/python" tools/oracle.py "$src" > "$work/oracle.json" &&
  diff -u data/oracle.json "$work/oracle.json" &&
  node --test tests/oracle.test.js
```

The generator extracts the unchanged `_update_single_note_status_history`
function and its constant assignments via Python's AST. Each prefix is scored
once. Each next step copies its parent's pandas Series and injects only
`finalRatingStatus`. Both creation fields are 2024-09-01 00:00 UTC. Calls run
at creation plus 1–9 milliseconds, well below the 14-day lock age. `RuleID`
is stubbed as an empty iterable: trusted-rule membership cannot affect this
branch. The note starts unlocked in R, with no first/latest pair and last
change −1. Missing pairs become `null`; times become one-based steps.

A brand-new note instead has no current status, so its first score always
counts as a change. That alters only the nine traces made entirely of R:
their last change would be step 1, not −1.

For each length, hash UTF-8 lines in H, R, N order (rightmost varies fastest).
Each line is compact JSON `[trace,record]` plus LF, with record keys
`first, firstAt, latest, latestAt, current, currentAt, changedAt` in that order.
`currentAt` advances even on a repeat; `changedAt` does not.

The comparison excludes locks, skipped scoring, legacy rows and longer traces.
[Ten boundary checks](boundaries.md) exercise ties, skipped writes and locks
separately. The same rules for the seven fields appear in
[210 public commits](revisions.md). Neither check establishes which sequences
are feasible, what viewers saw or which code ran on a historical note.
