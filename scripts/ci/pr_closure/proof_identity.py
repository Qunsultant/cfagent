"""Record identity / semantic fingerprints for successor proof.

Extracted verbatim from proof_absorption.py for the config module-line-bound
cap; proof_absorption re-exports every name defined here, so existing
imports keep working unchanged.

#8843 proof/identity slice:
- C1: one cross-source conflict registry over absorption /
  old_only_absorbed (legacy) / generated_obsolete / old_delta,
  compared by normalized semantic fingerprint (evidence wording,
  successor_pr vs successor_prs, volatile facts and record ids do
  not create or hide conflicts). A generated_obsolete discard
  record coexisting with a passing absorption claim conflicts.
- R1: record_id v2, stable across volatile facts
  (present_on_main / touched / patch counts) and evidence wording,
  binding old head/base, path, kind, successors, merge commits,
  moved_to and the normalized delta hash. A presented v2 id that
  does not recompute fails closed.
- G5: missing absorption is a per-file named reason; malformed
  bundle entries surface as bundle_errors.
- G1: mapped generated paths are judged here on source/generator
  proof, never as allowance and never on artifact hunks.
"""
import hashlib
import json
import re
from typing import Dict, List, Optional, Tuple

# Facts that move as main/successors move; they must never change a
# record identity or create/hide a conflict (#8843 R1).
VOLATILE_KEYS = frozenset({
    "present_on_main",
    "present_in_successor_trees",
    "archive_candidate_present",
    "successor_touched_same_file",
    "touched",
    "delta_hunks",
    "delta_lines",
    "hunks_total",
    "hunks_covered",
    "delta_lines_total",
    "delta_lines_covered",
    "evidence",
    "record_id",
    "main_sha",
})

_COUNT_FIELDS = (
    "hunks_total",
    "hunks_covered",
    "delta_lines_total",
    "delta_lines_covered",
)


def _int_or_none(value: object) -> Optional[int]:
    try:
        return int(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None


def _successor_prs_of(entry: Dict[str, object]) -> List[int]:
    named: List[int] = []
    values: List[object] = []
    if entry.get("successor_pr"):
        values.append(entry["successor_pr"])
    raw = entry.get("successor_prs")
    if isinstance(raw, (list, tuple)):
        values.extend(raw)
    elif raw:
        values.append(raw)
    for value in values:
        number = _int_or_none(value)
        if number and number not in named:
            named.append(number)
    return sorted(named)


def _legacy_kind(entry: Dict[str, object]) -> str:
    if entry.get("kind"):
        return str(entry["kind"]).strip()
    reason = str(entry.get("reason") or "")
    return "deleted" if "absent" in reason else "identical"


def _normalized_inputs(entry: Dict[str, object]) -> List[Dict[str, object]]:
    out: List[Dict[str, object]] = []
    for item in entry.get("inputs") or []:  # type: ignore[union-attr]
        if isinstance(item, dict):
            out.append({
                "path": str(item.get("path") or ""),
                "old_blob": str(item.get("old_blob") or ""),
                "absorbed_blob": str(item.get("absorbed_blob") or ""),
                "via": str(item.get("via") or ""),
            })
    return sorted(out, key=lambda i: str(i["path"]))


def normalized_delta_hash(entry: Optional[Dict[str, object]]) -> str:
    """Normalized old-delta hash, excluding volatile facts/counts.

    An explicit delta/patch hash is normalized (case, `sha256:`
    prefix, whitespace); patch text is normalized line-wise with
    diff headers and hunk offsets dropped. Counts and volatile
    facts never contribute. "" when the bundle names no delta hash.
    """
    if not isinstance(entry, dict):
        return ""
    for field in ("delta_hash", "patch_hash", "delta_sha"):
        value = str(entry.get(field) or "").strip().lower()
        if value:
            return re.sub(r"^sha256:", "", value)
    patch = entry.get("patch") or entry.get("delta_patch")
    if isinstance(patch, str) and patch.strip():
        lines = []
        for raw in patch.splitlines():
            line = raw.rstrip()
            if line.startswith(("diff --git", "index ", "--- ", "+++ ")):
                continue
            if line.startswith("@@"):
                line = "@@"
            lines.append(line)
        return hashlib.sha256(
            "\n".join(lines).encode("utf-8")
        ).hexdigest()
    facts = entry.get("facts")
    if isinstance(facts, dict):
        return normalized_delta_hash(facts)
    return ""


def record_id_v2(
    *,
    old_pr: int,
    old_head_sha: str,
    old_base_sha: str,
    path: str,
    kind: str,
    successor_prs: List[int],
    merge_commits: List[str],
    moved_to: str = "",
    delta_hash: str = "",
) -> str:
    """Stable record identity v2 (#8843 R1).

    Binds old head/base, path, kind, successor set, merge commits,
    moved_to and the normalized delta hash. Excludes volatile
    present_on_main/touched/patch counts, evidence wording and
    main_sha, so the same claim keeps the same id as main moves.
    When no explicit delta hash is named, the delta identity is
    derived from (old head, old base, path) -- the delta is a
    function of exactly those -- never from patch counts.
    """
    normalized = normalized_delta_hash({"delta_hash": delta_hash})
    if not normalized:
        normalized = hashlib.sha256(
            f"{old_head_sha}|{old_base_sha}|{path}".encode("utf-8")
        ).hexdigest()
    canonical = json.dumps({
        "v": 2,
        "old_pr": int(old_pr or 0),
        "old_head_sha": str(old_head_sha or ""),
        "old_base_sha": str(old_base_sha or ""),
        "path": str(path or ""),
        "kind": str(kind or ""),
        "successor_prs": sorted({int(n) for n in successor_prs or []}),
        "merge_commits": sorted(
            {str(c) for c in merge_commits or [] if str(c)}
        ),
        "moved_to": str(moved_to or ""),
        "delta_hash": normalized,
    }, sort_keys=True)
    digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:16]
    return f"v2-{digest}"


