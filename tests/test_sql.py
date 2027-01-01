"""Try tools/clocks.sql on synthetic notes, without X's file. From the project root:

    python3 tests/test_sql.py | duckdb -csv -f tools/clocks.sql
    python3 -B -m unittest discover -s tests -p test_sql.py

The first prints EXPECTED, below. The second runs the tests. Without DuckDB installed,
put `uvx --from duckdb-cli==2.0.1` before `duckdb` in the first or `python3` in the
second. The tests also accept DUCKDB=/path/to/duckdb.

Every note is invented: the counts show how the query works, not what X's notes did.
"""

import csv
import os
import shutil
import subprocess
import sys
import unittest
from io import BytesIO
from pathlib import Path

QUERY = Path(__file__).resolve().parents[1] / "tools/clocks.sql"
# X's column names, except the first: these notes have no IDs.
HEADER = """syntheticCase createdAtMillis
    firstNonNMRStatus timestampMillisOfFirstNonNMRStatus
    mostRecentNonNMRStatus timestampMillisOfLatestNonNMRStatus
    currentStatus timestampMillisOfCurrentStatus
    timestampMillisOfMostRecentStatusChange""".split()
# UTC month starts: August, September and October 2024, then December 2026.
AUG, SEP, OCT, DEC = 1_722_470_400_000, 1_725_148_800_000, 1_727_740_800_000, 1_796_083_200_000
H, N, R = "CURRENTLY_RATED_HELPFUL", "CURRENTLY_RATED_NOT_HELPFUL", "NEEDS_MORE_RATINGS"

