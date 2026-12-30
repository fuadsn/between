"""Rebuild Between's pinned aggregate or compare a later local export."""

import argparse
import hashlib
import json
import sys
from calendar import monthrange
from collections import Counter
from datetime import date
from functools import partial
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZIP_STORED, BadZipFile, ZipFile
from zlib import error as DeflateError

SOURCE = "https://ton.twimg.com/birdwatch-public-data/2026/12/30/noteStatusHistory/noteStatusHistory-00000.zip"
SHA256 = "6aacc679fd886861ff3a0f0f3a193cd477dabb727aebab926f9ddb9adbf42b5d"
PIN = date(2026, 12, 30)
BASELINE = Path(__file__).resolve().parents[1] / "data/cohort.json"
MAX_LINE = 64 * 1024
HELPFUL = b"CURRENTLY_RATED_HELPFUL"
HOUR = 3_600_000
DAY = 24 * HOUR
EPOCH = date(1970, 1, 1)


def calendar_bins():
    months, by_day = [], {}
    for year in range(2024, 2027):
        for number in range(1, 13):
            name = f"{year}-{number:02}"
            if not "2024-08" <= name <= "2026-11":
                continue
            month = dict(month=name, total=0, firstHelpful=0, bothHelpful=0,
                         laterChange=0, samePair=0, withinHour=0, atLeastDay=0,
                         missingChange=0, days=[])
            months.append(month)
            for n in range(1, monthrange(year, number)[1] + 1):
                day = dict(day=n, bothHelpful=0, laterChange=0)
                month["days"].append(day)
                by_day[(date(year, number, n) - EPOCH).days] = month, day
    return months, by_day


def validate(month):
    days = month["days"]
    later = month["laterChange"]
    both = month["bothHelpful"]
    if not (
        0 <= later <= later + month["missingChange"] <= both <= month["firstHelpful"] <= month["total"]
        and 0 <= month["samePair"] <= later
        and month["withinHour"] + month["atLeastDay"] <= later
        and all(0 <= d["laterChange"] <= d["bothHelpful"] for d in days)
        and sum(d["laterChange"] for d in days) == later
        and sum(d["bothHelpful"] for d in days) == both
    ):
        raise ValueError(f"aggregate mismatch in {month['month']}")


def timestamp(value):
    return int(value) if len(value) == 13 and value.isdigit() and not value.startswith(b"0") else 0


