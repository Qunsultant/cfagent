"""Base identical/moved/deleted absorption union (#8843 G2/J6).

Split from bundle.py (config module-line-bound contract); _base_absorption
is re-exported from pr_closure.bundle so existing imports keep
working. Generated files are never allowance-skipped here, and
deleted requires a touched successor or main-absorbed evidence;
absence inherited from a stale base alone is not deletion proof.
"""
from __future__ import annotations

from typing import Any, Dict, List, Tuple

from pr_closure.bundle_content import (
    BundleContext,
    successor_touched,
)
from pr_closure.parsers import is_allowance_file, is_generated_path


def _base_absorption(
    ctx: BundleContext, all_merged: bool
) -> Tuple[List[Dict[str, Any]], List[str]]:
    """identical/moved/deleted union evidence; remaining files.

    Generated files are never allowance-skipped here (#8843 G2):
    mapped generated is judged proof-side on source/generator,
    unmapped generated must reach remaining so mechanical
    header-generator proof (or direct identical/moved coverage
    here) judges it end to end. Only non-generated allowance
    (docs/changelog) skips.

    Deleted requires a successor that touched the path and has it
    absent in its merge tree (contributing touched successors
    only), or main-absorbed evidence (absent in every successor
    merge tree and on known, untruncated current main, with no
    successor credit). Absence inherited from a stale base alone
    is not deletion proof (J6).
    """
    absorption: List[Dict[str, Any]] = []
    remaining: List[str] = []
    for path in ctx.old_files:
        if is_allowance_file(path) and not is_generated_path(path):
            continue
        if not all_merged:
            remaining.append(path)
            continue  # fail closed: no merge-tree union, no evidence
        old_blob = ctx.blob_sha(path, ctx.old_head_sha, "old-head")
        kind = evidence = moved_to = ""
        evidence_pr = 0
        evidence_prs: List[int] = []
        absent_prs: List[int] = []
        for successor in ctx.successors:
            tree_name = str(successor.pr)
            merge_blob = ctx.blob_sha(
                path, successor.merge_commit, tree_name
            )
            if old_blob and old_blob == merge_blob:
                kind = "identical"
                evidence = (
                    f"old-head blob {old_blob} identical in successor "
                    f"merge tree {successor.merge_commit}"
                )
                evidence_pr = successor.pr
                evidence_prs = [successor.pr]
                break
            if old_blob:
                moved = next(
                    (
                        p for p, sha in ctx.tree_paths(
                            tree_name
                        ).items()
                        if sha == old_blob and p != path
                    ),
                    "",
                )
                if moved:
                    kind = "moved"
                    moved_to = moved
                    evidence = (
                        f"old-head blob {old_blob} present in "
                        f"successor merge tree "
                        f"{successor.merge_commit} at {moved}"
                    )
                    evidence_pr = successor.pr
                    evidence_prs = [successor.pr]
                    break
            # Absence is proven only off a complete tree.
            if tree_name not in ctx.truncated and \
                    path not in ctx.tree_paths(tree_name):
                absent_prs.append(successor.pr)
        if (
            not kind
            and ctx.successors
            and len(absent_prs) == len(ctx.successors)
            and ctx.blob_sha(path, ctx.old_base_sha, "old-base")
        ):
            touched_absent = [
                successor.pr for successor in ctx.successors
                if successor.pr in absent_prs
                and successor_touched(successor, path)
            ]
            main_absorbed = (
                bool(ctx.main_sha)
                and "main" not in ctx.truncated
                and path not in ctx.tree_paths("main")
            )
            if touched_absent:
                kind = "deleted"
                evidence = (
                    "present at old base, absent in every successor "
                    f"merge tree; successor deletion by "
                    f"{touched_absent} (touched successors only)"
                )
                evidence_pr = touched_absent[0]
                evidence_prs = touched_absent
            elif main_absorbed:
                kind = "deleted"
                evidence = (
                    "main-absorbed: present at old base, absent in "
                    "every successor merge tree and current main "
                    f"{ctx.main_sha}; no successor credit"
                )
                evidence_pr = 0
                evidence_prs = []
        if kind:
            entry: Dict[str, Any] = {
                "path": path, "kind": kind, "evidence": evidence,
                "successor_pr": evidence_pr,
                "successor_prs": evidence_prs,
            }
            if moved_to:
                entry["moved_to"] = moved_to
            absorption.append(entry)
        else:
            remaining.append(path)
    return absorption, remaining
