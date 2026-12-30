"""Independent aggregate clock checks on the pinned note status history ZIP."""

import argparse
import hashlib
import json
from calendar import timegm
from collections import Counter
from zipfile import ZipFile

SHA256 = "6aacc679fd886861ff3a0f0f3a193cd477dabb727aebab926f9ddb9adbf42b5d"
EARLIER = "068a51d85fdc676fbdd556e505c2597df33cb5c733e040cbf4c1faa4c8b3a847"
HELPFUL = b"CURRENTLY_RATED_HELPFUL"
START, SEPT, OCT, END = (
    timegm((y, m, 1, 0, 0, 0)) * 1000
    for y, m in [(2024, 8), (2024, 9), (2024, 10), (2026, 12)]
)
CLOCKS = {
    "created": b"createdAtMillis",
    "first": b"timestampMillisOfFirstNonNMRStatus",
    "latest": b"timestampMillisOfLatestNonNMRStatus",
    "change": b"timestampMillisOfMostRecentStatusChange",
    "current": b"timestampMillisOfCurrentStatus",
    "lock": b"timestampMillisOfStatusLock",
}


def millis(raw):
    if len(raw) == 13 and raw.isdigit() and not raw.startswith(b"0"):
        return int(raw)
    return None


def compare(counts, name, a, b):
    if a is None or b is None:
        relation = "unknown"
    else:
        relation = "equal" if a == b else "later" if b > a else "earlier"
    counts[f"{name}.{relation}"] += 1
    return relation


def tally(counts, raw, latest_label, locked_label):
    counts["bothHelpful"] += 1
    times = list(map(millis, raw))
    created, first, latest, change, current, lock = times
    for name, value, time in zip(CLOCKS, raw, times):
        if time is None:
            kind = "blank" if not value else "sentinel" if value == b"-1" else "invalid"
            counts[f"{name}.{kind}"] += 1

    chain = [
        compare(counts, "created_first", created, first),
        compare(counts, "first_latest", first, latest),
        compare(counts, "latest_change", latest, change),
        compare(counts, "change_current", change, current),
    ]
    counts["ordered"] += all(r in ("equal", "later") for r in chain)
    counts["latestHelpful"] += latest_label == HELPFUL
    same = latest_label == HELPFUL and chain[1] == "equal"
    counts["samePair"] += same
    changed = compare(counts, "first_change", first, change)
    rescored = compare(counts, "first_current", first, current)
    counts["laterCurrentOnly"] += rescored == "later" and changed == "equal"
    counts["laterChangeSamePair"] += changed == "later" and same

    # A lock is not a change. Check its label and clock independently.
    counts["locked"] += bool(locked_label)
    counts["unlocked"] += not locked_label
    counts["lockLabelNotHelpful"] += bool(locked_label) and locked_label != HELPFUL
    counts["lockPresenceMismatch"] += bool(locked_label) != (lock is not None)
    if changed == "later":
        counts["laterChangeLocked" if locked_label else "laterChangeUnlocked"] += 1
    after_lock = compare(counts, "lock_change", lock, change) == "later"
    counts["postLockAndLaterThanFirst"] += after_lock and changed == "later"
    counts["lockBeforeFirst"] += lock is not None and first is not None and lock < first


def aggregate(stream, records=None):
    header = stream.readline().rstrip(b"\r\n").split(b"\t")
    index = {key: i for i, key in enumerate(header)}
    if len(index) != len(header):
        raise ValueError("Duplicate column")
    clocks = [index[key] for key in CLOCKS.values()]
    first, current = index[b"firstNonNMRStatus"], index[b"currentStatus"]
    latest, locked = index[b"mostRecentNonNMRStatus"], index[b"lockedStatus"]
    note = index[b"noteId"]
    seen = set()
    full, sept = Counter(), Counter()
    rows = invalid_creation = duplicates = 0
    for line in stream:
        rows += 1
        fields = line.rstrip(b"\r\n").split(b"\t")
        if len(fields) != len(header):
            raise ValueError("Unexpected column count")
        created = millis(fields[clocks[0]])
        if created is None:
            invalid_creation += 1
            continue
        if not START <= created < END or fields[first] != HELPFUL or fields[current] != HELPFUL:
            continue
        if not fields[note]:
            raise ValueError("Missing endpoint identifier")
        duplicates += fields[note] in seen
        seen.add(fields[note])
        raw = [fields[i] for i in clocks]
        if records is not None:
            # First and current are H by selection. Keep creation and the
            # other five fields just long enough to compare the two captures.
            records[fields[note]] = (created, fields[latest], *map(millis, raw[1:5]))
        tally(full, raw, fields[latest], fields[locked])
        if SEPT <= created < OCT:
            tally(sept, raw, fields[latest], fields[locked])
    return {"rows": rows, "invalidCreationAllRows": invalid_creation,
            "duplicateEndpointRows": duplicates, "all28": full, "2024-09": sept}


def inspect_zip(path, expected=SHA256, records=None):
    with open(path, "rb") as file:
        if hashlib.file_digest(file, "sha256").hexdigest() != expected:
            raise ValueError("Pinned ZIP SHA-256 mismatch")
        file.seek(0)
        with ZipFile(file) as archive:
            member, = archive.infolist()
            with archive.open(member) as stream:
                return {"sha256": expected, **aggregate(stream, records)}


def compare_captures(before, after):
    """Count a later score only when the other six fields and creation match."""
    result = dict(earlierOnly=len(before.keys() - after.keys()), laterOnly=len(after.keys() - before.keys()),
                  unchanged=0, newerScoreOnly=0, septemberNewerScoreOnly=0, otherEdits=0)
    for note, old in before.items():
        if note not in after:
            continue
        new = after[note]
        if new == old:
            result["unchanged"] += 1
        elif (old[:-1] == new[:-1] and old[-1] is not None and new[-1] is not None
              and new[-1] > old[-1]):
            result["newerScoreOnly"] += 1
            result["septemberNewerScoreOnly"] += SEPT <= old[0] < OCT
        else:
            result["otherEdits"] += 1
    return result


def paired(earlier, later):
    before, after = {}, {}
    for path, expected, records in [(earlier, EARLIER, before), (later, SHA256, after)]:
        audit = inspect_zip(path, expected, records)
        if audit["invalidCreationAllRows"] or audit["duplicateEndpointRows"]:
            raise ValueError("Cannot pair invalid or duplicate records")
    return compare_captures(before, after)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zip")
    parser.add_argument("--earlier", help="compare the 29 December ZIP with the 30 December ZIP")
    args = parser.parse_args()
    report = paired(args.earlier, args.zip) if args.earlier else inspect_zip(args.zip)
    print(json.dumps(report, indent=2, sort_keys=True))
