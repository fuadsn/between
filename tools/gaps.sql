-- Exploratory follow-up. Same creation cohort as clocks.sql, grouped here
-- by FIRST HELPFUL time. Run after checking the pinned digest and clocks.
-- unzip -p history.zip | duckdb -csv -f tools/gaps.sql
CREATE TEMP MACRO ms(raw) AS
  CASE WHEN regexp_full_match(raw, '[1-9][0-9]{12}') THEN raw::BIGINT END;

WITH stamps AS (
  SELECT
    make_timestamp_ms(coalesce(ms(createdAtMillis),
      error('Invalid createdAtMillis')::BIGINT)) AS created,
    ms(timestampMillisOfFirstNonNMRStatus) AS first_ms,
    ms(timestampMillisOfMostRecentStatusChange) AS change_ms
  FROM read_csv('/dev/stdin', delim = '\t', header = true, all_varchar = true,
                quote = '', escape = '', comment = '')
  WHERE firstNonNMRStatus = 'CURRENTLY_RATED_HELPFUL'
    AND currentStatus = 'CURRENTLY_RATED_HELPFUL'
), gaps AS (
  SELECT CASE
    WHEN make_timestamp_ms(first_ms) < TIMESTAMP '2025-03-01' THEN '1. Through Feb 2025'
    WHEN make_timestamp_ms(first_ms) < TIMESTAMP '2025-12-01' THEN '2. Mar-Nov 2025'
    ELSE '3. From Dec 2025'
  END AS first_helpful, change_ms - first_ms AS gap_ms
  FROM stamps
  WHERE created >= TIMESTAMP '2024-08-01' AND created < TIMESTAMP '2026-12-01'
    AND change_ms > first_ms
)
SELECT first_helpful, count(*) AS later_changes,
  count(*) FILTER (gap_ms <=  30 * 60000) AS within_30m,
  count(*) FILTER (gap_ms <=  60 * 60000) AS within_60m,
  count(*) FILTER (gap_ms <=  90 * 60000) AS within_90m,
  count(*) FILTER (gap_ms <= 120 * 60000) AS within_120m,
  count(*) FILTER (gap_ms <= 180 * 60000) AS within_180m,
  count(*) FILTER (gap_ms <= 360 * 60000) AS within_360m
FROM gaps GROUP BY first_helpful ORDER BY first_helpful;
