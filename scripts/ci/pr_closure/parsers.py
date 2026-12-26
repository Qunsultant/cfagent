"""Structured declaration parsers for PR closure (#8112/#8758 slice 1).

Policy values (allowances, sensitive-path pattern, absorption kinds)
live in config/ci/pr-closure.json and are loaded via shared.config;
no policy literal is duplicated here.
"""
import re
from typing import Dict, List, Optional, Tuple

from shared.config import load_pr_closure_policy

_POLICY = load_pr_closure_policy()


SUPERSEDES_DECL_RE = re.compile(
    r"(?m)(?:^\s*|[.!?;]\s+|\()"
    r"[Ss]upersedes\s+"
    r"((?:#\d+)(?:\s*(?:/|,|\band\b)\s*#\d+)*)"
)
ISSUE_REF_RE = re.compile(
    r"(?i)\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?|refs?|references?"
    r"|related\s*:)\s+"
    r"(?:[\w.-]+/[\w.-]+)?#(\d+)\b"
)
# Title issue refs may carry a slice suffix: "(#8128 6c-0)" (#8193/#8276
# both used it, plus a structured Related: line, and neither parsed, so
# same-issue failed on a genuinely same-issue successor pair).
TITLE_ISSUE_RE = re.compile(r"\(#(\d+)(?:\s[^)]*)?\)")


def parse_supersedes(body: str) -> List[int]:
    """Old PR numbers declared by structured `Supersedes` declarations."""
    seen: List[int] = []
    for match in SUPERSEDES_DECL_RE.finditer(body or ""):
        for number in (int(n) for n in re.findall(r"#(\d+)\b", match.group(1))):
            if number not in seen:
                seen.append(number)
    return seen


SUCCESSOR_REF_RES = (
    # "Superseded by #8235, merged ..." / "superseded by PR #8235"
    re.compile(r"(?i)\bsuperseded\s+by\s+(?:pr\s+)?#(\d+)\b"),
    # "Content successor: #8267 merged" / "successor: #8271"
    re.compile(r"(?i)\b(?:content\s+)?successor\s*:\s*(?:pr\s+)?#(\d+)\b"),
    # "successor #8267" / "successor is #8267" — the number must follow
    # immediately, so "successor prepared unpublished behind #8271" (no
    # published successor yet) deliberately does not match.
    re.compile(r"(?i)\bsuccessor\s+(?:is\s+)?(?:pr\s+)?#(\d+)\b"),
)


def parse_successor_refs(text: str) -> List[int]:
    """Successor PR numbers an old PR names in its body/comments.

    Only structured successor references count; bare `#N` mentions and
    watchdog alert prose do not. Order is first appearance in the text.
    """
    hits: List[Tuple[int, int]] = []
    for pattern in SUCCESSOR_REF_RES:
        for match in pattern.finditer(text or ""):
            hits.append((match.start(), int(match.group(1))))
    refs: List[int] = []
    for _, number in sorted(hits):
        if number not in refs:
            refs.append(number)
    return refs


JOINT_SUCCESSORS_RE = re.compile(
    r"(?im)^\s*joint[-\s]successors?\s*:\s*(.+?)\s*$"
)
JOINTLY_WITH_RE = re.compile(
    r"(?im)^\s*supersedes\s+#\d+\b[^\n]*\bjointly\s+with\s+"
    r"((?:(?:pr\s+)?#\d+[\s,]*)+)"
)


def parse_joint_successors(text: str) -> List[int]:
    """Joint successor PR numbers from structured declarations.

    `Joint-Successors: #8242, #8296` (old PR or a successor) or
    `Supersedes #7813 jointly with #8242` (a successor naming the other
    joint member; the declaring PR itself is added by the caller when
    it builds the set). Prose mentions do not count.
    """
    refs: List[int] = []
    for pattern in (JOINT_SUCCESSORS_RE, JOINTLY_WITH_RE):
        for match in pattern.finditer(text or ""):
            for number in re.findall(r"#(\d+)\b", match.group(1)):
                value = int(number)
                if value not in refs:
                    refs.append(value)
    return refs


def extract_issue_refs(text: str, exclude: Optional[List[int]] = None) -> List[int]:
    """Issue numbers a PR references: closing/refs keywords + title `(#N)`.

    Bare `#N` mentions (budget blockers, cross-references) do not count, so
    two PRs merely mentioning the same unrelated issue cannot pass.
    """
    excluded = set(exclude or [])
    refs: List[int] = []
    for pattern in (ISSUE_REF_RE, TITLE_ISSUE_RE):
        for match in pattern.finditer(text or ""):
            number = int(match.group(1))
            if number not in excluded and number not in refs:
                refs.append(number)
    return refs


