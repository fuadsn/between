# Nine months without a short recorded gap

Of the 34,385 matching Helpful records with a later change, **4,870** first
earned Helpful between March and November 2025. In that group the time from
first Helpful to the last status change always exceeded three hours.
Shorter gaps appear both before and after those nine months.

This is an exploratory split chosen after inspecting the data. Each column
counts positive gaps up to and including its threshold. The thresholds overlap.

| First Helpful, UTC | Later changes | ≤30 min | ≤1 h | ≤90 min | ≤2 h | ≤3 h | ≤6 h |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Through Feb 2025 | 17,236 | 0 | 212 | 578 | 932 | 1,475 | 2,972 |
| Mar–Nov 2025 | 4,870 | 0 | 0 | 0 | 0 | 0 | 376 |
| From Dec 2025 | 12,279 | 0 | 0 | 24 | 135 | 344 | 1,207 |

The sample is still notes **written** from August 2024 through November
2026 with Helpful at both ends and a later change. Here the grouping date
is the **first Helpful decision**. A note written in February can first earn
Helpful in March. Grouping by creation date instead gives the 212 gaps of
at most an hour among 17,251 earlier changes and zero among 17,134 later ones
in [the monthly counts](../data/cohort.json).

## The missing timestamp

Suppose first Helpful was at 08:00 and the last change back to Helpful
was at 12:00. Losing Helpful at 08:01 or at 11:59 gives the same four-hour
gap. Another switch can overwrite the last change, hiding an earlier short
gap. The file cannot measure time away.

Follow-up differs by month, and the split does not identify a policy change.
For example, X’s [March 2025 documentation update](https://github.com/twitter/communitynotes/commit/20455eb83c9e7267ba1157afc434a27165dc07e6)
describes a delay **before** a note becomes Helpful. Our interval begins with
the first Helpful decision. The shared three-hour figure cannot explain the
pattern on its own.

## Reproduce

Run the [archive and clock checks](sql.md) first. From the project root:

```sh
unzip -p /path/to/history.zip | duckdb -csv -f tools/gaps.sql
```

The three denominators sum to 34,385. The query emits only the table above.
