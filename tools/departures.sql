-- Count notes, not switches. Start with every first Helpful, including
-- notes whose last status is Needs More Ratings or Not Helpful.
--
--   unzip -p history.zip | duckdb -csv -f departures.sql
--
-- On the pinned file, ended_nmr + ended_not_helpful + inferred_returns
-- equals later_changes in every month. Check exceptions before adding.
CREATE TEMP MACRO ms(raw) AS
  CASE WHEN regexp_full_match(raw, '[1-9][0-9]{12}') THEN raw::BIGINT END;

WITH notes AS (
  SELECT
    make_timestamp_ms(coalesce(ms(createdAtMillis),
      error('Invalid createdAtMillis')::BIGINT))  AS created,
    firstNonNMRStatus                           AS first_label,
    currentStatus                               AS last_label,
    ms(timestampMillisOfFirstNonNMRStatus)      AS first_ms,
    ms(timestampMillisOfMostRecentStatusChange) AS change_ms,
    ms(timestampMillisOfCurrentStatus)          AS score_ms
  FROM read_csv('/dev/stdin', delim = '\t', header = true, all_varchar = true,
                quote = '', escape = '', comment = '')
), first_helpful AS (
  SELECT *, strftime(created, '%Y-%m') AS month,
    last_label = 'CURRENTLY_RATED_HELPFUL' AS ends_helpful
  FROM notes
  WHERE created >= TIMESTAMP '2024-08-01' AND created < TIMESTAMP '2026-12-01'
    AND first_label = 'CURRENTLY_RATED_HELPFUL'
)
SELECT
  coalesce(month, 'ALL') AS created_month,
  count(*) AS first_helpful,
  countif(last_label = 'NEEDS_MORE_RATINGS') AS ended_nmr,
  countif(last_label = 'CURRENTLY_RATED_NOT_HELPFUL') AS ended_not_helpful,
  countif(ends_helpful AND change_ms > first_ms) AS inferred_returns,
  countif(ends_helpful AND change_ms = first_ms) AS no_later_change,
  -- Direct check, independent of the last status.
  countif(change_ms > first_ms) AS later_changes,
  countif(last_label IS NULL OR last_label NOT IN (
      'CURRENTLY_RATED_HELPFUL', 'CURRENTLY_RATED_NOT_HELPFUL', 'NEEDS_MORE_RATINGS')
    OR first_ms IS NULL OR change_ms IS NULL OR score_ms IS NULL
    OR first_ms > change_ms OR change_ms > score_ms
    OR (NOT ends_helpful AND change_ms = first_ms)) AS exceptions
FROM first_helpful
GROUP BY ROLLUP (month)
ORDER BY grouping(month), month;
