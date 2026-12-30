"""Compare X's status updater across its public main branch. Parses source; never runs it."""

import argparse
import ast
import os
import subprocess
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

FIRST = "f1ecd2b1f307cd81f270610cb22720aed511fd42"  # adds last-change tracking
LAST = "2fd4b7f37488c465577aada358382dd04d79fcbd"  # the revision Between pins
FOLDERS = "sourcecode/scoring", "scoring/src/scoring"  # before and after the move
FUNCTIONS = ["_update_single_note_status_history", "update_note_status_history"]
FIELDS = {"firstNonNMRLabelKey", "timestampMillisOfNoteFirstNonNMRLabelKey",
          "mostRecentNonNMRLabelKey", "timestampMillisOfNoteMostRecentNonNMRLabelKey",
          "currentLabelKey", "timestampMillisOfNoteCurrentLabelKey",
          "timestampMillisOfMostRecentStatusChangeKey"}
INPUTS = {"finalRatingStatusKey", "createdAtMillisKey", "needsMoreRatings",
          "deletedNoteTombstonesLaunchTime"}  # guards read these, so never ignore a write
NAMES = {"mergedNote", "c", "np", "pd", "currentTimeMillis", "newScoredNotesSuffix", "Exception"}
READ_ONLY = {"pd.isna", "pd.notna", "rule.get_name", "int"}


def git(repo, *args, stdin=None):
    """Run a read-only query: no locks, fetches, replaced objects or parent repositories."""
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env |= {"GIT_OPTIONAL_LOCKS": "0", "GIT_NO_LAZY_FETCH": "1", "GIT_ALLOW_PROTOCOL": "none",
            "GIT_NO_REPLACE_OBJECTS": "1", "GIT_CEILING_DIRECTORIES": str(repo.parent)}
    return subprocess.run(["git", "-C", str(repo), *args], input=stdin, env=env,
                          check=True, capture_output=True).stdout


def locate(repo, commits, name):
    """Return one (folder, blob) per commit; exactly one known path must exist in each."""
    asked = [(commit, folder) for commit in commits for folder in FOLDERS]
    names = "".join(f"{commit}:{folder}/{name}\n" for commit, folder in asked).encode()
    reply = git(repo, "cat-file", "--batch-check", stdin=names).decode().splitlines()
    hits = [(*ask, line.split()[0]) for ask, line in zip(asked, reply, strict=True)
            if line.split()[1] == "blob"]
    if [commit for commit, *_ in hits] != list(commits):
        raise ValueError(f"expected one {name} per commit")
    return [(folder, blob) for _, folder, blob in hits]


def read_only(node):
    return all(ast.unparse(n.func) in READ_ONLY if isinstance(n, ast.Call)
               else not isinstance(n, (ast.NamedExpr, ast.Await, ast.Yield, ast.YieldFrom))
               for n in ast.walk(node))


def unrelated(target):
    """A local name, or mergedNote[c.X] where X is neither a saved field nor a guard input."""
    key = ast.unparse(target).removeprefix("mergedNote[c.").removesuffix("]")
    return key.isidentifier() and key not in NAMES | FIELDS | INPUTS


def relevant(body):
    """Drop only what provably leaves the seven fields and their guards alone. Keep the rest."""
    kept = []
    for node in body:
        if isinstance(node, ast.Expr) and isinstance(node.value, ast.Constant):
            continue  # docstring
        if (isinstance(node, ast.Assign) and read_only(node.value)
                and all(map(unrelated, node.targets))):
            continue
        if isinstance(node, ast.If):
            node.body, node.orelse = relevant(node.body), relevant(node.orelse)
            if not node.body and not node.orelse and read_only(node.test):
                continue
            node.body = node.body or [ast.Pass()]
        kept.append(node)
    return kept


