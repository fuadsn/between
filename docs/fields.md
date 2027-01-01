# Three more fields, same blind spot

`HNRNH` returns to Helpful (H) once. `HRHNH` returns twice. Both save the same
[seven fields](updater.md), and they still match if you also save:

* the label before the last change: N (Not Helpful)
* the time of the second-last change: 4
* the total number of changes: 5

[Compare the pair in the lab](https://fuadsn.github.io/between/#lab/HNRNH/HRHNH).
Add the same ending to both and they keep matching, one return apart.

Each letter is the final status at one scoring instant. R is Needs More
Ratings. A return is any entry into H after the first, wherever the history
ends. Every history here is invented.

## When counting changes works

`HHHHHRH`, `HHHRHRH` and `HRHRHRH` return once, twice and three times. They
share all seven fields, the label before the last change (R) and the time of
the second-last change (6). Only the number of changes differs: 3, 5 and 7.
Compare [one return with two](https://fuadsn.github.io/between/#lab/HHHHHRH/HHHRHRH)
or [one with three](https://fuadsn.github.io/between/#lab/HHHHHRH/HRHRHRH).

In all three, the first and latest non-R pairs are the same H at the same
time, and the current status is H. An N after that first H would have replaced
the latest pair, and the next H would have given it a later time. So there was
no N, and the labels only alternate between R and H. Reaching the first H takes
one change. Each return takes two more, out to R and back:

**changes = 1 + 2 × returns**

## When it doesn't

N breaks that rhythm. After its first H, `HNRNH` spends four changes on one
trip away: N, R, N, H. `HRHNH` spends four on two trips: R, H, then N, H. The
totals agree and the returns don't. The latest pair is H at 5, not H at 1, so
the formula above doesn't apply.

If N comes first, even “did it ever return?” can stay open. `NRNH` never
returns and `NHNH` returns once, yet the seven fields and all three additions
match. [Compare them](https://fuadsn.github.io/between/#lab/NRNH/NHNH).

## Four counts for the same record

[Inspect `HNRNRNRNH` with all three additions](https://fuadsn.github.io/between/#extra/three/HNRNRNRNH).
The first decision is H at step 1. The latest decision, last score and
last change all land on H at step 9. The previous label is N, the
second-last switch is at step 8 and all nine scores change the status.

**43 histories match all ten fields.** One returns once, ten return twice,
24 return three times and eight return four times. Here is one of each:

```text
HNRNRNRNH   step 9
HNHNRNRNH   steps 3, 9
HNHNHNRNH   steps 3, 5, 9
HNHNHNHNH   steps 3, 5, 7, 9
```

Four is the most possible in nine steps: it takes one score to enter H
and at least two more per return. In the first history, the switches
between N and R fill the same steps as the extra trips to H in the last.

[![The three maps show the histories with more than one possible return count: 4,585 ending H, 3,338 ending R and 3,765 ending N.](experiment.png)](https://fuadsn.github.io/between/#extra/three/HNRNRNRNH)

## Why entries or exits are enough

Returns are entries into H minus one, or zero if the note was never H.
[Counting entries](https://fuadsn.github.io/between/#extra/entries)
settles the question by definition. Its zeros below follow from that rule.

Exits from H work too. Every entry has a matching exit, except one still open
at the end. The current status is already saved and says whether one is open:
entries = exits + 1 if it is H, otherwise entries = exits.

## Counting the starting R

The note already holds R before instant 1. That R is not a change, and neither
is scoring R again. Leaving it is. `H` and `RRH` each have one change, with R
before it. With no second-last change, its time is −1. `RRR` has no changes and
no label before the last one.

A brand-new note is different: its first score
[always counts as a change](updater.md), even in R. These counts leave that
case out.

## All nine-step histories

There are 3⁹ = 19,683 ways to fill nine instants with H, R or N. A row is one
distinct combination of saved values. It is ambiguous if its histories have
more than one return count.

| Saved | Distinct rows | Ambiguous rows | Histories in them |
| --- | ---: | ---: | ---: |
| Seven fields only | 737 | 344 | 18,010 |
| + label before the last change | 835 | 394 | 17,946 |
| + time of the second-last change | 1,661 | 550 | 17,406 |
| + number of changes | 2,041 | 424 | 12,790 |
| + all three | 3,815 | 710 | 11,688 |
| + entries into H | 1,220 | 0 | 0 |

Compare the last column. An extra field can split one ambiguous row into
several, so the count of ambiguous rows can rise while fewer histories stay
ambiguous.

On the [seven-field map](https://fuadsn.github.io/between/#extra/none),
the last score picks one of three squares. The eight earlier scores determine
a dot in that 81 × 81 square. Read H, R and N as 0, 1 and 2 in base three.
Steps 1, 3, 5 and 7 give the column from the left; 2, 4, 6 and 8 give the
row from the top. Both start at zero. The same history stays in the same
place as you change the fields. Gold means several return counts fit; blue
means only one fits, even if more than one history matches.

Try [the seven fields for `HHHHHHHRH`](https://fuadsn.github.io/between/#extra/none/HHHHHHHRH).
64 histories fit. [Add the change count](https://fuadsn.github.io/between/#extra/changes/HHHHHHHRH)
and seven remain, each with one return. The small bars show the share of
matching histories with each count. Open a row to replay an example in the
lab, which always displays the original seven fields.

**These are not likelihoods.** Each possible string is listed once, however
plausible it is. Many also share a beginning, so one short collision is counted
again under every shared ending. Nothing here measures how often real notes
return, or how often a real row is ambiguous.

The [updater model](updater.md) covers modern, unlocked notes scored once at
each distinct instant. This page compares what those records can tell apart. It
does not propose a change to them.

## Reproduce

With Node 22+, from the project root:

```sh
node tools/fields.js
node --test tests/fields.test.js
```

The tool prints this table and the examples. It reads no note data and makes no
requests. The tests replay all 19,683 histories step by step and check the
table, formulas and lab links on this page.
