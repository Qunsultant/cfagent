"""Absorption-evidence judging for successor proof (#8112/#8758).

Extracted verbatim from verify_pr_closure.py verify_successor_proof:
every old functional file needs named merge-tree absorption evidence;
anything else is unabsorbed and fails closed.
"""
import json
from typing import Dict, List, Set, Tuple

from pr_closure.parsers import is_generated_file, generated_inputs
from pr_closure.parsers import (
    ABSORPTION_KINDS,
    is_allowance_file,
    is_sensitive_path,
)


def judge_absorption(
    bundle: Dict[str, object],
    old_files: List[str],
    successor_set: Set[str],
    successor_prs: List[int],
    old_only: List[str],
) -> Tuple[List[Dict[str, object]], List[str], List[str],
           Dict[str, Dict[str, object]], List[str]]:
    # Duplicate records for one path must never shadow silently
    # (#8843): an identical duplicate is harmless, a conflicting
    # duplicate is ambiguity the proof fails closed on, named.
    conflicts: Dict[str, List[str]] = {}

    def note_duplicate(source: str, path: str, seen: Dict[str, str],
                       entry: Dict[str, object]) -> bool:
        fingerprint = json.dumps(entry, sort_keys=True, default=str)
        if path in seen and seen[path] != fingerprint:
            conflicts.setdefault(path, []).append(
                f"duplicate conflicting {source} entries for {path}: "
                "shadowing fails closed, no last-wins"
            )
            return True
        seen.setdefault(path, fingerprint)
        return False

    # Old-delta summary (hunks vs old base) the bundle builder computed;
    # successor-evolved entries must agree with it when present.
    old_delta: Dict[str, Dict[str, object]] = {}
    seen_old_delta: Dict[str, str] = {}
    for entry in bundle.get("old_delta") or []:
        if isinstance(entry, dict) and entry.get("path"):
            note_duplicate("old_delta", str(entry["path"]),
                           seen_old_delta, entry)
            old_delta.setdefault(str(entry["path"]), entry)

    # Absorption evidence by path. Legacy old_only_absorbed counts only
    # for the files it names, with its reason as the named evidence.
    absorption: Dict[str, Dict[str, object]] = {}
    seen_legacy: Dict[str, str] = {}
    for entry in bundle.get("old_only_absorbed") or []:
        if isinstance(entry, dict) and entry.get("path"):
            note_duplicate("old_only_absorbed", str(entry["path"]),
                           seen_legacy, entry)
            reason = str(entry.get("reason") or "")
            kind = "deleted" if "absent" in reason else "identical"
            absorption.setdefault(str(entry["path"]), {
                "path": str(entry["path"]),
                "kind": kind,
                "evidence": reason,
            })
    seen_absorption: Dict[str, str] = {}
    _absorption_paths: Set[str] = set()
    for entry in bundle.get("absorption") or []:
        if isinstance(entry, dict) and entry.get("path"):
            record: Dict[str, object] = {
                "path": str(entry["path"]),
                "kind": str(entry.get("kind") or ""),
                "evidence": str(entry.get("evidence") or ""),
                "moved_to": str(entry.get("moved_to") or ""),
                "record_id": str(entry.get("record_id") or ""),
                # Structured absent symbols must survive into the
                # sensitive gate below; dropping them here made the
                # #8475 absent_symbols check dead code (the entry it
                # read never carried the field).
                "inputs": entry.get("inputs") or [], "generator": entry.get("generator") or "",
                "absent_symbols": [
                    str(v) for v in entry.get("absent_symbols") or []
                ],
            }
            named: List[int] = []
            if entry.get("successor_pr"):
                named.append(int(entry["successor_pr"]))  # type: ignore[arg-type]
            for value in entry.get("successor_prs") or []:
                if int(value) not in named:  # type: ignore[arg-type]
                    named.append(int(value))  # type: ignore[arg-type]
            record["successor_prs"] = named
            for field in (
                "hunks_total",
                "hunks_covered",
                "delta_lines_total",
                "delta_lines_covered",
            ):
                if entry.get(field) is not None:
                    record[field] = int(entry[field])  # type: ignore[arg-type]
            note_duplicate("absorption", str(entry["path"]),
                           seen_absorption, entry)
            # First absorption record wins; it still supersedes a
            # legacy old_only_absorbed record for the same path.
            if str(entry["path"]) not in _absorption_paths:
                absorption[str(entry["path"])] = record
                _absorption_paths.add(str(entry["path"]))
    generated_records: Dict[str, Dict[str, object]] = {}
    seen_generated: Dict[str, str] = {}
    for entry in bundle.get("generated_obsolete") or []:
        if isinstance(entry, dict) and entry.get("path"):
            note_duplicate("generated_obsolete", str(entry["path"]),
                           seen_generated, entry)
            generated_records.setdefault(str(entry["path"]), entry)

    absorbed: List[Dict[str, object]] = []
    unabsorbed: List[str] = []
    absorption_reasons: List[str] = []
    for path in old_files:
        if is_allowance_file(path):
            continue
        entry = absorption.get(path)
        # Zero approval (#8818, Mars 2026-12-26): no comment, claim or
        # approval satisfies absorption. Discard exceptions below fail
        # closed until harvested or proven absorbed mechanically.
        if path in conflicts:
            unabsorbed.append(path)
            absorption_reasons.append(
                f"{path}: " + "; ".join(conflicts[path])
            )
            continue
        if entry is None:
            unabsorbed.append(path)
            continue
        kind = str(entry["kind"])
        evidence = str(entry.get("evidence") or "").strip()
        named = [int(n) for n in entry.get("successor_prs") or []]  # type: ignore[union-attr]
        problem = ""
        if kind not in ABSORPTION_KINDS:
            problem = f"unknown absorption kind '{kind}'"
        elif named and any(n not in successor_prs for n in named):
            problem = (
                "absorption names successor(s) "
                f"{[n for n in named if n not in successor_prs]} outside "
                f"the bundle successor set {successor_prs}"
            )
        elif kind == "moved" and (
            not entry.get("moved_to") or entry["moved_to"] == path
        ):
            problem = "moved absorption must name a different successor merge-tree path (moved_to)"
        elif kind in ("identical", "moved", "deleted") and not evidence:
            problem = f"{kind} absorption must name its evidence"
        elif kind in ("successor-evolved", "obsolete-import", "import-rewire", "census-evolved", "main-absorbed", "archived", "moved-evolved", "generated-evolved"):
            hunks_total = int(entry.get("hunks_total") or 0)  # type: ignore[arg-type]
            hunks_covered = int(entry.get("hunks_covered") or 0)  # type: ignore[arg-type]
            lines_total = int(entry.get("delta_lines_total") or 0)  # type: ignore[arg-type]
            lines_covered = int(entry.get("delta_lines_covered") or 0)  # type: ignore[arg-type]
            delta = old_delta.get(path)
            if kind in ("archived", "moved-evolved") and (
                not entry.get("moved_to") or entry["moved_to"] == path
            ):
                problem = (
                    f"{kind} absorption must name the archive/moved "
                    "path (moved_to) whose text covers the old delta"
                )
            elif kind == "main-absorbed" and "main" not in evidence.lower():
                problem = (
                    "main-absorbed absorption must name current main "
                    "(sha) in its evidence"
                )
            elif kind == "successor-evolved" and path not in successor_set:
                problem = (
                    "successor-evolved absorption is shared-file evidence: "
                    "no successor in the set changed this file"
                )
            elif not named and kind in (
                "successor-evolved", "obsolete-import",
                "import-rewire", "census-evolved",
            ):
                problem = (
                    "successor-evolved absorption must name the "
                    "contributing successor PR(s)"
                )
            elif kind == "generated-evolved" and (
                not evidence
                or "generator" not in evidence.lower()
                or "hunk" not in evidence.lower()
            ):
                problem = (
                    "generated-evolved absorption must name its "
                    "generator and old-delta hunk evidence; proof "
                    "compares source/generator, never the artifact"
                )
            elif not evidence or "hunk" not in evidence.lower():
                problem = (
                    "successor-evolved absorption must name its "
                    "old-delta hunk evidence"
                )
            elif hunks_total <= 0 or hunks_covered != hunks_total:
                problem = (
                    f"successor-evolved old-delta hunks uncovered: "
                    f"{hunks_covered}/{hunks_total} hunks covered in the "
                    "successor merge-tree union; unabsorbed delta fails closed"
                )
            elif lines_total <= 0 or lines_covered != lines_total:
                problem = (
                    f"successor-evolved old-delta lines uncovered: "
                    f"{lines_covered}/{lines_total} substantive delta "
                    "lines covered; unabsorbed delta fails closed"
                )
            elif delta is not None and (
                int(delta.get("hunks_total") or 0) != hunks_total  # type: ignore[arg-type]
                or int(delta.get("delta_lines_total") or 0) != lines_total  # type: ignore[arg-type]
            ):
                problem = (
                    "successor-evolved counts disagree with the bundle "
                    f"old-delta for this path ({delta})"
                )
        elif kind == "generated-source-proof":
            ins = entry.get("inputs") or []
            if not is_generated_file(path) or not generated_inputs(path) or not ins or not entry.get("generator"):
                problem = "generated-source-proof requires mapped generated path, generator and inputs"
            elif not all((i.get("old_blob") and i.get("old_blob")==i.get("absorbed_blob")) or i.get("via")=="untouched-by-old" for i in ins):
                problem = "generated-source-proof input hashes unproven; fails closed"
            elif "hunk" not in evidence.lower():
                problem = "generated-source-proof must name hunk evidence"
        elif kind in ("obsolete-generated", "obsolete"):
            problem = (
                "discard exception fails closed (zero approval, #8818): "
                f"{kind} is not proven absorption; harvest the delta or "
                "prove it absorbed in the successor merge tree; no "
                "approval or claim closes it"
            )
        if (
            not problem
            and (
                kind in ("deleted", "obsolete-import")
                or bool(entry.get("absent_symbols"))
                or "obsolete" in evidence.lower()
                or "absent" in evidence.lower()
            )
            and is_sensitive_path(path)
        ):
            problem = (
                "security/money discard exception fails closed "
                "(zero approval, #8818): harvest the delta or prove "
                "it absorbed in the successor merge tree; no approval "
                "or equivalence claim closes it"
            )
        if problem:
            unabsorbed.append(path)
            absorption_reasons.append(f"{path}: {problem}")
        else:
            record = {"path": path, "kind": kind, "evidence": evidence}
            if entry.get("moved_to"):
                record["moved_to"] = entry["moved_to"]
            if named:
                record["successor_prs"] = named
            for field in (
                "hunks_total",
                "hunks_covered",
                "delta_lines_total",
                "delta_lines_covered",
            ):
                if entry.get(field) is not None:
                    record[field] = entry[field]
            if entry.get("record_id"):
                record["record_id"] = entry["record_id"]
            absorbed.append(record)

    old_only_functional = [f for f in unabsorbed if f in old_only]
    return (
        absorbed, unabsorbed, absorption_reasons,
        generated_records, old_only_functional,
    )