def is_allowance_file(path: str) -> bool:
    """Docs/changelog files an old PR may hold alone without blocking close."""
    allowance = _POLICY["allowance"]
    return (
        any(path.startswith(p) for p in allowance["prefixes"])
        or any(path.endswith(s) for s in allowance["suffixes"])
    )


# Security/money paths: deleted/obsolete absorption for these needs an
# equivalence statement approved by someone other than the proposer.
# Pattern and absorption kinds are policy (config/ci/pr-closure.json).
SENSITIVE_PATH_RE = re.compile(_POLICY["sensitive_path_pattern"], re.IGNORECASE)

ABSORPTION_KINDS = tuple(_POLICY["absorption_kinds"])

# Structured obsolete claim, one per line in an old-PR comment:
#   Obsolete-Evidence: path=src/x.ts proposed-by=@alice equivalence=<text>
# The comment author is the approver. Equivalence runs to end of line.
OBSOLETE_PROPOSAL_RE = re.compile(
    r"(?im)^\s*obsolete-proposal:\s*path=(\S+)\s+equivalence=(.+?)\s*$"
)
OBSOLETE_CLAIM_RE = re.compile(
    r"(?im)^\s*obsolete-evidence:\s*path=(\S+)\s+proposed-by=@?([\w.-]+)\s+"
    r"equivalence=(.+?)\s*$"
)


# Generated obsolete record approval (#8478): the bundle mechanically
# generates an evidence record (deterministic record id + facts) for an
# unabsorbed file; one approval line approves that exact record. The
# comment author is the approver and must differ from the old PR author
# (the delta proposer) on every path, sensitive or not — the generated
# record alone never closes anything.
OBSOLETE_APPROVAL_RE = re.compile(
    r"(?im)^\s*obsolete-approval:\s*record=([0-9a-f]{16})\b"
)


def parse_obsolete_approvals(comments: object) -> Dict[str, str]:
    """Generated-record approvals by record id -> approver login."""
    approvals: Dict[str, str] = {}
    if isinstance(comments, list):
        for entry in comments:
            if isinstance(entry, dict):
                author = str(entry.get("author") or "")
                body = str(entry.get("body") or "")
                if author:
                    for match in OBSOLETE_APPROVAL_RE.finditer(body):
                        approvals[match.group(1)] = author
    return approvals


def is_sensitive_path(path: str) -> bool:
    return bool(SENSITIVE_PATH_RE.search(path))


def parse_obsolete_claims(comments: object) -> Dict[str, Dict[str, str]]:
    """Obsolete claims by path from old-PR comments [{author, body}].

    A plain-string comments value carries no authors, so its claims have
    no approver and cannot satisfy the security/money rule.
    """
    entries: List[Tuple[str, str]] = []
    if isinstance(comments, str):
        entries.append(("", comments))
    elif isinstance(comments, list):
        for entry in comments:
            if isinstance(entry, dict):
                entries.append(
                    (str(entry.get("author") or ""), str(entry.get("body") or ""))
                )
            elif isinstance(entry, str):
                entries.append(("", entry))
    # Proposer must be authenticated by their own proposal comment;
    # free-text proposed-by in the approver's comment proves nothing
    # (one comment could fake approver != proposer).
    def normalize(text: str) -> str:
        return re.sub(r"\s+", " ", text.strip().lower()).rstrip(".")

    # Proposal binds path + proposer + normalized equivalence + order.
    proposals = []
    for index, (author, body) in enumerate(entries):
        if not author:
            continue
        for match in OBSOLETE_PROPOSAL_RE.finditer(body):
            proposals.append(
                (match.group(1), author, normalize(match.group(2)),
                 index, match.start())
            )
    claims: Dict[str, Dict[str, str]] = {}
    for index, (author, body) in enumerate(entries):
        for match in OBSOLETE_CLAIM_RE.finditer(body):
            authenticated = any(
                p_path == match.group(1)
                and p_author == match.group(2)
                and p_equiv == normalize(match.group(3))
                and (p_index, p_pos) < (index, match.start())
                for p_path, p_author, p_equiv, p_index, p_pos in proposals
            )
            claims[match.group(1)] = {
                "path": match.group(1),
                "proposer": match.group(2),
                "approver": author,
                "equivalence": match.group(3).strip(),
                "proposer_authenticated": str(authenticated),
            }
    return claims


def comments_text(comments: object) -> str:
    if isinstance(comments, str):
        return comments
    if isinstance(comments, list):
        return "\n".join(
            str(e.get("body") or "") if isinstance(e, dict) else str(e)
            for e in comments
        )
    return ""


