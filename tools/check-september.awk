# 2026-12-30 export. Use a shell with pipefail to catch unzip errors:
# unzip -p history.zip | LC_ALL=C awk -f tools/check-september.awk
BEGIN {
    FS = OFS = "\t"
    helpful = "CURRENTLY_RATED_HELPFUL"
    nmr = "NEEDS_MORE_RATINGS"
}

function millis(t) { return length(t) == 13 && t ~ /^[1-9][0-9]*$/ }
function decided(s) { return s == helpful || s == "CURRENTLY_RATED_NOT_HELPFUL" }

NR == 1 {
    width = NF
    for (i = 1; i <= NF; i++) {
        if ($i == "" || ($i in col)) bad++
        col[$i] = i
    }
    id = col["noteId"]
    created = col["createdAtMillis"]
    first = col["firstNonNMRStatus"]
    start = col["timestampMillisOfFirstNonNMRStatus"]
    current = col["currentStatus"]
    change = col["timestampMillisOfMostRecentStatusChange"]
    latest = col["mostRecentNonNMRStatus"]
    stamp = col["timestampMillisOfLatestNonNMRStatus"]
    if (!id || !created || !first || !start || !current || !change || !latest || !stamp) bad++
    if (bad) exit 1
    next
}

NF != width || !millis($created) || $id !~ /^[1-9][0-9]*$/ { bad++; next }
$created < 1725148800000 || $created >= 1727740800000 { next }

{
    # Never convert a 64-bit note ID to an AWK number.
    if (seen["id:" $id]++) { duplicates++; next }
    total++
    if ($first == "") {
        if ($start != "" || $latest != "" || $stamp != "" || $current != nmr) bad++
        next
    }
    if (!decided($first) || !decided($latest) || (!decided($current) && $current != nmr) ||
        !millis($start) || !millis($stamp) || !millis($change) ||
        $start < $created || $stamp < $start || $change < $stamp) {
        bad++
        next
    }
    if ($first != helpful) next
    firstHelpful++
    if ($current == nmr) nowNmr++
    if ($current != helpful) next
    both++
    gap = $change - $start
    if (gap <= 0) next
    later++
    if ($latest == helpful && $stamp == $start) unchanged++
    if (gap <= 3600000) hour++
    if (gap >= 86400000) day++
}

END {
    # Check the entire file length in rows so a matching prefix cannot pass.
    rows = NR ? NR - 1 : 0
    print "rows", rows
    print "malformed", bad + 0
    print "duplicates", duplicates + 0
    print "september", total + 0
    print "first_helpful", firstHelpful + 0
    print "first_helpful_now_nmr", nowNmr + 0
    print "both_helpful", both + 0
    print "later_change", later + 0
    print "no_later_change", both - later
    print "later_unchanged_pair", unchanged + 0
    print "later_within_hour", hour + 0
    print "later_at_least_day", day + 0
    if (rows != 3701126 || bad || duplicates || total != 79412 ||
        firstHelpful != 8367 || nowNmr != 2022 || both != 6345 ||
        later != 1332 || unchanged != 1332 || hour != 16 || day != 724) exit 1
}
