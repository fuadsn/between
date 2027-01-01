# Between

**Did it stay Helpful?** Of 6,345 Community Notes written in September 2024 with Helpful at both ends of X’s record, **1,332 (21.0%)** changed status later. Under X’s published rules, those notes lost Helpful and came back. One timestamp gives the return away.

[Open Between](https://fuadsn.github.io/between/) · [Compare months](https://fuadsn.github.io/between/#compare/2024-09/2024-12) · [Try the history lab](https://fuadsn.github.io/between/#lab/HHHRH/HRHRH) · [Download the offline HTML](https://github.com/fuadsn/between/releases/latest/download/between.html)

[![Between: blue and gold threads connect two Helpful endpoints. Of 6,345 notes, 1,332 show evidence of a return.](docs/social.png)](https://fuadsn.github.io/between/)

## One snapshot, three clocks

In X’s **30 December 2026** status history file, 79,412 notes were written in September 2024 UTC. For 8,367, the first decision outside Needs More Ratings (NMR) was Helpful. Of those, 6,345 also read Helpful in the file’s last recorded status.

For each of those 6,345 notes, compare three timestamps with first Helpful. How many are strictly later?

| Clock | [September 2024](https://fuadsn.github.io/between/#data/2024-09) | [All 28 creation months](docs/clocks.md) |
| --- | ---: | ---: |
| `timestampMillisOfLatestNonNMRStatus` | 0 | 0 |
| `timestampMillisOfMostRecentStatusChange` | **1,332** | **34,385** |
| `timestampMillisOfCurrentStatus` | 6,345 | 202,709 |

Only the middle clock tracks the last switch, including those through NMR. Under [X’s published updater](https://github.com/twitter/communitynotes/blob/2fd4b7f37488c465577aada358382dd04d79fcbd/scoring/src/scoring/note_status_history.py#L104-L204), a later switch ending in Helpful requires an earlier departure. For the other 5,013, no later change was detected. [Follow the clocks through four invented scores.](https://fuadsn.github.io/between/#record/1)

How many ever left Helpful? The 1,332 inferred returns exclude another 2,022 that first earned Helpful and last read NMR. Together they put the lower bound at **3,354 of 8,367 (40.1%)** for the full group whose first decision was Helpful.

The timestamps are observed. The return is [inferred under explicit assumptions](docs/invariants.md). Neither the departure time nor the number of returns is saved. The data cannot establish exposure, audience or cause. Months have unequal follow-up.

We also [matched the same 202,709 notes across consecutive exports](docs/clocks.md#one-day-apart). **100** had a newer last score with all six other fields unchanged. Try switching from [last score](https://fuadsn.github.io/between/#data/2024-09/score/1) to [last change](https://fuadsn.github.io/between/#data/2024-09).

## Similar endpoints, different paths

In [December 2024](https://fuadsn.github.io/between/#data/2024-12), 75.4% of notes first rated Helpful still read Helpful, close to September’s 75.8%. Among those with matching endpoints, the share with a later change more than doubled to **44.8%** (4,129 of 9,213). [Compare the two rates](https://fuadsn.github.io/between/#compare/2024-09/2024-12), then [include notes that ended elsewhere](https://fuadsn.github.io/between/#compare/2024-09/2024-12/departures).

[![Minimum departures among notes first rated Helpful: 3,354 of 8,367 in September 2024 and 7,138 of 12,222 in December.](docs/departures.png)](https://fuadsn.github.io/between/#compare/2024-09/2024-12/departures)

Across all 28 creation months, **at least 82,038 of 250,362 (32.8%)** first rated Helpful left at least once. That includes 47,653 that ended elsewhere and 34,385 inferred returns. Each note counts once.

Pick a thread in the opening to see the day the note was written. For example, [4 December 2024](https://fuadsn.github.io/between/#data/2024-12/change/4) accounts for 160 later changes among 265 notes with matching endpoints (60.4%). The dates group notes by creation in UTC. They do not date the returns.

## Change one letter

Each letter below is the final status at one invented scoring step. **H** means Helpful, **R** means Needs More Ratings and **N** means Not Helpful.

Compare seven fields: the first non-NMR status and its time, the latest non-NMR status and its time, the last recorded status and its score time, and the last change time. Lock fields and earlier exports are outside this comparison.

```text
HHHRH   one return    ┐
HRHRH   two returns   ┘  all seven fields match
HNHRH   two returns      latest non-NMR time moves from step 1 to step 3
```

[Rewind to step 3](https://fuadsn.github.io/between/#lab/HHHRH/HRHRH/3). Only B has returned, and only the last change time gives it away. At [step 4](https://fuadsn.github.io/between/#lab/HHHRH/HRHRH/4) both switch to R. That overwrites the difference.

Going from H to R leaves the latest non-NMR pair alone. Going from H to N replaces that pair, so the next H sets a new timestamp. [Try N](https://fuadsn.github.io/between/#lab/HHHRH/HNHRH), or [append another H](https://fuadsn.github.io/between/#lab/HHHRHH/HRHRHH) to put the last score after the last change, as in the observed records.

Open **What else fits History A?** in the lab. All four matching histories return at step 5. Only one returns at step 3. [Count returns at each step in the terminal](docs/compatible.md#which-returns-are-certain).

[![Two synthetic histories with different return counts and identical saved fields, exported directly from the lab.](docs/comparison.png)](https://fuadsn.github.io/between/#lab/HHHRH/HRHRH)

## Would another field settle it?

[Try six ways to save the same 19,683 invented histories](https://fuadsn.github.io/between/#extra/none). Even adding the previous label, the second-last change time and the total number of changes leaves **11,688** histories with more than one possible return count. In [one record](https://fuadsn.github.io/between/#extra/three/HNRNRNRNH), 43 histories match all ten fields and allow one, two, three or four returns.

Pick a dot or move with the arrows. Page Up and Page Down switch the final status. Open a row to replay an example. Each sequence counts once; the [experiment](docs/fields.md) assigns no probabilities to real notes.

## Check it yourself

With Node 22+, the comparison needs no dependencies or data download:

```sh
git clone https://github.com/fuadsn/between.git
cd between
node tools/history.js
node tools/history.js HHHRH HNHRH
node tools/history.js HRHRH --json
node --test tests/oracle.test.js tests/invariants.test.js tests/compatible.test.js
```

The `HNHRH` comparison exits 1 because `latestAt` differs. The JSON command lists all four histories that fit `HRHRH`.

- **Verify the rows.** [Check the clocks and departures in DuckDB](docs/sql.md), or [rebuild the counts with Python and AWK](docs/data.md). The UTC creation window covers 2,379,074 notes, August 2024 through November 2026. There is also an [exploratory check of short timestamp gaps](docs/gaps.md).
- **Verify the model.** [Rebuild the reference](docs/updater.md) with X’s Python function. The JavaScript model matches all **29,523 histories** of one to nine scoring steps under the stated initialization. This tests how final statuses are saved. It does not establish which ratings could produce them.
- **Check the history of the code.** The same logic for these seven fields appears in [210 public commits](docs/revisions.md) from July 2024 to December 2026. X develops the scorer internally, so the public history cannot certify a particular production run.
- **Count longer histories.** [Solve any seven-field record](docs/compatible.md) on a fixed schedule of up to 64 steps. One [family of examples](docs/count.md) has exactly **2,305,843,009,213,693,952** compatible histories at 64 steps, with 1 to 31 returns. Real scoring schedules are unknown.

On the site, **Method → Run 29,523 checks** compares the JavaScript cases with the Python digests. **Recount the original ZIP** verifies the file hash, rebuilds all 28 months and 852 days, and checks each month’s departures locally. The dated download may expire. An exact recount requires those original bytes; [later exports can be compared separately](docs/data.md).

## Run locally

Use Node 22+ and Python 3.11+. On a fresh Linux machine, add `--with-deps` to `playwright install`.

```sh
npm ci
npm run build
npm test
python3 -m unittest discover -s tests -p 'test_*.py'
npx playwright install chromium firefox webkit
npm run test:browser
npm run check
```

Open `dist/index.html` directly, or use `npm start` for localhost. Set `BETWEEN_ZIP` to the original archive’s absolute path to include the full-file tests. `npm run screenshots` regenerates the cover and three exported illustrations from the built page.

The HTML contains the scripts, worker, typefaces, artwork and aggregates. No analytics or external assets load. With JavaScript disabled, you can still read the finding, all 28 monthly rows, the September–December comparison, the example histories, the six field counts and the method.

Use Tab to move between controls and the arrow keys to change a choice. The monthly table sorts by the underlying fractions before rounding. Download the daily or monthly counts as CSV, or save any chart, comparison, replay or field experiment as a PNG. Printing keeps the selections and their links.

The [paper comparison](docs/reader-test.md) proposed for the original edition has not been run. It tests folded cards against a table, and provides no evidence about how readers understand this site.

## Credits

An independent investigation by [Fuad](https://github.com/fuadsn). No affiliation with X.

- [Original code and artwork](LICENSE) · MIT. The [opening threads](src/threads.js) and [monthly arches](src/skyline.js) are drawn from the aggregate counts.
- Data: [X Community Notes](https://x.com/i/communitynotes/download-data), 30 December 2026 release and [29 December for the one-day comparison](docs/clocks.md#one-day-apart). The repository contains aggregates and synthetic examples. Raw records stay outside the project.
- [Status model](src/history.js): independent implementation of seven fields from [X Corp.’s Community Notes scorer](https://github.com/twitter/communitynotes/tree/2fd4b7f37488c465577aada358382dd04d79fcbd), published under [Apache 2.0](docs/apache-2.0.txt). The reference generator reads a verified local copy of the upstream source.
- [Schibsted Grotesk](https://www.npmjs.com/package/@fontsource-variable/schibsted-grotesk/v/6.0.1) and [IBM Plex Mono](https://github.com/IBM/plex/blob/63f350c122ddcf6d36be39d1a363bb623e45533a/packages/plex-mono/fonts/split/woff2/IBMPlexMono-Medium-Latin1.woff2) · [SIL Open Font License notices](public/fonts).
