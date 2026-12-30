# What a later change proves

Let H mean Helpful, R mean Needs More Ratings (NMR), and N mean Not Helpful.
Consider one note whose **first non-NMR status was H at F** and whose
**current status is H**. Let C be `timestampMillisOfMostRecentStatusChange`,
not `timestampMillisOfCurrentStatus`.

Under the [pinned updater](https://github.com/twitter/communitynotes/blob/2fd4b7f37488c465577aada358382dd04d79fcbd/scoring/src/scoring/note_status_history.py#L104-L204)
and assumptions below:

* **C > F:** the note left H at least once and last returned to H at C.
  At least one intervening final status was R or N. The endpoints alone
  do not say which.
* **Additionally, the first and latest non-NMR pairs both read (H, F):**
  every intervening non-H status was R. There was at least one H → R → H
  excursion, allowing repeated scores in each status. No N occurred.

For the reported 1,332 rows, the later timestamp and matching pairs are
observations. The excursions are conditional inferences, not observed
histories. A public revision cannot certify which rules produced a given row.

## Why this holds for any number of updates

Start at the first H. Earlier scores, if any, were R. Both non-NMR pairs
now read (H, F), and the change clock reads F. Each update writes current
status and its time, but only a different final status advances C.
Thus after any prefix, C is the start of the current uninterrupted run.
If the final run is H and starts after F, its predecessor was non-H;
conversely any departure followed by a final H forces C past F. Repeated
H scores alone can make the current timestamp arbitrarily later than F.

Independently, erase R scores and collapse consecutive equal labels, keeping
the first time of each run. The updater saves the first and last entries
of this list: R does nothing, a repeat does nothing, and a different non-R
replaces the latest pair. A list starting and ending H that ever contained
N must end with a new H timestamp strictly after F. Matching **labels**
alone say nothing about N. For example, `HNRH`, `HRNH` and `HNNH` save
the same seven fields, with latest H at 4. Neither the first step out of H
nor the last step before returning is uniquely identified in that example.

Run `node --test tests/invariants.test.js`. The test explores all three
successors of every reachable state until none are new. Relative to F, each
clock is either equal or later; future writes can only set it to later.
Current and latest labels determine which clocks are written. Three further
bits remember a departure, a return and an N independently of those clocks.
So equal states have equal successors for every input. There are at most
3 × 2 × 2⁵ states; every finite suffix is covered by induction. Short witnesses
also check `project` on each representative edge. This proves the abstract
invariants, not arbitrary-length execution of the bounded JavaScript API.

## Limits on reading a real row

* Assume one continuous, correctly initialized history (initial R or fresh
  unset current, empty pairs), modern creation after change tracking began
  on 2024-07-02 and outside the legacy tombstone branch. Every update has a
  valid final H/R/N and matching creation inputs. No resets, backfills,
  inconsistent joins or other writers. A missing scored creation time or
  legacy early return can update current and C **without** maintaining the
  pairs. For example, in `HNH`, skipping pair maintenance only on N hides
  that N even with distinct times. A missing final status fails the updater's
  assertion.
* Require strictly increasing update times preserved at export precision.
  Equal fields from the **same** update are normal. With nondecreasing
  times, C > F still requires a return. To rule out N from matching pairs
  with complete updates, it suffices that no other score shares F. For
  example, `HNH` tied at F, then `RH` later, gives C > F with identical
  pairs despite N. Ties can also hide a return at F. Try both cases in the
  [boundary checks](boundaries.md). With strict order, C = F implies no
  departure, but for exports say **“No later change
  detected.”** Missing, malformed or sentinel times (including −1), known
  clock problems or impossible ordering are unresolved for the affected
  inference. For H endpoints expect creation ≤ F ≤ latest non-NMR time
  ≤ C ≤ current time and latest label H. Without a reliable latest pair,
  don't infer the route from C.
* Locking is not a change event. The updater writes current and C before
  lock handling; setting or retaining a lock does not bypass the pair logic
  on a full update. A locked snapshot does not rule out earlier excursions.
  The scorer may constrain future inputs; the proof neither requires a
  post-lock flip nor establishes that one is possible.
* `HHRRH` and `HRHRH` at the same five instants have identical fields
  but different departure times and return counts. C − F spans the first H
  to the last return, **not** time away. The row generally gives no exact
  count, departure time, duration, scoring schedule, cause, publication
  history or audience. These are final scoring statuses, not impressions.
  [Bounded examples](updater.md) do not supply a real note's missing instants.
