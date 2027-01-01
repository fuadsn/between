# Check it in SQL

Run two DuckDB checks directly against X’s file, independently of the app.
The first asks: of notes whose first status other than Needs More Ratings (NMR) was
Helpful, and whose last recorded status is Helpful, how many have a timestamp **strictly later
than first Helpful**? The answer depends on the clock.

| Output column | Compared with first Helpful | September 2024 | All 28 months |
| --- | --- | ---: | ---: |
| `latest_non_nmr_later` | `timestampMillisOfLatestNonNMRStatus` | 0 | 0 |
| `last_change_later` | `timestampMillisOfMostRecentStatusChange` | 1,332 | 34,385 |
| `current_score_later` | `timestampMillisOfCurrentStatus` | 6,345 | 202,709 |

## Run

Get X's [30 December 2026 status history ZIP](https://ton.twimg.com/birdwatch-public-data/2026/12/30/noteStatusHistory/noteStatusHistory-00000.zip)
(200 MB; the link may expire), save it as `history.zip`, and put
[`clocks.sql`](../tools/clocks.sql) and [`departures.sql`](../tools/departures.sql) beside it. With the
[DuckDB CLI](https://duckdb.org/docs/installation/) on macOS or Linux:

```sh
echo "6aacc679fd886861ff3a0f0f3a193cd477dabb727aebab926f9ddb9adbf42b5d  history.zip" | shasum -a 256 -c -
unzip -p history.zip | DUCKDB_AGENT_MODE=0 duckdb -csv -f clocks.sql
```

Continue only if the first command prints `history.zip: OK`. To avoid
installing DuckDB, replace `duckdb` with `uvx --from duckdb-cli==2.0.1 duckdb`.

The query streams the TSV without extracting it to disk and prints one row per
UTC creation month, August 2024 through November 2026, then `ALL`. No note
IDs, text or individual records are printed. Expect these two rows among the 29:

```csv
created_month,notes,first_helpful,both_helpful,latest_non_nmr_later,last_change_later,current_score_later,same_first_latest,bad_times
2024-09,79412,8367,6345,0,1332,6345,6345,0
ALL,2379074,250362,202709,0,34385,202709,202709,0
```

`same_first_latest` equals `both_helpful` in every month: the first and latest
non-NMR label **and** time are identical, so that pair cannot reveal the later
changes. `bad_times` counts matching notes where any of the four compared times
is not a 13-digit integer. It is 0 throughout. An invalid creation time stops
the query.

## Count departures

The second query keeps **every note first rated Helpful**, including those
that ended on NMR or Not Helpful. With the same verified ZIP:

```sh
unzip -p history.zip | DUCKDB_AGENT_MODE=0 duckdb -csv -f departures.sql
```

Three of the 29 output rows:

```csv
created_month,first_helpful,ended_nmr,ended_not_helpful,inferred_returns,no_later_change,later_changes,exceptions
2024-09,8367,2022,0,1332,5013,3354,0
2024-12,12222,3007,2,4129,5084,7138,0
ALL,250362,47634,19,34385,168324,82038,0
```

Check `exceptions` before interpreting a row. It flags an unknown last
status, invalid timestamps, reversed chronology or a note ending outside
Helpful with the change time equal to first Helpful. It is zero in all 28
months of the pinned export.

`later_changes` counts notes where the last change came after first Helpful,
regardless of final status. In every month this equals
`ended_nmr + ended_not_helpful + inferred_returns`. The first two groups
ended elsewhere. The third ended Helpful after a later switch. Even a note
that left several times contributes only once to the [lower bound](data.md#pinned-denominators).

## Without the ZIP

Try the same query on 18 invented notes from the project root:

```sh
python3 tests/test_sql.py | DUCKDB_AGENT_MODE=0 duckdb -csv -f tools/clocks.sql
python3 tests/test_sql.py | DUCKDB_AGENT_MODE=0 duckdb -csv -f tools/departures.sql
python3 -B -m unittest discover -s tests -p 'test_sql.py'
```

Two notes fall outside the date window. The remaining 16 include repeated
scores, both kinds of departure and deliberately missing fields. These
examples check how the clocks behave. Reproducing the published totals
requires the original archive. Set `DUCKDB` to the path of the CLI if it
is outside your `PATH`; otherwise the SQL tests skip when it is unavailable.

## What the counts mean

- **A column name differs.** X's [data dictionary](https://github.com/twitter/communitynotes/blob/2fd4b7f37488c465577aada358382dd04d79fcbd/documentation/under-the-hood/download-data.md)
  says `latestNonNMRStatus`; the file's header says `mostRecentNonNMRStatus`.
  The query uses the header.
- **A return is inferred.** Leaving Helpful for NMR and
  returning is an [inference from X's published updater](invariants.md). The
  file does not show when a note left, for how long, or how many times.
- **Rescoring can preserve the same status.** For 168,324 of the 202,709
  notes, the last score is later than first Helpful while the last change
  time equals first Helpful.
- **This is one snapshot.** Older months have had longer to change, so months
  have unequal follow-up. Another release can give different counts.

## Check uniqueness

The main query counts rows. Check the whole file separately, reading IDs as
strings to avoid rounding. Both counts are **3,701,126**. This includes the
rows outside the 28 creation months.

```sh
unzip -p history.zip | DUCKDB_AGENT_MODE=0 duckdb -csv -c "
SELECT count(*) AS rows, count(distinct noteId) AS distinct_notes
FROM read_csv('/dev/stdin', delim='\t', header=true, all_varchar=true, quote='', escape='');"
```

## Tested

For `clocks.sql` on the full pinned ZIP, all 28 months and the total matched
[`cohort.json`](../data/cohort.json) and [`clocks.json`](../data/clocks.json).
DuckDB read all 3,701,126 data rows. DuckDB CLI 1.4.4, 1.5.0 and 2.0.1
gave identical output with UnZip 6.00 on macOS 26.1 (arm64). On 2.0.1 the query
took about 5 seconds. The separate departure check used DuckDB CLI 2.0.1.
