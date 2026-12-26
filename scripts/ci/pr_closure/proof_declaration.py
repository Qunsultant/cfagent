"""Successor declaration judging (#8112/#8758 slice 1).

Extracted verbatim from verify_pr_closure.py verify_successor_proof:
every successor must be declared, and a declared joint member
missing from the bundle fails closed (partial union).
"""
from typing import Dict, List, Tuple

from pr_closure.parsers import (
    comments_text,
    parse_joint_successors,
    parse_successor_refs,
    parse_supersedes,
)


def declaration_state(
    bundle: Dict[str, object],
    successors: List[Dict[str, object]],
    successor_prs: List[int],
    old_pr: int,
    successor_pr: int,
) -> Tuple[List[int], List[int], bool, str, Dict[str, str], List[int]]:
    # Declaration: every successor must be declared — by its own
    # `Supersedes #<old>`, by the old PR naming it, or by a structured
    # joint-successors declaration naming it. A declared joint member
    # missing from the bundle fails closed (partial union).
    old_ref_text = (
        str(bundle.get("old_text") or "")
        + "\n"
        + comments_text(bundle.get("old_comments"))
    )
    old_named = parse_successor_refs(old_ref_text)
    declared_joint: List[int] = []
    for text in [old_ref_text] + [str(s["text"]) for s in successors]:
        for number in parse_joint_successors(text):
            if number != old_pr and number not in declared_joint:
                declared_joint.append(number)
    # `Supersedes #<old> jointly with #<other>` in a successor's text
    # declares that successor itself as a joint member too.
    for entry in successors:
        if parse_joint_successors(str(entry["text"])) and old_pr in parse_supersedes(
            str(entry["text"])
        ):
            if int(entry["pr"]) not in declared_joint:  # type: ignore[arg-type]
                declared_joint.append(int(entry["pr"]))  # type: ignore[arg-type]
    undeclared: List[int] = []
    declaration_sources: Dict[str, str] = {}
    for entry in successors:
        pr = int(entry["pr"])  # type: ignore[arg-type]
        if old_pr in parse_supersedes(str(entry["text"])):
            declaration_sources[str(pr)] = "successor-declaration"
        elif pr in old_named:
            declaration_sources[str(pr)] = "old-pr-successor-reference"
        elif pr in declared_joint:
            declaration_sources[str(pr)] = "joint-successors-declaration"
        else:
            undeclared.append(pr)
    missing_joint = [n for n in declared_joint if n not in successor_prs]
    declared = not undeclared and bool(successors)
    declaration_source = (
        declaration_sources.get(str(successor_pr), "none")
        if declared
        else "none"
    )

    return (
        undeclared, missing_joint, declared, declaration_source,
        declaration_sources, declared_joint,
    )
