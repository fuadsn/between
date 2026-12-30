"""Probe the limits in docs/invariants.md with the pinned Python updater.

H is Helpful, R Needs More Ratings and N Not Helpful. F is the time of the first
H; C is the last status change. Every note is made up, and rows compare exactly.
"""

import argparse
from collections.abc import Iterator, Sequence
from itertools import accumulate, product
from pathlib import Path
from types import ModuleType, SimpleNamespace

import numpy as np
import pandas as pd

from oracle import CREATED, Updater, load

TRUSTED = "made-up trusted rule"


def boundaries(c: ModuleType, update: Updater) -> Iterator[tuple[str, bool]]:
    """Yield each finding and whether the unchanged updater reproduces it."""
    labels = {
        "H": c.currentlyRatedHelpful,
        "R": c.needsMoreRatings,
        "N": c.currentlyRatedNotHelpful,
    }
    first, first_at = c.firstNonNMRLabelKey, c.timestampMillisOfNoteFirstNonNMRLabelKey
    latest = c.mostRecentNonNMRLabelKey
    latest_at = c.timestampMillisOfNoteMostRecentNonNMRLabelKey
    current, current_at = c.currentLabelKey, c.timestampMillisOfNoteCurrentLabelKey
    change = c.timestampMillisOfMostRecentStatusChangeKey
    pairs = {first, first_at, latest, latest_at}
    seven = {*pairs, current, current_at, change}
    # Upstream adds _sn to values joined from the newest scoring run.
    created, created_sn = c.createdAtMillisKey, c.createdAtMillisKey + "_sn"
    blank = pd.Series(
        np.nan,
        index=[value for name, value in vars(c).items() if name.endswith("Key")]
        + [created_sn, c.pcrhAboveThresholdTimeKey + "_sn"]
        + [c.timestampMinuteOfFinalScoringOutput],
        dtype=object,
    )
    # The loader leaves out upstream's rules, so nothing can lock. Add one that can.
    can_lock = SimpleNamespace(lockingEnabled=True)
    rule = SimpleNamespace(value=can_lock, get_name=lambda: TRUSTED)
    update.__globals__["RuleID"] = [rule]

    def run(
        trace: str,
        times: Sequence[int] = (),
        creation: int = CREATED,
        start: str | float = c.needsMoreRatings,
        decided_by: str | float = np.nan,
    ) -> pd.Series:
        """Score once per letter, in ms after creation; lowercase omits created_sn."""
        row = blank.copy()
        row[created], row[current], row[c.decidedByKey] = creation, start, decided_by
        for letter, time in zip(trace, times or range(1, len(trace) + 1), strict=True):
            row[c.finalRatingStatusKey] = labels[letter.upper()]
            row[created_sn] = creation if letter.isupper() else np.nan
            row = update(row, creation + time)
        return row

    def differing(a: pd.Series, b: pd.Series) -> set[str]:
        """Name every column that differs. Missing equals missing; no tolerance."""
        return set(a.compare(b).index)

    # Ties: distinct scores share one timestamp.
    row = run("HRH", [1, 1, 1])
    yield (
        "HRH with every score at F saves the same row as HHH: C = F despite a return",
        not differing(row, run("HHH", [1, 1, 1])) and row[change] == row[first_at],
    )
    row = run("HNHRH", [1, 1, 1, 2, 3])
    yield (
        "HNH at F, then RH, saves the same row as HHHRH: C > F with no sign of N",
        not differing(row, run("HHHRH", [1, 1, 1, 2, 3]))
        and row[change] > row[first_at],
    )

    # Early returns: current and C are already written, but the pairs are skipped.
    yield (
        "An N missing its scored creation time becomes current but not latest",
        differing(run("Hn"), run("HN")) == {created_sn, latest, latest_at},
    )
    yield (
        "HNH with such an N saves the same row as HRH, at three distinct times",
        not differing(run("HnH"), run("HRH")),
    )
    cutoff = c.deletedNoteTombstonesLaunchTime
    old = run("HNH", [2, 3, 4], creation=cutoff - 1)
    new = run("HNH", [1, 2, 3], creation=cutoff)
    yield (
        "A note created 1 ms before the 2022 cutoff saves current and C, neither pair",
        differing(old, new) == {created, created_sn, *pairs}
        and all(pd.isna(old[field]) for field in pairs),
    )

    # Every five-score history from H back to H. Any middle score may lack created_sn,
    # and a gap of 0 is a tie. Sound: no false alarms. Complete: no misses.
    sound = complete = True
    for middle, gaps in product(product("HRNhrn", repeat=3), product((0, 1), repeat=4)):
        trace = "H" + "".join(middle) + "H"
        row = run(trace, list(accumulate(gaps, initial=1)))
        moved, renewed = row[change] > row[first_at], row[latest_at] > row[first_at]
        returned, visited_n = trace.upper() != "HHHHH", "N" in trace.upper()
        sound &= moved <= returned and renewed <= visited_n  # <= reads "implies"
        if gaps[0]:
            complete &= moved == returned and ("n" in trace or renewed == visited_n)
    yield "C > F always meant a return; a latest pair after F always meant an N", sound
    yield "With no other score at F, only an N missing its creation time hid", complete

    # Locks: the second score is exactly 14 days after creation, the third 1 ms later.
    times = [1, *range(c.noteLockMillis, c.noteLockMillis + 4)]
    lock, separate = [c.lockedStatusKey, c.timestampMillisOfStatusLockKey], True
    for trace in map("".join, product("HRN", repeat=5)):
        row = run(trace, times, decided_by=TRUSTED)
        separate &= list(row[lock]) == [labels[trace[2]], CREATED + times[2]]
        separate &= seven.isdisjoint(differing(row, run(trace, times)))
    yield "A lock starts just past 14 days and moves none of the seven fields", separate
    row = run("HHHR", times[:4], decided_by=TRUSTED)
    yield (
        "Handed an R after an H lock, the updater saves R and keeps the H lock",
        list(row[[*lock, current, change]])
        == [labels["H"], CREATED + times[2], labels["R"], CREATED + times[3]],
    )

    # Starts: a new note has no current status. Equal rows stay equal under the same
    # later scores, so checking the first H or N settles every longer history.
    settled = True
    for trace in ["R" * count for count in range(1, 10)]:
        stored, new = run(trace), run(trace, start=np.nan)
        settled &= differing(stored, new) == {change}
        settled &= [stored[change], new[change]] == [-1, CREATED + 1]
    for trace in ["R" * count + last for count in range(9) for last in "HN"]:
        settled &= not differing(run(trace), run(trace, start=np.nan))
    yield "A new note differs from a stored R only in C, until an H or N", settled


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="upstream scoring folder")
    results = list(boundaries(*load(parser.parse_args().source)))
    for finding, held in results:
        print("PASS" if held else "FAIL", finding)
    failed = sum(not held for _, held in results)
    print(f"{len(results) - failed} passed, {failed} failed")
    raise SystemExit(1 if failed else 0)
