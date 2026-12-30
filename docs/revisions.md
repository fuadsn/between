# Did the update rule change?

Not on X's public `main` branch. From 5 July 2024 to 18 December 2026, its 210
first-parent commits contain **12 distinct versions** of the updater file, but
**one version of the logic** that saves the seven status fields.

## Run

From the project root:

```sh
git clone --bare --single-branch --branch main \
  https://github.com/twitter/communitynotes.git /path/to/communitynotes.git
python3 -I -B tools/revisions.py /path/to/communitynotes.git
```

Python 3.11+ and Git. The clone is about 130 MB; shallow or partial clones are
rejected. The script then works offline, only reads Git objects, and parses X's
Python without running it. `--show` prints the logic compared. Exit status 0
means every check passed.

## What is compared

At each first-parent commit on `main` (no other branch), from
`f1ecd2b1f307cd81f270610cb22720aed511fd42` to
`2fd4b7f37488c465577aada358382dd04d79fcbd`:

- **Last change:** set to now if the final status differs from the saved
  current one; otherwise −1 if the column is absent or empty.
- **Current status and time:** set on every update.
- **First and latest pairs:** both set on the first status other than Needs More
  Ratings. The latest pair is set again only when such a status differs from it.
- **Exits:** three returns, one exception and two assertions. Two returns skip
  the first and latest pairs after the other writes: a missing scored creation
  time, or creation before the 2022 tombstone cutoff.
- **Around it:** the whole batch function, which picks one clock value per run,
  and the 11 constants naming these columns and limits (37 versions of that
  file, one set of values).

Writes to other columns, including locks, are ignored only if they cannot affect
the above. Anything unrecognized counts as a difference. The commit before the
range, which lacks last-change tracking, must differ.

## Representative revisions

- [July 2024](https://github.com/twitter/communitynotes/blob/f1ecd2b1f307cd81f270610cb22720aed511fd42/sourcecode/scoring/note_status_history.py#L91-L167)
- [September 2024, to the 17th](https://github.com/twitter/communitynotes/blob/2d6d6a5596dc3ff393a3e1362e8e94d0427d75c0/sourcecode/scoring/note_status_history.py#L112-L190), then [this](https://github.com/twitter/communitynotes/blob/160a400d278670116ed1334e0f8988f3bf75e574/sourcecode/scoring/note_status_history.py#L112-L194)

On 1 July 2025 the file moved, unchanged, from `sourcecode/scoring/` to
`scoring/src/scoring/`.

## What this does not show

- **What ran in production.** X develops the scorer in
  [a separate internal repository](https://github.com/twitter/communitynotes/blob/2fd4b7f37488c465577aada358382dd04d79fcbd/README.md?plain=1#L41).
  Commit dates are not deployment dates: a
  [code comment](https://github.com/twitter/communitynotes/blob/f1ecd2b1f307cd81f270610cb22720aed511fd42/sourcecode/scoring/note_status_history.py#L96)
  dates tracking to 2 July 2024, before it reached `main`.
- **Whether the inputs were right.** How final statuses are chosen, which notes
  are rescored, how rows are joined, and any other writer or repair are not compared.
