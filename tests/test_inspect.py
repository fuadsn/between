import json
import unittest
from io import BytesIO
from unittest.mock import patch

from tools.inspect_times import aggregate, compare_captures, inspect_zip


H = "CURRENTLY_RATED_HELPFUL"
S = 1725148800000
HEADER = (
    b"noteId\tcreatedAtMillis\tfirstNonNMRStatus\tcurrentStatus\tmostRecentNonNMRStatus\t"
    b"timestampMillisOfFirstNonNMRStatus\ttimestampMillisOfLatestNonNMRStatus\t"
    b"timestampMillisOfMostRecentStatusChange\ttimestampMillisOfCurrentStatus\t"
    b"lockedStatus\ttimestampMillisOfStatusLock\n"
)


def row(key="private-token", created=S, first=H, current=H, latest=H,
        f=S, l=S, c=S, now=S+10, locked="", lock=""):
    fields = (key, created, first, current, latest, f, l, c, now, locked, lock)
    return ("\t".join(map(str, fields)) + "\n").encode()


def scan(*rows):
    return aggregate(BytesIO(HEADER + b"".join(rows)))


class InspectTests(unittest.TestCase):
    def test_only_a_strict_score_advance_with_six_unchanged_fields_counts(self):
        before, after = {}, {}
        aggregate(BytesIO(HEADER + b"".join(row(str(i)) for i in range(8))), before)
        aggregate(BytesIO(HEADER + b"".join([
            row("0"), row("1", now=S+11), row("2", now=S+9),
            row("3", now=S+11, c=S+1), row("4", now=S+11, latest=""),
            row("5", now=S+11, created=S-1), row("6", now=""),
            row("7", current="NEEDS_MORE_RATINGS"), row("new"),
        ])), after)
        self.assertEqual(compare_captures(before, after), {
            "earlierOnly": 1, "laterOnly": 1, "unchanged": 1,
            "newerScoreOnly": 1, "septemberNewerScoreOnly": 1, "otherEdits": 5,
        })

    def test_selection_and_transient_duplicate_scope(self):
        result = scan(row(created=1722470399999), row(created=1722470400000),
                      row(), row(created=1727740800000), row(created=1796083200000),
                      row(current="other"), row(first="other"), row(created=-1))
        self.assertEqual(result["rows"], 8)
        self.assertEqual(result["invalidCreationAllRows"], 1)
        self.assertEqual(result["all28"]["bothHelpful"], 3)
        self.assertEqual(result["2024-09"]["bothHelpful"], 1)
        self.assertEqual(result["duplicateEndpointRows"], 2)
        self.assertNotIn("private-token", json.dumps(result))

    def test_change_vs_rescore_and_pairs(self):
        counts = scan(row(), row(c=S+10), row(l=S+1, c=S+2),
                      row(latest="other", c=S+1), row(now=S))["2024-09"]
        self.assertEqual(counts["ordered"], 5)
        self.assertEqual(counts["latestHelpful"], 4)
        self.assertEqual(counts["samePair"], 3)
        self.assertEqual(counts["laterChangeSamePair"], 1)
        self.assertEqual(counts["first_change.later"], 3)
        self.assertEqual(counts["laterCurrentOnly"], 1)
        self.assertEqual(counts["change_current.equal"], 2)

    def test_missing_and_reversed_are_not_equal(self):
        counts = scan(row(f=-1), row(l=""), row(c="0123456789012"),
                      row(now="1.2"), row(f=S-1), row(l=S-1),
                      row(l=S+1), row(now=S-1))["all28"]
        self.assertEqual(counts["ordered"], 0)
        for key in ("first.sentinel", "latest.blank", "change.invalid", "current.invalid",
                    "created_first.earlier", "first_latest.earlier", "latest_change.earlier",
                    "change_current.earlier"):
            self.assertEqual(counts[key], 1)
        self.assertEqual(counts["first_change.equal"], 5)
        self.assertEqual(counts["first_change.unknown"], 2)

    def test_lock_is_independent(self):
        counts = scan(row(locked=H, lock=S+1, c=S+2), row(locked=H, lock=S),
                      row(locked="other", lock=-1), row(lock=S+3))["all28"]
        self.assertEqual(counts["locked"], 3)
        self.assertEqual(counts["lockLabelNotHelpful"], 1)
        self.assertEqual(counts["lockPresenceMismatch"], 2)
        self.assertEqual(counts["laterChangeLocked"], 1)
        self.assertEqual(counts["postLockAndLaterThanFirst"], 1)
        self.assertEqual(counts["lockBeforeFirst"], 0)
        for relation in ("later", "equal", "earlier", "unknown"):
            self.assertEqual(counts[f"lock_change.{relation}"], 1)

    def test_reject_before_opening_zip(self):
        with patch("builtins.open", return_value=BytesIO(b"not pinned")):
            with self.assertRaisesRegex(ValueError, "SHA-256"):
                inspect_zip("unused")
