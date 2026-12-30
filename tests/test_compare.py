import hashlib
import json
import subprocess
import sys
import unittest
from io import BytesIO
from unittest.mock import Mock, patch
from zipfile import BadZipFile, ZipFile

from test_cohort import HEADER, row
from tools import cohort


DATE = "2027-01-07"


def archive(data, extra=False):
    buffer = BytesIO()
    with ZipFile(buffer, "w") as z:
        z.writestr("noteStatusHistory-00000.tsv", data)
        if extra:
            z.writestr("noteStatusHistory-00001.tsv", data)
    return buffer.getvalue()


def local(payload):
    path = Mock()
    path.open.return_value = BytesIO(payload)
    return path


class ComparisonTests(unittest.TestCase):
    def test_independent_denominators_and_privacy(self):
        data = HEADER + row(1) + row()
        data = b"".join(b"noteId\t" + line if i == 0 else b"987654321012345678\t" + line
                        for i, line in enumerate(data.splitlines(keepends=True)))
        payload = archive(data)
        report, diagnostics = cohort.build(local(payload), DATE)
        self.assertEqual(report["comparison"], dict(
            declaredSnapshot=DATE, sha256=hashlib.sha256(payload).hexdigest(),
            bytes=len(payload), rows=2))
        self.assertNotIn("987654321012345678", json.dumps([report, diagnostics]))
        self.assertEqual(len(report["months"]), 28)
        aug, sep = report["months"][:2]
        self.assertIsNone(aug["comparison"]["percent"])
        self.assertIsNone(aug["changePoints"])
        self.assertEqual(sep["baseline"]["bothHelpful"], 6345)
        self.assertEqual(sep["comparison"]["bothHelpful"], 2)
        self.assertEqual(sep["comparison"]["percent"], 50)
        self.assertEqual(sep["changePoints"], round(50 - 100 * 1332 / 6345, 4))

    def test_no_fallback_or_relabeling(self):
        payload = archive(HEADER + row())
        with self.assertRaisesRegex(ValueError, "SHA-256 mismatch"):
            cohort.build(local(payload))
        with patch.object(cohort, "SHA256", hashlib.sha256(payload).hexdigest()):
            with self.assertRaisesRegex(ValueError, "relabel"):
                cohort.build(local(payload), DATE)

    def test_strict_later_calendar_date(self):
        for value in ("2026-12-29", "2026-12-30", "2027-02-29", "20270107", "2027-W01-4"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                cohort.build(None, value)

    def test_explicit_single_part_confirmation(self):
        result = subprocess.run([sys.executable, "-B", cohort.__file__, "unused.zip",
                                 "--compare", DATE], capture_output=True)
        self.assertEqual(result.returncode, 2)
        self.assertIn(b"requires --single-part", result.stderr)
        self.assertEqual(result.stdout, b"")

    def test_invalid_archives(self):
        data = HEADER + row()
        for payload in (archive(data, extra=True), archive(HEADER), archive(b"bad\n"),
                        archive(HEADER + b"x" * (cohort.MAX_LINE + 1))):
            with self.assertRaises(ValueError):
                cohort.build(local(payload), DATE)
        with self.assertRaises(BadZipFile):
            cohort.build(local(archive(data).replace(b"currentStatus", b"CurrentStatus")), DATE)
