"""Mechanical classification for still-unabsorbed files (#8478).

Typed Python port of the second embedded-python block in
superseded_proof_bundle.sh: main-absorbed / archived /
moved-evolved hunk coverage, then a GENERATED obsolete evidence
record. Fail closed: no coverage and no approval means the
verifier still refuses closure, file named. Also emits
kind=obsolete entries from structured Obsolete-Evidence claims
(#8416); emitting never bypasses verifier equivalence/approval.
"""
from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple

from pr_closure.bundle_content import BundleContext
from pr_closure.classify import (
    archive_candidates,
    generated_obsolete_record,
    parse_hunks,
)
from pr_closure.classify_delta import classify_delta
from pr_closure.parsers import is_allowance_file, is_sensitive_path

_CLAIM_RE = re.compile(
    r"(?im)^\s*obsolete-evidence:\s*path=(\S+)\s+proposed-by=@?([\w.-]+)\s+"
    r"equivalence=(.+?)\s*$"
)
_CLAIM_PATH_RE = re.compile(r"(?im)^\s*obsolete-evidence:\s*path=(\S+)")
_APPROVAL_RE = re.compile(
    r"(?im)^\s*obsolete-approval:\s*record=([0-9a-f]{16})\b"
)


def mechanical_evidence(
    ctx: BundleContext,
    remaining: List[str],
    patches: Dict[str, Any],
    absorption: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """Append mechanical entries to absorption; return generated
    obsolete records."""
    claim_paths = set()
    approval_records = set()
    for comment in ctx.old_comments:
        body = comment.get("body") or "" if isinstance(comment, dict) else ""
        claim_paths.update(_CLAIM_PATH_RE.findall(body))
        approval_records.update(_APPROVAL_RE.findall(body))

    successor_trees = [
        (s.pr, s.merge_commit, ctx.tree_paths(str(s.pr)))
        for s in ctx.successors
    ]
    main_tree = ctx.tree_paths("main") if ctx.main_sha else {}
    absorbed_paths = {entry["path"] for entry in absorption}
    generated_obsolete: List[Dict[str, Any]] = []

    for path in remaining:
        if path in absorbed_paths or is_allowance_file(path):
            continue
        patch = patches.get(path)
        hunks = parse_hunks(patch)
        lines_total = sum(
            len(h["added"]) + len(h["removed"]) for h in hunks
        )
        base_text = ctx.content_text(
            path, ctx.old_base_sha, "old-base"
        ) or ""
        old_blob = ctx.trees.get("old-head", {}).get(path, "")
        outcome_entry: Optional[Dict[str, Any]] = None

        def try_candidate(candidate, ref, tree_name, kind, label, prs):
            cand_blob = ctx.trees.get(tree_name, {}).get(candidate, "")
            if old_blob and cand_blob and old_blob == cand_blob:
                return {
                    "path": path, "kind": kind, "moved_to": candidate,
                    "successor_prs": prs,
                    "hunks_total": max(len(hunks), 1),
                    "hunks_covered": max(len(hunks), 1),
                    "delta_lines_total": max(lines_total, 1),
                    "delta_lines_covered": max(lines_total, 1),
                    "evidence": (
                        f"{kind}: old-head blob byte-identical in "
                        f"{label} {candidate} "
                        "(hunk coverage by identity)"
                    ),
                }
            text = ctx.content_text(candidate, ref, tree_name)
            if text is None:
                return None
            outcome = (
                classify_delta(path, patch, [text], base_text)
                if hunks else None
            )
            if (
                outcome and outcome["kind"] == "obsolete-import"
                and is_sensitive_path(path)
            ):
                # Never relabel obsolescence on a sensitive path;
                # fall through to the generated record (#8478).
                return None
            if outcome:
                return {
                    "path": path, "kind": kind, "moved_to": candidate,
                    "absent_symbols": outcome.get("absent_symbols") or [],
                    "successor_prs": prs,
                    "hunks_total": outcome["hunks_total"],
                    "hunks_covered": outcome["hunks_covered"],
                    "delta_lines_total": outcome["delta_lines_total"],
                    "delta_lines_covered": outcome["delta_lines_covered"],
                    "evidence": (
                        f"{kind}: every old-delta hunk covered in "
                        f"{label} {candidate}; " + outcome["evidence"]
                    ),
                }
            return None

        for candidate in archive_candidates(path):
            for pr, merge_commit, tree in successor_trees:
                if candidate in tree:
                    outcome_entry = try_candidate(
                        candidate, merge_commit, str(pr), "archived",
                        f"successor merge tree #{pr}@{merge_commit}", [pr],
                    )
                if outcome_entry:
                    break
            if not outcome_entry and candidate in main_tree:
                outcome_entry = try_candidate(
                    candidate, ctx.main_sha, "main", "archived",
                    f"current main {ctx.main_sha}", [],
                )
            if outcome_entry:
                break
        if not outcome_entry:
            basename = path.rpartition("/")[2]
            for successor in ctx.successors:
                for candidate in successor.files:
                    if candidate == path or (
                        candidate.rpartition("/")[2] != basename
                    ):
                        continue
                    if candidate.startswith("archive/"):
                        continue
                    outcome_entry = try_candidate(
                        candidate, successor.merge_commit,
                        str(successor.pr), "moved-evolved",
                        f"successor merge tree "
                        f"#{successor.pr}@{successor.merge_commit}",
                        [successor.pr],
                    )
                    if outcome_entry:
                        break
                if outcome_entry:
                    break
        if not outcome_entry and ctx.main_sha and path in main_tree:
            entry = try_candidate(
                path, ctx.main_sha, "main", "main-absorbed",
                f"current main {ctx.main_sha}", [],
            )
            if entry:
                entry.pop("moved_to", None)
                outcome_entry = entry
        if outcome_entry:
            absorption.append(outcome_entry)
            absorbed_paths.add(path)
            continue
        # Unknown delta or unproven rename fails closed with NO
        # generated record (#8475 residuals preserved).
        if not hunks:
            continue
        rename_unproven = False
        for successor, (_, _, tree) in zip(
            ctx.successors, successor_trees
        ):
            if successor.renames_unknown:
                rename_unproven = True
            for rename in successor.renames:
                if rename.get("from") == path and (
                    rename.get("to") not in tree
                ):
                    rename_unproven = True
        if rename_unproven:
            continue
        facts = {
            "present_in_successor_trees": any(
                path in tree for _, _, tree in successor_trees
            ),
            "present_on_main": path in main_tree,
            "archive_candidate_present": any(
                candidate in tree
                for candidate in archive_candidates(path)
                for _, _, tree in successor_trees
            ) or any(
                c in main_tree for c in archive_candidates(path)
            ),
            "successor_touched_same_file": any(
                path in s.files for s in ctx.successors
            ),
            "delta_hunks": len(hunks),
            "delta_lines": lines_total,
            "sensitive": is_sensitive_path(path),
        }
        record = generated_obsolete_record(ctx.old_pr, path, facts)
        generated_obsolete.append(record)
        if path not in claim_paths or (
            record["record_id"] in approval_records
        ):
            absorption.append(
                {
                    "path": path,
                    "kind": "obsolete-generated",
                    "record_id": record["record_id"],
                    "evidence": (
                        "generated obsolete evidence record "
                        f"{record['record_id']}: facts {facts}; "
                        "approval required, approver != proposer"
                    ),
                }
            )
    return generated_obsolete


def obsolete_claim_entries(
    ctx: BundleContext, absorbed: List[Dict[str, Any]]
) -> List[Dict[str, Any]]:
    """kind=obsolete entries for claimed files with no other entry."""
    absorbed_paths = {entry["path"] for entry in absorbed}
    claims: Dict[str, str] = {}
    for comment in ctx.old_comments:
        body = comment.get("body") or "" if isinstance(comment, dict) else ""
        for match in _CLAIM_RE.finditer(body):
            claims[match.group(1)] = match.group(3).strip()
    return [
        {"path": path, "kind": "obsolete", "evidence": claims[path]}
        for path in ctx.old_files
        if path in claims
        and path not in absorbed_paths
        and not is_allowance_file(path)
    ]
