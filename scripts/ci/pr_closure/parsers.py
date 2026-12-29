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
    # Own line, or after sentence punctuation on the same line
    # ("Superseded by merged #8953. Joint-Successors: #8953") --
    # the inline form lanes actually submitted (#8936/#8951) and
    # the line-anchored parser silently dropped, so the joint set
    # judged was incomplete. Prose without the colon never counts.
    r"(?im)(?:^\s*|[.!?;]\s+)joint[-\s]successors?\s*:\s*(.+?)\s*$"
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
        # Generated/evolving outputs do not block closure: they are
        # regenerated from source in CI, and the source/generator
        # delta is judged on its own path (owner/CEO 2026-12-27).
        or any(g in path for g in allowance.get("generated_infixes", []))
    )



def is_generated_file(path: str) -> bool:
    g = _POLICY.get("generated") or {}
    return any(path.startswith(x) for x in g.get("prefixes",[])) or any(x in path for x in g.get("contains",[]))

def generated_inputs(path: str):
    import fnmatch
    for pat, spec in (_POLICY.get("generated") or {}).get("inputs",{}).items():
        if pat == path or fnmatch.fnmatch(path, pat):
            return spec
    return None

# Security/money paths: discard exceptions fail closed (zero approval,
# #8818); pattern/kinds/closure policy are externalized config.
SENSITIVE_PATH_RE = re.compile(_POLICY["sensitive_path_pattern"], re.IGNORECASE)
ABSORPTION_KINDS = tuple(_POLICY["absorption_kinds"])
CLOSURE_POLICY = dict(_POLICY.get("closure") or {})


def is_sensitive_path(path: str) -> bool:
    return bool(SENSITIVE_PATH_RE.search(path))


_GENERATED = _POLICY.get("generated") or {}
_GENERATED_PATH_RES = tuple(
    re.compile(p) for p in _GENERATED.get("path_patterns") or []
)
_GENERATED_MARKERS = tuple(_GENERATED.get("header_markers") or [])
_GENERATED_HEADER_LINES = int(_GENERATED.get("header_lines") or 0)
_GENERATOR_PATH_RE = re.compile(
    _GENERATED.get("generator_path_pattern") or r"(?!x)x"
)


def is_generated_path(path: str) -> bool:
    """Generated/evolving artifact by path (config patterns)."""
    return any(r.search(path) for r in _GENERATED_PATH_RES)


def generated_generator_refs(text: str) -> List[str]:
    """Generator script paths named in a generated file's header.

    Proof compares source/generator, not the generated artifact
    (owner 2026-12-27): the header must name its generator, and
    the bundle proves that generator present in a successor merge
    tree or current main. No header marker or no named generator
    means no generated absorption — fail closed.
    """
    head = "\n".join((text or "").splitlines()[:_GENERATED_HEADER_LINES])
    if not any(marker in head for marker in _GENERATED_MARKERS):
        return []
    refs: List[str] = []
    for match in _GENERATOR_PATH_RE.finditer(head):
        ref = match.group(1)
        if ref not in refs:
            refs.append(ref)
    return refs

HARVEST_REF_RE = re.compile(
    r"(?im)^\s*(?:harvested|residue)\s*:\s*(?:issue\s*)?#(\d+)\b"
)


def parse_harvest_refs(text: str) -> List[int]:
    """Follow-up issue numbers a closure harvested its delta into.

    Structured `Harvested: #8831` / `Residue: #8831` lines only;
    bare mentions do not count. Owner 2026-12-26: successor creator
    self-closes superseded PRs, genuine residue harvested to an
    issue, no collaborator verifier.
    """
    seen: List[int] = []
    for match in HARVEST_REF_RE.finditer(text or ""):
        value = int(match.group(1))
        if value not in seen:
            seen.append(value)
    return seen


def comments_text(comments: object) -> str:
    if isinstance(comments, str):
        return comments
    if isinstance(comments, list):
        return "\n".join(
            str(e.get("body") or "") if isinstance(e, dict) else str(e)
            for e in comments
        )
    return ""


