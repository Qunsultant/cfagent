"""Successor-set discovery + recorded proof markers (#8843).

Split out of workflow_common.py (config module-line-bound contract);
workflow_common re-exports every name here so existing imports
keep working. One shared resolution (J1) for close/watchdog/
preview/sweep, joint-only trigger discovery (J2), and proof
markers (R2) live here; declaration authority/texts stay in
workflow_common.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

from pr_closure.parsers import (
    parse_joint_successors,
    parse_successor_refs,
    parse_supersedes,
)


# --- Recorded proof markers (R2, #8843) -------------------------------
# Consumed formats (proof_markdown owns emission):
#   superseded-proof: old=N successors=A,B verdict=PASS head=SHA
#   closure-proof-bound: old=N successors=A,B verdict=PASS head=SHA
# Backward compatible with the legacy singular forms:
#   superseded-proof: old=N successor=A verdict=PASS [joint=A,B]
#   closure-proof-bound: old=N successor=A verdict=PASS head=SHA main=SHA
_MARKER_RE = re.compile(
    r"<!--\s*(superseded-proof|closure-proof-bound):\s*([^>]*?)-->"
)
_MARKER_TOKEN_RE = re.compile(r"(\w+)=([^\s]+)")


def parse_proof_markers(
    text: str, old_pr: Optional[int] = None
) -> List[Dict[str, Any]]:
    """Recorded proof markers: full successor set + bound head."""
    markers: List[Dict[str, Any]] = []
    for match in _MARKER_RE.finditer(text or ""):
        tokens = dict(_MARKER_TOKEN_RE.findall(match.group(2)))
        try:
            marker_old = int(tokens.get("old") or 0)
        except ValueError:
            continue
        if old_pr is not None and marker_old != old_pr:
            continue

        def _csv(value: str) -> List[int]:
            out: List[int] = []
            for part in (value or "").split(","):
                part = part.strip().lstrip("#")
                if part.isdigit() and int(part) not in out:
                    out.append(int(part))
            return out

        successors = _csv(tokens.get("successors") or "")
        for number in _csv(tokens.get("joint") or ""):
            if number not in successors:
                successors.append(number)
        if not successors and (tokens.get("successor") or "").isdigit():
            successors = [int(tokens["successor"])]
        markers.append({
            "kind": match.group(1),
            "old_pr": marker_old,
            "successors": successors,
            "verdict": str(tokens.get("verdict") or ""),
            "head": str(tokens.get("head") or ""),
            "main": str(tokens.get("main") or ""),
        })
    return markers


def stale_marker_reasons(
    markers: List[Dict[str, Any]], head_sha: str
) -> List[str]:
    """Named stale-head reasons for recorded PASS markers (R2)."""
    reasons: List[str] = []
    seen = set()
    for marker in markers or []:
        head = str(marker.get("head") or "")
        successors = [int(n) for n in marker.get("successors") or []]
        if (
            marker.get("verdict") != "PASS"
            or not head
            or head == "unknown"
            or not head_sha
            or head == head_sha
        ):
            continue
        key = (tuple(successors), head)
        if key in seen:
            continue
        seen.add(key)
        reasons.append(
            "recorded proof marker stale: successors "
            f"{successors} bound head {head} != current head "
            f"{head_sha}; re-verifying fresh, recorded PASS is "
            "candidate-only"
        )
    return reasons


# --- One shared successor-set resolution (J1, #8843) ------------------
@dataclass
class SuccessorResolution:
    """Resolved successor set plus the evidence discovery used."""

    successors: List[int] = field(default_factory=list)
    merged: Dict[int, bool] = field(default_factory=dict)
    markers: List[Dict[str, Any]] = field(default_factory=list)
    old_author: str = ""
    authoritative_text: str = ""
    candidate_text: str = ""
    errors: List[str] = field(default_factory=list)
    # Successor-proof verdict/hash from the watchdog proof leg,
    # when one ran, for the disposition bundle (proof slice:
    # self-disposition must corroborate verdict + bundle_hash).
    proof_result: Optional[Dict[str, Any]] = None


def resolve_successor_resolution(
    repo: str, old_pr: int, trigger_pr: Optional[int] = None
) -> SuccessorResolution:
    """The one successor-set discovery used by every door.

    Seeds: old PR named successor refs + joint declaration
    (authoritative text), bot/alert candidate refs + recorded proof
    marker successor sets (candidate-only), and the triggering PR.
    Then iteratively fetches each candidate's body + filtered
    comments, collecting its authoritative joint list and successor
    refs (a candidate declaring `Supersedes #<old>` confirms itself;
    its joint list expands the set) to a fixed point. The old PR is
    always excluded. Callers try the union set first, then singleton
    fallback, so one unmerged/undeclared extra candidate can never
    poison a proven singleton (and vice versa).
    """
    # Declaration helpers live in workflow_common (its pr_json /
    # pr_comments globals are the planted-test patch point, #8843);
    # imported lazily so workflow_common can re-export this module
    # without a circular import.
    from pr_closure.workflow_common import (
        MAX_SUCCESSOR_SET, _login, declaration_texts, unique_ints,
    )
    old_raw, old_authoritative, old_candidate = declaration_texts(
        repo, old_pr
    )
    old_author = _login(old_raw)
    markers = parse_proof_markers(
        old_authoritative + "\n" + old_candidate, old_pr=old_pr
    )
    seeds = unique_ints(
        parse_successor_refs(old_authoritative)
        + parse_joint_successors(old_authoritative)
        + parse_successor_refs(old_candidate)
        + [n for marker in markers for n in marker["successors"]]
        + ([trigger_pr] if trigger_pr else [])
    )
    resolution = SuccessorResolution(
        markers=markers,
        old_author=old_author,
        authoritative_text=old_authoritative,
        candidate_text=old_candidate,
    )
    queue = [n for n in seeds if n != old_pr]
    visited = set()
    while queue:
        candidate = queue.pop(0)
        if candidate == old_pr or candidate in visited:
            continue
        if len(resolution.successors) >= MAX_SUCCESSOR_SET:
            resolution.errors.append(
                f"successor set expansion capped at "
                f"{MAX_SUCCESSOR_SET}; candidate #{candidate} and "
                "any further joint members were not resolved"
            )
            break
        visited.add(candidate)
        resolution.successors.append(candidate)
        raw, authoritative, candidate_text = declaration_texts(
            repo, candidate, old_author=old_author
        )
        resolution.merged[candidate] = raw.get("merged") is True
        expansion = unique_ints(
            parse_joint_successors(authoritative)
            + parse_successor_refs(authoritative)
            + parse_successor_refs(candidate_text)
            + [
                n
                for marker in parse_proof_markers(
                    authoritative + "\n" + candidate_text, old_pr=old_pr
                )
                for n in marker["successors"]
            ]
        )
        for number in expansion:
            if (
                number != old_pr
                and number not in visited
                and number not in queue
            ):
                queue.append(number)
    return resolution


def resolve_successor_set(
    repo: str, old_pr: int, trigger_pr: Optional[int] = None
) -> List[int]:
    """Successor PR numbers for old_pr (see resolve_successor_resolution)."""
    return resolve_successor_resolution(
        repo, old_pr, trigger_pr=trigger_pr
    ).successors


def discover_trigger_old_prs(
    repo: str,
    trigger_pr: int,
    trigger_raw: Optional[Dict[str, Any]] = None,
) -> Tuple[List[int], List[int], str]:
    """Old PRs a merged trigger PR supersedes (J2, #8843).

    Direct `Supersedes #<old>` in the trigger's authoritative text
    wins. A trigger carrying only `Joint-Successors: ...` discovers
    its old PRs through the joint members' own `Supersedes`
    declarations, following joint lists to a fixed point. Returns
    (old PRs, joint members, trigger authoritative text).
    """
    # Lazy for the same reason as resolve_successor_resolution.
    from pr_closure.workflow_common import (
        MAX_SUCCESSOR_SET, declaration_texts, unique_ints,
    )
    _, authoritative, _ = declaration_texts(
        repo, trigger_pr, raw=trigger_raw
    )
    joint = [
        n for n in parse_joint_successors(authoritative)
        if n != trigger_pr
    ]
    direct = [
        n for n in parse_supersedes(authoritative) if n != trigger_pr
    ]
    if direct:
        return unique_ints(direct), joint, authoritative
    olds: List[int] = []
    queue = list(joint)
    visited = {trigger_pr}
    while queue:
        member = queue.pop(0)
        if member in visited:
            continue
        if len(visited) > MAX_SUCCESSOR_SET:
            break
        visited.add(member)
        _, member_text, _ = declaration_texts(repo, member)
        for old in parse_supersedes(member_text):
            if old != trigger_pr and old not in olds:
                olds.append(old)
        for number in parse_joint_successors(member_text):
            if number not in visited and number not in queue:
                queue.append(number)
                if number not in joint:
                    joint.append(number)
    return olds, joint, authoritative
