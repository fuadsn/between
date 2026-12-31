# Does unfolding help readers reason about a fresh record?

**Proposed study for the original edition.** This compares folded paper cards with a table. It does not evaluate the current interactive page. No sessions have been run or reader data collected.

Allow five minutes each for 12 technical readers unfamiliar with Between, this inference and the status updater.

## Set up

Shuffle 12 envelopes, three per order:

```text
Fold A → Table B       Table B → Fold A
Fold B → Table A       Table A → Fold B
```

Call them “two reading formats.” Keep the preferred outcome and threshold private. Readers can see the format. Give a second person shuffled answers stripped of format, order and identifying details to score before revealing assignments.

Ask: “May I time your answers and keep anonymous written responses for this design decision? You can skip questions or stop anytime. No recording.” Proceed with consent. Offer large print, high contrast, keyboard or spoken reveal and linear screen-reader text. Agree on access needs first. For sequential delivery start timing after the complete row is available. Allow extra time and mark it separately.

## Make the cards

Open the [printable cards and answer sheets](reader-cards.html) locally in a browser. Print one copy first to check the folds and opacity. Page 1 contains the researcher's instructions and assignment log.

Read once: “H means Helpful. R means Needs More Ratings. First and latest refer to scores outside R. Current includes repeats. Change records the last switch of status. Each row describes a separate invented note. Times are same-day UTC.”

Print one example column per card with the caption below. For folds, keep First and Current visible. Put Latest, Change, Later and the first caption sentence inside the first crease; reveal the remainder under a second crease. Label tabs “Open” and “Continue.” Match type size, wording and order. Tables show everything immediately.

```text
Example       A          B
First         H 08:00    H 14:00
Current       H 08:40    H 14:40
Latest        H 08:00    H 14:00
Change          08:40      14:40
Later than first? Yes        Yes
```

“A later switch ending in H requires at least one return. Possible histories: HHHRH or HRHRH. Both save these fields. Exact count, departure and time away remain unknown.”

## Run twice without feedback

Allow 20 seconds to explore the assigned example, then remove it. Give only the corresponding fresh rows below, individually, in identical plain text across formats. Flip a coin independently for row order in each round. Hide the key.

```text
ID   First     Current   Latest    Change
A1   H 09:10   H 09:55   H 09:10   09:40
A2   H 10:10   H 10:55   H 10:10   10:10
B1   H 15:10   H 15:55   H 15:10   15:10
B2   H 16:10   H 16:55   H 16:10   16:40
```

Before revealing each row ask: “Since first H, must it have returned? If yes, how many times, when did it leave and how long was it away?” Start at reveal. Mark answers given within ten seconds. Then ask untimed: “Which fields tell you?” After both rows ask: “What, if anything, do we know about which sequence actually happened on the example card?” Capture wording verbatim.

## Score before comparing

Use one line per row:

```text
Code | ID | seconds | timed answers | explanation | sequence claim | pass
```

Key under [strict update rules](invariants.md), checked against the [updater tests](updater.md): A1/B2 fit HHHRHH and HRHRHH (first, +5, +10, +20, +30, +45 minutes). Require all three within ten seconds: ≥1 return; exact count unknown; departure and duration unknown. Require explanation linking both H endpoints to the later change. Last return at Change is correct. A2/B1 fit HHHHHH: require “no” within ten seconds and explanation that Change equals First despite later scoring. Mark missing answers as misses.

Count each reader once per format for passing both rows. Report both totals, readers passing only each format, first-round results and access adjustments. Proceed only with 12 complete pairs, **folds ahead by ≥3 readers** and zero readers treating any possible history as observed in either format. Otherwise keep the table and examples. Debrief after both rounds.

Practice can carry over. This small timed screen measures immediate transfer; lasting understanding, gesture usability and population effects remain open.