def semantic_fingerprint(source: str, entry: Dict[str, object]) -> str:
    """Normalized semantic fingerprint of one registry entry (C1).

    Evidence wording, volatile facts, raw record_id and
    successor_pr/successor_prs spelling are normalized away; the
    claim itself (kind, moved_to, successors, counts, symbols,
    generator/inputs, sensitivity, delta hash) is what compares.
    """
    path = str(entry.get("path") or "")
    if source == "generated_obsolete":
        facts = entry.get("facts") if isinstance(
            entry.get("facts"), dict
        ) else {}
        claim: Dict[str, object] = {
            "path": path,
            "kind": "obsolete-generated",
            "old_pr": _int_or_none(entry.get("old_pr")),
            "sensitive": bool(
                entry.get("sensitive") or facts.get("sensitive")  # type: ignore[union-attr]
            ),
            "delta_hash": normalized_delta_hash(entry),
            "reason": str(entry.get("reason") or "").strip(),
        }
    elif source == "old_delta":
        claim = {
            "path": path,
            "hunks_total": _int_or_none(entry.get("hunks_total")),
            "delta_lines_total": _int_or_none(
                entry.get("delta_lines_total")
            ),
            "delta_hash": normalized_delta_hash(entry),
        }
    else:  # absorption / old_only_absorbed (legacy)
        claim = {
            "path": path,
            "kind": (
                _legacy_kind(entry)
                if source == "old_only_absorbed"
                else str(entry.get("kind") or "").strip()
            ),
            "moved_to": str(entry.get("moved_to") or "").strip(),
            "successor_prs": _successor_prs_of(entry),
            "absent_symbols": sorted({
                str(v) for v in entry.get("absent_symbols") or []  # type: ignore[union-attr]
            }),
            "generator": str(entry.get("generator") or "").strip(),
            "inputs": _normalized_inputs(entry),
            "delta_hash": normalized_delta_hash(entry),
        }
        for field in _COUNT_FIELDS:
            value = _int_or_none(entry.get(field))
            if value is not None:
                claim[field] = value
    return json.dumps(claim, sort_keys=True, default=str)


def _bundle_successors(
    bundle: Dict[str, object],
) -> Tuple[List[int], Dict[int, str]]:
    prs: List[int] = []
    commits: Dict[int, str] = {}
    raw = bundle.get("successors")
    if isinstance(raw, list):
        for entry in raw:
            if isinstance(entry, dict):
                pr = _int_or_none(
                    entry.get("pr") or entry.get("successor_pr")
                )
                if pr:
                    prs.append(pr)
                    commits[pr] = str(
                        entry.get("merge_commit")
                        or entry.get("successor_merge_commit")
                        or ""
                    )
    if not prs and bundle.get("successor_pr"):
        pr = int(bundle["successor_pr"])  # type: ignore[arg-type]
        prs.append(pr)
        commits[pr] = str(bundle.get("successor_merge_commit") or "")
    return sorted(set(prs)), commits
