-- One question, three clocks: of notes rated Helpful first and last,
-- how many have a timestamp strictly later than first Helpful?
--
--   unzip -p history.zip | duckdb -csv -f clocks.sql
--
-- Reads X's noteStatusHistory TSV on stdin; prints aggregates only.

CREATE TEMP MACRO ms(raw) AS  -- 13-digit epoch milliseconds, otherwise NULL
  CASE WHEN regexp_full_match(raw, '[1-9][0-9]{12}') THEN raw::BIGINT END;

WITH notes AS (
  SELECT
    make_timestamp_ms(coalesce(ms(createdAtMillis),
      error('Invalid createdAtMillis')::BIGINT))    AS created,  -- UTC
    firstNonNMRStatus                               AS first_label,
    mostRecentNonNMRStatus                          AS latest_label,
    currentStatus                                   AS current_label,
    ms(timestampMillisOfFirstNonNMRStatus)          AS first_ms,
    ms(timestampMillisOfLatestNonNMRStatus)         AS latest_ms,
    ms(timestampMillisOfMostRecentStatusChange)     AS change_ms,
    ms(timestampMillisOfCurrentStatus)              AS score_ms
  FROM read_csv('/dev/stdin', delim = '\t', header = true, all_varchar = true,
                quote = '', escape = '', comment = '')
), cohort AS (
  SELECT *,
    strftime(created, '%Y-%m')                                    AS month,
    first_label = 'CURRENTLY_RATED_HELPFUL'                       AS was_helpful,
    was_helpful AND current_label = 'CURRENTLY_RATED_HELPFUL'     AS both_ends
  FROM notes
  WHERE created >= TIMESTAMP '2024-08-01' AND created < TIMESTAMP '2026-12-01'
)
SELECT
  coalesce(month, 'ALL')                                          AS created_month,
  count(*)                                                        AS notes,
  count(*) FILTER (was_helpful)                                   AS first_helpful,
  count(*) FILTER (both_ends)                                     AS both_helpful,
  -- The same notes and the same strict comparison; only the clock differs.
  count(*) FILTER (both_ends AND latest_ms > first_ms)            AS latest_non_nmr_later,
  count(*) FILTER (both_ends AND change_ms > first_ms)            AS last_change_later,
  count(*) FILTER (both_ends AND score_ms  > first_ms)            AS current_score_later,
  -- Checks: expect both_helpful, then 0.
  count(*) FILTER (both_ends AND latest_label = first_label
                             AND latest_ms = first_ms)            AS same_first_latest,
  count(*) FILTER (both_ends AND (first_ms IS NULL OR latest_ms IS NULL
                   OR change_ms IS NULL OR score_ms IS NULL))     AS bad_times
FROM cohort
GROUP BY ROLLUP (month)
ORDER BY grouping(month), month;
