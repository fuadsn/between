"""Emit the bounded history oracle from two verified local Community Notes files."""

import argparse
import ast
import hashlib
import json
from pathlib import Path
from types import ModuleType
from typing import Any, Callable

import numpy as np
import pandas as pd

REVISION = "2fd4b7f37488c465577aada358382dd04d79fcbd"
HASHES = {
    "note_status_history.py": "68042b149ee42a797f9ca98cec6dff115d132fd0370662b99867298686a68c2b",
    "constants.py": "f931f721d88ae9bacd5b421ed63bcc28a86b18d99fc5cdb992a45a91638b5dd1",
}
FUNCTION = "_update_single_note_status_history"
CREATED = 1_725_148_800_000  # 2024-09-01 UTC
MAX_LENGTH = 9  # The longest trace src/history.js accepts
EXAMPLES = ("HHH", "HRH", "HNH", "HHHRH", "HRHRH", "HNHRH", "HHHRHH", "HRHRHH")
Updater = Callable[[pd.Series, int], pd.Series]


def verified(path: Path) -> ast.Module:
    """Reject any byte difference before parsing executable source."""
    source = path.read_bytes()
    if hashlib.sha256(source).hexdigest() != HASHES[path.name]:
        raise SystemExit(f"Wrong SHA-256 for {path}; expected revision {REVISION}")
    return ast.parse(source, filename=str(path))


def load(path: Path) -> tuple[ModuleType, Updater]:
    """Load the unchanged updater and its constants without importing the scorers."""
    if path.is_dir():
        path = path / "note_status_history.py"
    if path.name != "note_status_history.py":
        raise SystemExit("Supply note_status_history.py or its parent directory")
    history = verified(path)
    history.body = [
        node
        for node in history.body
        if isinstance(node, ast.FunctionDef) and node.name == FUNCTION
    ]
    names = {
        node.attr
        for node in ast.walk(history)
        if isinstance(node, ast.Attribute)
        and isinstance(node.value, ast.Name)
        and node.value.id == "c"
    } | {"currentlyRatedHelpful", "currentlyRatedNotHelpful"}
    constants = path.with_name("constants.py")
    assignments = verified(constants)
    assignments.body = [
        node
        for node in assignments.body
        if isinstance(node, ast.Assign)
        and isinstance(node.targets[0], ast.Name)
        and node.targets[0].id in names
    ]
    c = ModuleType("constants")
    exec(compile(assignments, str(constants), "exec"), vars(c))  # nosec B102
    # No rule can lock a note aged 1–9 ms, regardless of rule membership.
    scope: dict[str, Any] = {"c": c, "pd": pd, "np": np, "RuleID": ()}
    exec(compile(history, str(path), "exec"), scope)  # nosec B102
    return c, scope[FUNCTION]


def generate(c: ModuleType, update: Updater) -> dict[str, object]:
    """Share each prefix, but give every outgoing edge its own mutable row."""
    if CREATED < c.deletedNoteTombstonesLaunchTime or MAX_LENGTH >= c.noteLockMillis:
        raise ValueError("Synthetic times outside the supported window")
    labels = {
        "H": c.currentlyRatedHelpful,
        "R": c.needsMoreRatings,
        "N": c.currentlyRatedNotHelpful,
    }
    letters = {value: key for key, value in labels.items()}
    row = pd.Series(
        np.nan,
        index=[value for name, value in vars(c).items() if name.endswith("Key")]
        + [c.timestampMinuteOfFinalScoringOutput],
        dtype=object,
    )
    row[c.createdAtMillisKey] = row[c.createdAtMillisKey + "_sn"] = CREATED
    row[c.pcrhAboveThresholdTimeKey + "_sn"] = np.nan
    row[c.currentLabelKey] = c.needsMoreRatings
    row[c.timestampMillisOfMostRecentStatusChangeKey] = -1

    def step(value: int | float) -> int | None:
        """Normalize only actual timestamps, preserving the no-change sentinel."""
        if pd.isna(value):
            return None
        return -1 if value == -1 else int(value) - CREATED

    digests = {length: hashlib.sha256() for length in range(1, MAX_LENGTH + 1)}
    examples = {}
    inspected: dict[str, pd.Series] = {}

    def visit(prefix: str, previous: pd.Series) -> None:
        for letter, label in labels.items():
            trace = prefix + letter
            length = len(trace)
            merged = previous.copy()
            merged[c.finalRatingStatusKey] = label
            result = update(merged, CREATED + length)
            record = {
                "first": letters.get(result[c.firstNonNMRLabelKey]),
                "firstAt": step(result[c.timestampMillisOfNoteFirstNonNMRLabelKey]),
                "latest": letters.get(result[c.mostRecentNonNMRLabelKey]),
                "latestAt": step(
                    result[c.timestampMillisOfNoteMostRecentNonNMRLabelKey]
                ),
                "current": letters[result[c.currentLabelKey]],
                "currentAt": step(result[c.timestampMillisOfNoteCurrentLabelKey]),
                "changedAt": step(result[c.timestampMillisOfMostRecentStatusChangeKey]),
            }
            line = json.dumps([trace, record], separators=(",", ":")) + "\n"
            digests[length].update(line.encode())
            if trace in EXAMPLES:
                examples[trace] = record
                inspected[trace] = result
            if length < MAX_LENGTH:
                visit(trace, result)

    visit("", row)
    changed = c.timestampMillisOfMostRecentStatusChangeKey
    latest = c.timestampMillisOfNoteMostRecentNonNMRLabelKey
    for left, right, expected in (
        ("HHH", "HRH", [changed]),
        ("HRH", "HNH", [latest]),
        ("HHHRH", "HRHRH", []),
        ("HRHRH", "HNHRH", [latest]),
        ("HHHRHH", "HRHRHH", []),
    ):
        # Exact, unlike assert_series_equal: its default tolerance spans hours here.
        differences = list(inspected[left].compare(inspected[right]).index)
        if differences != expected:
            raise ValueError(
                f"Synthetic rows {left} and {right} differ in {differences}, "
                f"expected {expected}"
            )
    return {
        "revision": REVISION,
        "sourceSha256": HASHES,
        "sha256ByLength": {n: digest.hexdigest() for n, digest in digests.items()},
        "examples": {trace: examples[trace] for trace in EXAMPLES},
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "source", type=Path, help="note_status_history.py or its folder"
    )
    print(json.dumps(generate(*load(parser.parse_args().source)), indent=2))