# Each letter is one score, 1 ms apart from creation, as in docs/updater.md: HRH is
# Helpful, Needs More Ratings, Helpful. Small numbers are times in ms after creation.
HRH = H, 1, H, 1, H, 3, 3
ROWS = (
    ("R", SEP, "", "", "", "", R, 1, -1),  # Never decided, and no change recorded.
    ("H", SEP, H, 1, H, 1, H, 1, 1),       # Every clock ties with first. A tie is not later.
    ("HHH", SEP, H, 1, H, 1, H, 3, 1),     # Scored again: only the current score is later.
    ("HRH", SEP, *HRH),                    # The last change is later; first and latest match.
    ("HNH", SEP, H, 1, H, 3, H, 3, 3),     # Not Helpful in between: latest is later too.
    ("HR", SEP, H, 1, H, 1, R, 2, 2),      # Helpful at only one end, like the next two.
    ("HN", SEP, H, 1, N, 2, N, 2, 2),
    ("NH", SEP, N, 1, H, 2, H, 2, 2),
    # One value missing or malformed. Comparisons that do not need it still count.
    ("HRH, first time -1", OCT, H, -1, H, 1, H, 3, 3),
    ("HRH, latest time blank", OCT, H, 1, H, "", H, 3, 3),
    ("HRH, latest status blank", OCT, H, 1, "", 1, H, 3, 3),
    ("HRH, score time in seconds", OCT, H, 1, H, 1, H, str(OCT // 1000), 3),
    ("HRH, change time -1", OCT, H, 1, H, 1, H, 3, -1),
    # Months are UTC and go by creation, even if first Helpful falls in the next one.
    ("HRH, last ms of July 2024", AUG - 1, *HRH),
    ("HRH, first ms of August 2024", AUG, *HRH),
    ("HRH, last ms of August 2024", SEP - 1, *HRH),
    ("HRH, last ms of November 2026", DEC - 1, *HRH),
    ("HRH, first ms of December 2026", DEC, *HRH),
)
EXPECTED = """\
created_month,notes,first_helpful,both_helpful,latest_non_nmr_later,last_change_later,\
current_score_later,same_first_latest,bad_times
2024-08,2,2,2,0,2,2,2,0
2024-09,8,6,4,1,2,3,3,0
2024-10,5,5,5,0,3,3,2,4
2026-11,1,1,1,0,1,1,1,0
ALL,16,14,12,1,8,9,8,4
"""


def tsv():
    lines = [HEADER]
    for case, created, *values in ROWS:
        cells = (created + v if isinstance(v, int) and v > 0 else v for v in values)
        lines.append((case, created, *cells))
    return "".join("\t".join(map(str, line)) + "\n" for line in lines)


class SqlTests(unittest.TestCase):
    def query(self, data, query=QUERY):
        duckdb = os.environ.get("DUCKDB") or shutil.which("duckdb")
        if not duckdb:
            self.skipTest("DuckDB CLI not found; install it or set DUCKDB=/path/to/duckdb")
        # No ~/.duckdbrc or agent mode, which loses piped input. Not UTC, to catch local months.
        env = {**os.environ, "DUCKDB_AGENT_MODE": "0", "TZ": "America/Los_Angeles"}
        return subprocess.run([duckdb, "-init", "/dev/null", "-csv", "-f", query],
                              input=data, capture_output=True, env=env)

    def test_query_prints_expected_counts(self):
        result = self.query(subprocess.check_output([sys.executable, __file__]))
        self.assertEqual(result.returncode, 0, result.stderr.decode())
        self.assertEqual(result.stdout.decode(), EXPECTED)

    def test_departures_include_both_other_labels_and_count_only_first_helpful(self):
        result = self.query(tsv().encode(), QUERY.with_name("departures.sql"))
        self.assertEqual(result.returncode, 0, result.stderr.decode())
        self.assertEqual(result.stdout.decode(), """\
created_month,first_helpful,ended_nmr,ended_not_helpful,inferred_returns,no_later_change,later_changes,exceptions
2024-08,2,0,0,2,0,2,0
2024-09,6,1,1,2,2,4,0
2024-10,5,0,0,3,0,3,3
2026-11,1,0,0,1,0,1,0
ALL,14,1,1,8,2,10,3
""")

    def test_departure_check_flags_unknown_status_and_same_time_exit(self):
        data = tsv().replace(f"\t{R}\t{SEP + 2}\t{SEP + 2}", f"\t{R}\t{SEP + 2}\t{SEP + 1}")
        data = data.replace(f"\t{N}\t{SEP + 2}\t{SEP + 2}", f"\tunknown\t{SEP + 2}\t{SEP + 2}")
        result = self.query(data.encode(), QUERY.with_name("departures.sql"))
        self.assertEqual(result.returncode, 0, result.stderr.decode())
        september = next(r for r in csv.DictReader(result.stdout.decode().splitlines())
                         if r["created_month"] == "2024-09")
        self.assertEqual(september["exceptions"], "2")
        self.assertEqual(september["later_changes"], "3")

    def test_gap_query_uses_the_same_valid_later_changes(self):
        result = self.query(tsv().encode(), QUERY.with_name("gaps.sql"))
        self.assertEqual(result.returncode, 0, result.stderr.decode())
        actual = list(csv.DictReader(result.stdout.decode().splitlines()))
        self.assertEqual([row["later_changes"] for row in actual], ["7", "1"])
        for row in actual:
            for key in row:
                if key.startswith("within_"):
                    self.assertEqual(row[key], row["later_changes"])

    def test_cohort_agrees_on_shared_counts(self):
        from tools.cohort import aggregate  # Not at the top: printing needs only this file.
        shared = dict(notes="total", first_helpful="firstHelpful",
                      both_helpful="bothHelpful", last_change_later="laterChange")
        expected = {row["created_month"]: [int(row[name]) for name in shared]
                    for row in csv.DictReader(EXPECTED.splitlines())}
        actual = {month["month"]: [month[key] for key in shared.values()]
                  for month in aggregate(BytesIO(tsv().encode()))[1] if month["total"]}
        actual["ALL"] = [sum(counts) for counts in zip(*actual.values())]
        self.assertEqual(actual, expected)

    def test_invalid_creation_time_stops_both(self):
        from tools.cohort import aggregate
        data = tsv().replace(str(SEP), "-1", 1).encode()
        with self.assertRaisesRegex(ValueError, "invalid data row 1"):
            aggregate(BytesIO(data))
        result = self.query(data)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(b"Invalid createdAtMillis", result.stderr)
        self.assertNotIn(b"ALL", result.stdout)  # Perhaps a header, but no counts.


if __name__ == "__main__":
    print(tsv(), end="")