def logic(source):
    """Return the imports, relevant updater statements and whole batch wrapper, plus a tally."""
    tree = ast.parse(source)
    found = [n for n in tree.body if getattr(n, "name", None) in FUNCTIONS]
    if [n.name for n in found] != FUNCTIONS:
        raise ValueError("updater functions missing, duplicated or reordered")
    found[0].body = relevant(found[0].body)
    nodes = list(ast.walk(found[0]))
    if stray := {n.id for n in nodes if isinstance(n, ast.Name)} - NAMES:
        raise ValueError(f"guards depend on unchecked names: {sorted(stray)}")
    imports = [n for n in tree.body if isinstance(n, (ast.Import, ast.ImportFrom))
               and {a.asname or a.name for a in n.names} & {"c", "np", "pd", "time"}]
    writes = [ast.unparse(n) for n in nodes if isinstance(getattr(n, "ctx", None), ast.Store)]
    kinds = Counter(type(n).__name__ for n in nodes)
    return "\n\n".join(map(ast.unparse, imports + found)), (
        f"{len(writes)} writes to {len(set(writes))} fields, {kinds['Return']} returns, "
        f"{kinds['Raise']} raise, {kinds['Assert']} asserts")


def constants(source):
    """The 11 constants used, plus any other constant that shares one of their values."""
    rows = {ast.unparse(n.targets[0]): ast.unparse(n.value)
            for n in ast.parse(source).body if isinstance(n, ast.Assign)}
    used = {rows.get(name, "missing") for name in FIELDS | INPUTS}
    return "\n".join(sorted(f"{name} = {value}" for name, value in rows.items() if value in used))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("upstream", type=Path, help="local full clone of twitter/communitynotes")
    parser.add_argument("--show", action="store_true", help="print the logic compared")
    args = parser.parse_args()
    repo = args.upstream.resolve()
    rows = git(repo, "rev-list", "--first-parent", "--reverse", "--parents", "--timestamp",
               f"{FIRST}^..{LAST}").decode().splitlines()
    dates, commits, parents = zip(*(row.split()[:3] for row in rows))
    if (commits[0], commits[-1], parents[1:]) != (FIRST, LAST, commits[:-1]):
        raise ValueError("not one unbroken first-parent range")
    days = [datetime.fromtimestamp(int(d), timezone.utc).date() for d in dates]
    before, *files = locate(repo, parents[:1] + commits, "note_status_history.py")
    config = locate(repo, commits, "constants.py")
    text = {b: logic(git(repo, "cat-file", "blob", b)) for b in {b for _, b in [before, *files]}}
    names = {b: constants(git(repo, "cat-file", "blob", b)) for b in {b for _, b in config}}
    kinds, sets = list(dict.fromkeys(text[b] for _, b in files)), set(names.values())
    print(f"{len(commits)} first-parent commits, {days[0]} to {days[-1]}\n"
          f"{len({b for _, b in files})} distinct updater files, {len(kinds)} distinct logic\n"
          f"{len(names)} distinct constants files, {len(sets)} distinct set of "
          f"{names[config[-1][1]].count(' = ')} constants\nLogic A: {kinds[0][1]}\n"
          f"Before the range: {text[before[1]][1]}\n\nFrom        Commit   File     Logic  Folder")
    for i, (folder, blob) in enumerate(files):
        if not i or files[i - 1] != (folder, blob):
            letter = chr(65 + kinds.index(text[blob]))
            print(f"{days[i]}  {commits[i][:7]}  {blob[:7]}  {letter:5}  {folder}")
    if args.show:
        print("", names[config[-1][1]], "", kinds[-1][0], sep="\n")
    complete = all(f"mergedNote[c.{name}] = " in kinds[-1][0] for name in FIELDS)
    return not (len(kinds) == len(sets) == 1 and complete and text[before[1]] not in kinds)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (ValueError, subprocess.CalledProcessError) as error:
        sys.exit(f"Is this a full clone? {getattr(error, 'stderr', b'').decode().strip() or error}")
