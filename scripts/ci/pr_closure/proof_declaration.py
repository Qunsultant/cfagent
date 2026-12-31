"""Successor declaration judging (#8112/#8758 slice 1).

Every successor must be declared, and a declared joint member
missing from the bundle fails closed (partial union).

#8843 C1 declaration author data: when the bundle provides author
data for old-PR comments, only the old PR author or a repo
MEMBER/OWNER/COLLABORATOR comment can declare a successor / joint
set from the old PR -- an outsider comment naming a successor is
not a declaration. Legacy bundles without author data keep the
previous text-only behaviour. The declaring author is surfaced
per successor (successor author for its own Supersedes, comment
author for old-PR references) when the bundle provides it.
"""
from typing import Dict, List, Optional, Tuple

from pr_closure.parsers import (
    parse_joint_successors,
    parse_successor_refs,
    parse_supersedes,
)

_AUTHORITATIVE = ("MEMBER", "OWNER", "COLLABORATOR")


def _author_of(entry: Dict[str, object]) -> str:
    author = entry.get("author")
    if isinstance(author, dict):
        return str(author.get("login") or "")
    if author:
        return str(author)
    user = entry.get("user")
    if isinstance(user, dict):
        return str(user.get("login") or "")
    return str(entry.get("author_login") or "")


def _association_of(entry: Dict[str, object]) -> str:
    return str(
        entry.get("author_association") or entry.get("association") or ""
    )


def _old_declaration_texts(
    bundle: Dict[str, object],
) -> List[Tuple[str, str]]:
    """(text, author) pairs that may declare from the old PR side.

    The old PR body is the old author's own text. Comments count
    only when author data is absent (legacy bundle) or the author
    is the old author / a repo member-owner-collaborator.
    """
    old_author = str(bundle.get("old_author") or "")
    texts: List[Tuple[str, str]] = [
        (str(bundle.get("old_text") or ""), old_author)
    ]
    comments = bundle.get("old_comments")
    if isinstance(comments, str):
        texts.append((comments, ""))
    elif isinstance(comments, list):
        for entry in comments:
            if isinstance(entry, dict):
                author = _author_of(entry)
                association = _association_of(entry)
                if author or association:
                    if not (
                        (old_author and author == old_author)
                        or association in _AUTHORITATIVE
                    ):
                        continue
                texts.append((str(entry.get("body") or ""), author))
            else:
                texts.append((str(entry), ""))
    return texts


def declaration_state(
    bundle: Dict[str, object],
    successors: List[Dict[str, object]],
    successor_prs: List[int],
    old_pr: int,
    successor_pr: int,
) -> Tuple[List[int], List[int], bool, str, Dict[str, str], List[int],
           Dict[str, str]]:
    # Declaration: every successor must be declared — by its own
    # `Supersedes #<old>`, by the old PR naming it, or by a structured
    # joint-successors declaration naming it. A declared joint member
    # missing from the bundle fails closed (partial union).
    old_texts = _old_declaration_texts(bundle)
    old_named: List[int] = []
    old_named_author: Dict[int, str] = {}
    for text, author in old_texts:
        for number in parse_successor_refs(text):
            if number not in old_named:
                old_named.append(number)
                if author:
                    old_named_author[number] = author
    declared_joint: List[int] = []
    joint_author: Dict[int, str] = {}

    def note_joint(numbers: List[int], author: str) -> None:
        for number in numbers:
            if number != old_pr and number not in declared_joint:
                declared_joint.append(number)
                if author:
                    joint_author[number] = author

    for text, author in old_texts:
        note_joint(parse_joint_successors(text), author)
    for entry in successors:
        note_joint(
            parse_joint_successors(str(entry["text"])),
            _author_of(entry),
        )
    # `Supersedes #<old> jointly with #<other>` in a successor's text
    # declares that successor itself as a joint member too.
    for entry in successors:
        if parse_joint_successors(str(entry["text"])) and old_pr in parse_supersedes(
            str(entry["text"])
        ):
            note_joint([int(entry["pr"])], _author_of(entry))  # type: ignore[arg-type]
    undeclared: List[int] = []
    declaration_sources: Dict[str, str] = {}
    declaration_authors: Dict[str, str] = {}
    for entry in successors:
        pr = int(entry["pr"])  # type: ignore[arg-type]
        if old_pr in parse_supersedes(str(entry["text"])):
            declaration_sources[str(pr)] = "successor-declaration"
            author: Optional[str] = _author_of(entry) or None
        elif pr in old_named:
            declaration_sources[str(pr)] = "old-pr-successor-reference"
            author = old_named_author.get(pr)
        elif pr in declared_joint:
            declaration_sources[str(pr)] = "joint-successors-declaration"
            author = joint_author.get(pr)
        else:
            undeclared.append(pr)
            continue
        if author:
            declaration_authors[str(pr)] = author
    missing_joint = [n for n in declared_joint if n not in successor_prs]
    declared = not undeclared and bool(successors)
    declaration_source = (
        declaration_sources.get(str(successor_pr), "none")
        if declared
        else "none"
    )

    return (
        undeclared, missing_joint, declared, declaration_source,
        declaration_sources, declared_joint, declaration_authors,
    )
