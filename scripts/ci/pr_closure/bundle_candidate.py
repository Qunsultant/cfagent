"""Candidate coverage judgement for mechanical absorption (#8843).

Split from bundle_mechanical.py (config module-line-bound contract); the
helpers here are re-exported from bundle_mechanical so existing
imports keep working. Joint-union candidate judgement (J4):
texts merge across touched successors and only actual
contributors are credited. Sensitive-path absent-symbol /
obsolete-import outcomes never qualify. Successor-evolved
added-lines absorption (#8878) also lives here: a merged
successor touched the file and every substantive old added line
is covered in the successor merge tree; removed lines are not
judged, and deletion-only delta never qualifies.
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from pr_closure.bundle_content import (
    BundleContext,
    actual_contributors,
    successor_touched,
)
from pr_closure.classify_delta import classify_delta
from pr_closure.parsers import is_sensitive_path


def _sensitive_blocked(path, outcome):
    return bool(outcome) and is_sensitive_path(path) and (
        outcome["kind"] == "obsolete-import"
        or outcome.get("absent_symbols"))


def _candidate_entry(ctx, path, patch, hunks, lines_total,
                     base_text, old_blob, added, candidate,
                     kind, pairs, label):
    """Joint-union candidate judgement (#8843 J4): merge
    texts across touched successors, contributing actual."""
    for pr, text in pairs:
        tree = ctx.trees.get(str(pr), {})
        if old_blob and tree.get(candidate, "") == old_blob:
            return {
                "path": path, "kind": kind,
                "moved_to": candidate, "successor_prs": [pr],
                "hunks_total": max(len(hunks), 1),
                "hunks_covered": max(len(hunks), 1),
                "delta_lines_total": max(lines_total, 1),
                "delta_lines_covered": max(lines_total, 1),
                "evidence": (
                    f"{kind}: old-head blob byte-identical "
                    f"in {label} {candidate} "
                    "(hunk coverage by identity)"),
            }
    if not hunks or not pairs:
        return None

    def judge(texts, selected=None):
        selected = pairs if selected is None else selected
        return classify_delta(
            path, patch, texts, base_text,
            tree_paths=[
                set(ctx.tree_paths(str(pr)))
                for pr, _ in selected
            ],
        )

    outcome = judge([text for _, text in pairs])
    if not outcome or _sensitive_blocked(path, outcome):
        return None
    return {
        "path": path, "kind": kind, "moved_to": candidate,
        "absent_symbols": outcome.get("absent_symbols") or [],
        "successor_prs": actual_contributors(
            pairs, judge, added),
        "hunks_total": outcome["hunks_total"],
        "hunks_covered": outcome["hunks_covered"],
        "delta_lines_total": outcome["delta_lines_total"],
        "delta_lines_covered": outcome["delta_lines_covered"],
        "evidence": (
            f"{kind}: every old-delta hunk covered in "
            f"{label} {candidate}; " + outcome["evidence"]),
    }


def _touched_pairs(ctx, successor_trees, old_blob, candidate):
    pairs = []
    for successor, (pr, commit, tree) in zip(
            ctx.successors, successor_trees):
        if successor.renames_unknown:
            continue
        if candidate not in tree:
            continue
        if not successor_touched(successor, candidate):
            continue
        text = ctx.content_text(candidate, commit, str(pr))
        # Identical blob proves by identity even when the
        # candidate text itself is unknown.
        if text is not None or (
                old_blob and tree.get(candidate, "") == old_blob):
            pairs.append((pr, text or ""))
    return pairs


def _main_candidate(ctx, main_tree, path, patch, hunks,
                    lines_total, base_text, old_blob,
                    candidate, kind):
    if not ctx.main_sha or candidate not in main_tree:
        return None
    if old_blob and main_tree.get(candidate, "") == old_blob:
        return {
            "path": path, "kind": kind, "moved_to": candidate,
            "successor_prs": [],
            "hunks_total": max(len(hunks), 1),
            "hunks_covered": max(len(hunks), 1),
            "delta_lines_total": max(lines_total, 1),
            "delta_lines_covered": max(lines_total, 1),
            "evidence": (
                f"{kind}: old-head blob byte-identical in "
                f"current main {ctx.main_sha} {candidate} "
                "(hunk coverage by identity)"),
        }
    text = ctx.content_text(candidate, ctx.main_sha, "main")
    if text is None or not hunks:
        return None
    outcome = classify_delta(
        path, patch, [text], base_text,
        tree_paths=[set(main_tree)],
    )
    if not outcome or _sensitive_blocked(path, outcome):
        return None
    return {
        "path": path, "kind": kind, "moved_to": candidate,
        "absent_symbols": outcome.get("absent_symbols") or [],
        "successor_prs": [],
        "hunks_total": outcome["hunks_total"],
        "hunks_covered": outcome["hunks_covered"],
        "delta_lines_total": outcome["delta_lines_total"],
        "delta_lines_covered": outcome["delta_lines_covered"],
        "evidence": (
            f"{kind}: every old-delta hunk covered in "
            f"current main {ctx.main_sha} {candidate}; "
            + outcome["evidence"]),
    }


def _successor_added_entry(
    ctx: BundleContext, path: str, patch: Any,
    hunks: List[Dict[str, Any]], lines_total: int,
) -> Optional[Dict[str, Any]]:
    """Successor-evolved added-lines absorption (#8878): a merged
    successor touched the file and every substantive old added
    line is covered in the successor merge tree (classify_delta
    added-only clauses). Removed lines are not judged: composed
    delta retained successor/main evolution the old patch removed
    relative to its merge-base. Deletion-only delta, untouched
    file, unknown rename map, unknown merge/old-head text, and
    sensitive-path absent-symbol/obsolete-import outcomes never
    qualify (sensitive gate not weakened)."""
    added = [line for hunk in hunks for line in hunk["added"]]
    if not added:
        return None
    pairs = []
    for successor in ctx.successors:
        if successor.renames_unknown:
            continue
        if path not in successor.files:
            continue
        text = ctx.content_text(
            path, successor.merge_commit, str(successor.pr)
        )
        if text:
            pairs.append((successor.pr, text))
    if not pairs:
        return None
    old_head_text = ctx.content_text(
        path, ctx.old_head_sha, "old-head"
    )
    if old_head_text is None:
        return None

    def judge(texts, selected=None):
        selected = pairs if selected is None else selected
        return classify_delta(
            path, patch, texts, "",
            added_only=True, old_head_text=old_head_text,
            tree_paths=[
                set(ctx.tree_paths(str(pr))) for pr, _ in selected
            ],
        )

    outcome = judge([text for _, text in pairs])
    if not outcome:
        return None
    contributing = actual_contributors(pairs, judge, added)
    absent = outcome.get("absent_symbols") or []
    if is_sensitive_path(path) and (
        absent or outcome["kind"] == "obsolete-import"
    ):
        return None
    trees = ", ".join(
        f"#{s.pr}@{s.merge_commit}"
        for s in ctx.successors if s.pr in contributing
    )
    return {
        "path": path, "kind": "successor-evolved",
        "absent_symbols": absent,
        "successor_prs": contributing,
        "hunks_total": len(hunks),
        "hunks_covered": len(hunks),
        "delta_lines_total": lines_total,
        "delta_lines_covered": lines_total,
        "evidence": (
            f"successor-evolved added-lines: successor touched "
            f"{path}; every old added line covered in successor "
            f"merge tree union {trees}; {len(hunks)} old-delta "
            f"hunk(s) covered by added-line proof; "
            + outcome["evidence"]
        ),
    }
