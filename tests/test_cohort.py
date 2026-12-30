import unittest
from io import BytesIO

from tools.cohort import DAY, HELPFUL, HOUR, aggregate, validate


SEPTEMBER = 1_725_148_800_000
FIRST = SEPTEMBER + DAY
NMR = b"NEEDS_MORE_RATINGS"
HEADER = (
    b"currentStatus\ttimestampMillisOfMostRecentStatusChange\tcreatedAtMillis\t"
    b"firstNonNMRStatus\ttimestampMillisOfFirstNonNMRStatus\tmostRecentNonNMRStatus\t"
    b"timestampMillisOfLatestNonNMRStatus\ttimestampMillisOfCurrentStatus\n"
)


def row(gap=0, *, created=SEPTEMBER, first=HELPFUL, current=HELPFUL,
        start=FIRST, latest=HELPFUL, latest_time=FIRST):
    change = str(FIRST + gap).encode() if isinstance(gap, int) else gap
    return b"\t".join([current, change, str(created).encode(), first, str(start).encode(),
                       latest, str(latest_time).encode(), str(FIRST + 2 * DAY).encode()]) + b"\n"


def run(*rows):
    return aggregate(BytesIO(HEADER + b"".join(rows)))


class CohortTests(unittest.TestCase):
    def test_funnel_and_inclusive_gap_boundaries(self):
        _, months, diagnostics = run(
            row(first=NMR), row(current=NMR), row(current=b"CURRENTLY_RATED_NOT_HELPFUL"),
            row(), row(1), row(HOUR), row(HOUR + 1, latest_time=FIRST + 1),
            row(DAY - 1, latest=NMR), row(DAY),
        )
        sep = months[1]
        self.assertEqual({k: v for k, v in sep.items() if k != "days"}, {
            "month": "2024-09", "total": 9, "firstHelpful": 8, "bothHelpful": 6,
            "laterChange": 5, "samePair": 3, "withinHour": 2, "atLeastDay": 1,
            "missingChange": 0,
        })
        self.assertEqual(sep["days"][0], {"day": 1, "bothHelpful": 6, "laterChange": 5})
        self.assertEqual(diagnostics["first Helpful, current Not Helpful"], 1)
        sep["days"][0]["laterChange"] -= 1
        with self.assertRaises(ValueError):
            validate(sep)

    def test_missing_and_reversed_times_are_not_returns(self):
        _, months, diagnostics = run(row(b""), row(b"-1"), row(b"bad"), row(start=0), row(-1))
        self.assertEqual(months[1]["missingChange"], 4)
        self.assertEqual(months[1]["laterChange"], 0)
        self.assertEqual(diagnostics["last change before first"], 1)

    def test_wrong_units_do_not_count_as_later_changes(self):
        for created in (SEPTEMBER // 1000, SEPTEMBER * 1000, "0" + str(SEPTEMBER)):
            with self.subTest(created=created), self.assertRaises(ValueError):
                run(row(created=created))
        _, months, _ = run(row(start=FIRST // 1000), row(str(FIRST * 1000).encode()))
        self.assertEqual(months[1]["missingChange"], 2)
        self.assertEqual(months[1]["laterChange"], 0)

    def test_utc_creation_boundaries_and_full_row_count(self):
        august = SEPTEMBER - 31 * DAY
        december_2026 = 1_796_083_200_000
        count, months, _ = run(*(row(created=t) for t in (
            august - 1, august, SEPTEMBER - 1, SEPTEMBER, december_2026 - 1, december_2026,
        )))
        self.assertEqual((count, len(months)), (6, 28))
        self.assertEqual(sum(m["total"] for m in months), 4)
        self.assertEqual(months[0]["days"][30]["bothHelpful"], 1)
        self.assertEqual(months[-1]["days"][29]["bothHelpful"], 1)
        self.assertEqual(len(months[6]["days"]), 28)

    def test_schema_errors_fail_instead_of_dropping_rows(self):
        for data in (HEADER.replace(b"mostRecent", b"latest"), HEADER + b"short\n"):
            with self.assertRaises(ValueError):
                aggregate(BytesIO(data))