def aggregate(stream):
    read = partial(stream.readline, MAX_LINE + 1)
    raw = read()
    if len(raw) > MAX_LINE:
        raise ValueError("oversized header")
    header = raw.rstrip(b"\r\n").split(b"\t")
    if len(header) != len(set(header)):
        raise ValueError("duplicate header")
    created, first, current, first_at, changed_at, latest, latest_at = map(header.index, (
        b"createdAtMillis", b"firstNonNMRStatus", b"currentStatus",
        b"timestampMillisOfFirstNonNMRStatus", b"timestampMillisOfMostRecentStatusChange",
        b"mostRecentNonNMRStatus", b"timestampMillisOfLatestNonNMRStatus",
    ))
    months, by_day = calendar_bins()
    anomalies = Counter()
    rows = 0
    for rows, line in enumerate(iter(read, b""), 1):
        if len(line) > MAX_LINE:
            raise ValueError(f"oversized data row {rows}")
        fields = line.rstrip(b"\r\n").split(b"\t")
        if len(fields) != len(header) or not (creation := timestamp(fields[created])):
            raise ValueError(f"invalid data row {rows}")
        bucket = by_day.get(creation // DAY)
        if bucket is None:
            continue
        month, day = bucket
        month["total"] += 1
        if fields[first] != HELPFUL:
            continue
        month["firstHelpful"] += 1
        if fields[current] != HELPFUL:
            if fields[current] == b"CURRENTLY_RATED_NOT_HELPFUL":
                anomalies["first Helpful, current Not Helpful"] += 1
            elif fields[current] != b"NEEDS_MORE_RATINGS":
                anomalies["first Helpful, unknown current status"] += 1
            continue
        month["bothHelpful"] += 1
        day["bothHelpful"] += 1
        start, end = timestamp(fields[first_at]), timestamp(fields[changed_at])
        if not start or not end:
            month["missingChange"] += 1
            anomalies["missing comparison time"] += 1
            continue
        if start < creation:
            anomalies["first before creation"] += 1
        if end < start:
            anomalies["last change before first"] += 1
        if end <= start:
            continue
        month["laterChange"] += 1
        day["laterChange"] += 1
        month["withinHour"] += end - start <= HOUR
        month["atLeastDay"] += end - start >= DAY
        if fields[latest] == HELPFUL and timestamp(fields[latest_at]) == start:
            month["samePair"] += 1
        else:
            anomalies["later change with different or incomplete latest pair"] += 1
    for month in months:
        validate(month)
    return rows, months, anomalies


def summary(month):
    counts = {k: v for k, v in month.items() if k not in ("month", "days")}
    n = counts["bothHelpful"]
    rate = 100 * counts["laterChange"] / n if n else None
    return dict(counts, percent=round(rate, 4) if n else None), rate


def compare(snapshot, months):
    baseline = json.loads(BASELINE.read_text(encoding="utf-8"))
    if baseline["sha256"] != SHA256 or baseline["snapshot"] != PIN.isoformat():
        raise ValueError("unexpected baseline")
    comparisons = []
    for old, new in zip(baseline.pop("months"), months, strict=True):
        if old["month"] != new["month"]:
            raise ValueError("creation months differ")
        before, a = summary(old)
        after, b = summary(new)
        delta = None if a is None or b is None else round(b - a, 4)
        comparisons.append(dict(month=old["month"], baseline=before, comparison=after,
                                changePoints=delta))
    return dict(baseline=baseline, comparison=snapshot, months=comparisons)


def build(path, declared=None):
    if declared is not None:
        release = date.fromisoformat(declared)
        if release.isoformat() != declared or release <= PIN:
            raise ValueError("expected YYYY-MM-DD after 2026-12-30")
    with path.open("rb") as file:
        size = file.seek(0, 2)
        if size > 1024**3:
            raise ValueError("ZIP exceeds 1 GiB")
        file.seek(0)
        digest = hashlib.file_digest(file, "sha256").hexdigest()
        if declared is None and digest != SHA256:
            raise ValueError("expected the complete 2026-12-30 archive (SHA-256 mismatch)")
        if declared is not None and digest == SHA256:
            raise ValueError("cannot relabel the pinned archive")
        with ZipFile(file) as archive:
            if archive.namelist() != ["noteStatusHistory-00000.tsv"]:
                raise ValueError("expected one status history TSV")
            info = archive.infolist()[0]
            if info.file_size > 4 * 1024**3 or info.compress_type not in (ZIP_STORED, ZIP_DEFLATED):
                raise ValueError("expected stored or deflated TSV up to 4 GiB")
            with archive.open(info) as stream:
                rows, months, anomalies = aggregate(stream)
                if not rows or stream.tell() != info.file_size:
                    raise ValueError("empty or incomplete TSV")
    if declared is not None:
        snapshot = dict(declaredSnapshot=declared, sha256=digest, bytes=size, rows=rows)
        return compare(snapshot, months), anomalies
    return dict(source=SOURCE, sha256=digest, bytes=size, rows=rows,
                snapshot="2026-12-30", months=months), anomalies


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--compare", metavar="YYYY-MM-DD", help="operator-declared release date")
    parser.add_argument("--single-part", action="store_true",
                        help="confirm this ZIP is the entire status history release")
    args = parser.parse_args()
    if (args.compare is not None) != args.single_part:
        parser.error("--compare requires --single-part and vice versa; do not use split exports")
    try:
        result, diagnostics = build(args.archive, args.compare)
    except (OSError, BadZipFile, ValueError, EOFError, DeflateError, RuntimeError) as error:
        parser.error(str(error))
    print("Diagnostics:", json.dumps(diagnostics, sort_keys=True), file=sys.stderr)
    print(json.dumps(result, separators=(",", ":")))
