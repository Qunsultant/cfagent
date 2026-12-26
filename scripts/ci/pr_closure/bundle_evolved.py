"""Successor-evolved bundle evidence (#8112/#8758 slice 1).

Typed Python port of the embedded python in
superseded_proof_bundle.sh: old-delta summary for every functional
old file, plus successor-evolved absorption for remaining shared
files whose every old-delta hunk is covered in the union of the
successors' merge trees. Any failure yields no evolved evidence
(fail closed) and never crashes the bundle (caller enforces).
"""
from __future__ import annotations

import difflib
import json
import sys
from typing import Any, Dict, List, Tuple

from pr_closure.bundle_content import BundleContext
from pr_closure.classify import parse_hunks
from pr_closure.classify_delta import classify_delta
from pr_closure.parsers import is_allowance_file
from shared.gh import gh_api, gh_api_json


def fetch_patches(ctx: BundleContext) -> List[Dict[str, Any]]:
    """Paginated pulls/files patches (compare API caps at 300 files).
    Fetch failure yields [] exactly as the Bash builder did."""
    code, out, _ = gh_api(
        f"repos/{ctx.repo}/pulls/{ctx.old_pr}/files?per_page=100",
        jq=".[] | {filename, patch, previous_filename}",
        paginate=True,
    )
    if code != 0:
        return []
    entries = []
    for line in out.splitlines():
        if line.strip():
            entries.append(json.loads(line))
    return entries


def _backfill_patches(
    ctx: BundleContext,
    patches: Dict[str, Any],
    renamed_from: Dict[str, str],
    remaining: List[str],
) -> None:
    """Patch-null backfill: compare API first, then a difflib patch
    from old-base/old-head blob texts. A missing patch must never
    silently read as no delta; unknown text fails closed."""
    missing = [f for f in remaining if not patches.get(f)]
    if missing:
        try:
            compare = gh_api_json(
                f"repos/{ctx.repo}/compare/"
                f"{ctx.old_base_sha}...{ctx.old_head_sha}",
                timeout=120,
            )
            for entry in compare.get("files") or []:
                if entry.get("patch") and not patches.get(
                    entry.get("filename")
                ):
                    patches[entry.get("filename")] = entry["patch"]
                if entry.get("previous_filename"):
                    renamed_from.setdefault(
                        entry.get("filename"), entry["previous_filename"]
                    )
        except Exception as exc:
            print(f"successor-evolved: compare backfill: {exc}",
                  file=sys.stderr)
    for path in missing:
        if patches.get(path):
            continue
        base_text = ctx.content_text(
            renamed_from.get(path, path), ctx.old_base_sha, "old-base"
        )
        head_text = ctx.content_text(path, ctx.old_head_sha, "old-head")
        if base_text is None or head_text is None:
            continue  # unknown text is not empty: fail closed, no patch
        patches[path] = "\n".join(
            difflib.unified_diff(
                base_text.splitlines(),
                head_text.splitlines(),
                lineterm="",
                n=3,
            )
        )


def evolved_evidence(
    ctx: BundleContext, remaining: List[str]
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]],
           Dict[str, Any]]:
    """Return (absorption, old_delta, patches-by-path)."""
    patch_entries = fetch_patches(ctx)
    patches = {e.get("filename"): e.get("patch") for e in patch_entries}
    renamed_from = {
        e.get("filename"): e.get("previous_filename")
        for e in patch_entries
        if e.get("previous_filename")
    }
    _backfill_patches(ctx, patches, renamed_from, remaining)

    old_delta: List[Dict[str, Any]] = []
    absorption: List[Dict[str, Any]] = []
    for path in ctx.old_files:
        if is_allowance_file(path):
            continue
        hunks = parse_hunks(patches.get(path))
        lines_total = sum(
            len(h["added"]) + len(h["removed"]) for h in hunks
        )
        if hunks:
            old_delta.append(
                {"path": path, "hunks_total": len(hunks),
                 "delta_lines_total": lines_total}
            )
        if path not in remaining or not hunks:
            continue
        merge_texts: List[str] = []
        contributing: List[int] = []
        for successor in ctx.successors:
            if successor.renames_unknown:
                continue  # rename map unknown: fail closed here
            rename_targets = [
                r["to"] for r in successor.renames
                if r.get("from") == path and r.get("to")
            ]
            # Declared rename: read ONLY the target in merge tree.
            candidates = rename_targets if rename_targets else [path]
            text = None
            for candidate in candidates:
                text = ctx.content_text(
                    candidate, successor.merge_commit, str(successor.pr)
                )
                if text:
                    break
            if text:
                merge_texts.append(text)
                contributing.append(successor.pr)
        if not merge_texts:
            continue
        base_text = ctx.content_text(
            path, ctx.old_base_sha, "old-base"
        ) or ""
        outcome = classify_delta(
            path, patches.get(path), merge_texts, base_text
        )
        shared = any(
            path in s.files
            or any(
                r.get("from") == path or r.get("to") == path
                for r in s.renames
            )
            for s in ctx.successors
        )
        if outcome and contributing and (
            shared or outcome["kind"] != "successor-evolved"
        ):
            merge_trees = ", ".join(
                f"#{s.pr}@{s.merge_commit}"
                for s in ctx.successors if s.pr in contributing
            )
            absorption.append(
                {
                    "path": path,
                    "kind": outcome["kind"],
                    "absent_symbols": outcome.get("absent_symbols") or [],
                    "successor_prs": contributing,
                    "hunks_total": outcome["hunks_total"],
                    "hunks_covered": outcome["hunks_covered"],
                    "delta_lines_total": outcome["delta_lines_total"],
                    "delta_lines_covered": outcome["delta_lines_covered"],
                    "evidence": (
                        outcome["evidence"]
                        + f" vs old base {ctx.old_base_sha}; successor "
                        f"merge tree union {merge_trees}"
                    ),
                }
            )
    return absorption, old_delta, patches
