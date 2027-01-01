# Rebuild the creation cohorts

Use Python 3.11+ (standard library) and a local copy of X’s [30 December 2026 status history ZIP](https://ton.twimg.com/birdwatch-public-data/2026/12/30/noteStatusHistory/noteStatusHistory-00000.zip). Keep it outside the repository.

On 30 December, X’s `x-ton-expires` response header indicated **6 January 2027 at 06:42 UTC** for this file and **5 January at 06:52 UTC** for the [previous day’s capture](clocks.md#one-day-apart). Availability can change. After expiry an exact recount requires a retained copy with the same digest. Without one, [run the SQL on synthetic data](sql.md#without-the-zip) or [compare a newer snapshot](#compare-a-later-release-not-an-exact-rebuild).

From the project root:

```sh
python3 -B -m unittest discover -s tests -p 'test_co*.py'
python3 -B tools/cohort.py /path/to/history.zip | cmp - data/cohort.json
```

`cmp` is silent on equality. The CLI writes JSON to stdout and aggregate diagnostics to stderr. It checks the **full** 199,779,189 bytes against SHA-256 `6aacc679fd886861ff3a0f0f3a193cd477dabb727aebab926f9ddb9adbf42b5d`, then streams the single TSV to EOF with ZIP CRC checking. No extraction, network calls, IDs, text or individual records in the output. Memory depends on calendar size and record width, not row count.

## Compare a later release (not an exact rebuild)

On X’s [Download Data](https://x.com/i/communitynotes/download-data) page, confirm **Note Status History** has just one ZIP for the release. Stop if split or uncertain: `-00000` alone does not establish completeness. Keep the ZIP outside the repository. Example (substitute the actual release date, not the date of your download):

```sh
python3 -B tools/cohort.py /path/to/newer.zip --compare 2027-01-07 --single-part
```

`--single-part` is your confirmation. `declaredSnapshot` is your date, not verified by the tool. It must be later than 2026-12-30; the pinned ZIP cannot be relabeled. The digest identifies the local bytes, not their origin. Limits: 1 GiB ZIP, one stored or deflated `noteStatusHistory-00000.tsv` up to 4 GiB, 64 KiB per line.

The report compares `data/cohort.json` with the new export over the **same 28 UTC creation months**. Do not redirect it into `data/cohort.json`. Each side has its own counts and `percent` = 100 × `laterChange / bothHelpful`. `changePoints` subtracts baseline from comparison before rounding to four decimal places. A zero denominator gives `null` for the affected rate and difference. Review `missingChange`, `samePair` and the new diagnostics on stderr.

Later snapshots have more follow-up. Membership and current statuses can change, so differences are **not** individual transitions. The figures below and `tools/check-september.awk` refer only to the pinned release.

## Pinned denominators

`rows` counts all 3,701,126 data rows, excluding the header. A [separate count](sql.md#check-uniqueness) verified 3,701,126 distinct note IDs. X [keeps metadata for deleted notes](https://github.com/twitter/communitynotes/blob/2fd4b7f37488c465577aada358382dd04d79fcbd/documentation/under-the-hood/download-data.md#L32), so a row does not establish that a note is still available.

Of these notes, 2,379,074 fall in the 28 complete UTC creation months from August 2024 through November 2026. X’s code dates last-change tracking to 2 July 2024; December 2026 was partial. Group by `createdAtMillis`. Daily bins include zeroes and must sum to the corresponding monthly counts.

- `total` → `firstHelpful` → `bothHelpful`: all rows in the month → `firstNonNMRStatus` is `CURRENTLY_RATED_HELPFUL` → `currentStatus` also Helpful. Across all included months 250,362 notes first earned Helpful. The file’s last recorded statuses for these notes are Helpful (202,709), Needs More Ratings (47,634) and Not Helpful (19). Each status reflects the note’s last score, which may substantially predate the release.
- For matching endpoints subtract `timestampMillisOfFirstNonNMRStatus` from `timestampMillisOfMostRecentStatusChange`. Never substitute `timestampMillisOfCurrentStatus` (rescoring). All timestamps must be 13-digit integer milliseconds. Invalid creation times stop the scan. `missingChange` counts rows with a missing or invalid comparison time, including blanks and −1. `laterChange` requires a strictly positive difference. Among these, `withinHour` means ≤3,600,000 ms and `atLeastDay` means ≥86,400,000 ms.
- `samePair` counts later changes where `mostRecentNonNMRStatus` (actual header) and `timestampMillisOfLatestNonNMRStatus` match the first label and time. In every included month `samePair == laterChange`, with no missing comparison times or reversed chronology among matching endpoints.

**September 2024:** 79,412 → 8,367 → 6,345 (the other 2,022 read NMR). Of those 6,345, 1,332 show a later change, all with the same pair; 16 [recorded gaps](gaps.md) were at most an hour and 724 at least a day. For 5,013 no later change was detected.

**Two different denominators.** Of the 6,345 with Helpful at both ends, 1,332 (21.0%) show evidence of a return. If we ask instead how many of the 8,367 ever left Helpful, the 2,022 whose last status was NMR also qualify. The two groups are disjoint: at least 3,354 (40.1%, rounded) left Helpful under the [updater assumptions](invariants.md). The file does not tell us how many times those 2,022 may have returned before their final NMR status.

Across all 28 months, the minimum number that left is
`firstHelpful − bothHelpful + laterChange` = 47,653 + 34,385 = **82,038 of 250,362 (32.8%)**.
This counts each note once. [A separate SQL query](sql.md#count-departures) counts later changes directly among all notes first rated Helpful and distinguishes the two other final statuses.

For [September and December 2024](https://fuadsn.github.io/between/#compare/2024-09/2024-12), the comparisons use three fractions:

| Measure | September | December | Absolute gap in percentage points |
| --- | ---: | ---: | ---: |
| Ended Helpful among notes first rated Helpful | 6,345 / 8,367 | 9,213 / 12,222 | 0.5 |
| Inferred returns among matching Helpful endpoints | 1,332 / 6,345 | 4,129 / 9,213 | 23.8 |
| [Minimum departures](https://fuadsn.github.io/between/#compare/2024-09/2024-12/departures) among notes first rated Helpful | 3,354 / 8,367 | 7,138 / 12,222 | 18.3 |

Subtract before rounding. The first row displays as 75.8% and 75.4%, but the unrounded difference is about 0.453 percentage points. The table sorts by the underlying values and preserves chronological order for ties. Totals divide the summed counts.

Under the [published updater](https://github.com/twitter/communitynotes/blob/2fd4b7f37488c465577aada358382dd04d79fcbd/scoring/src/scoring/note_status_history.py#L104-L204), a later change into Helpful with an unchanged pair supports an inferred departure through NMR and return. It does not establish the departure time, duration away, number of reversals, visibility or which code ran historically. Both endpoints come from one [snapshot](https://github.com/twitter/communitynotes/blob/2fd4b7f37488c465577aada358382dd04d79fcbd/documentation/under-the-hood/download-data.md); months have unequal follow-up.

## Daily counts and the offline check

Each of the 852 UTC dates identifies the day a note was written. The daily CSV contains `bothHelpful` and the numbers with later decision, change and score times among that group. The [clock check](clocks.md) found that every one of the 202,709 matching endpoints had the same first and latest decision pair and a later score. Consequently `laterDecision` is zero and `laterScore` equals `bothHelpful` for every day. For example, [4 December 2024](https://fuadsn.github.io/between/#data/2024-12/change/4) has 265 matching endpoints, with 0 later decisions, 160 later changes and 265 later scores.

**Method → Recount the original ZIP** checks the digest before inflating the TSV. A local worker builds an independent calendar, checks the clock order, counts both other final labels and counts later changes before filtering by final status. The page compares the result with every month and day in the embedded aggregates and checks the departure arithmetic. The ZIP stays on the device.

## Independent September check

To check September independently after verifying the digest, run the following in Bash or Zsh. The AWK program checks the row count through the end of the file, uses exact ID strings and exits with an error on any mismatch.

```sh
set -o pipefail
unzip -p /path/to/history.zip | LC_ALL=C awk -f tools/check-september.awk
```
