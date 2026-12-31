"""Mechanical classification for still-unabsorbed files (#8478, #8878).

Typed Python port of the second embedded-python block in
superseded_proof_bundle.sh: main-absorbed / archived /
moved-evolved hunk coverage, then a GENERATED obsolete evidence
record (audit only). Fail closed: discard exceptions block until
harvested or proven absorbed; zero approval (#8818) — no comment
or claim satisfies absorption.
Split for the config module-line-bound contract: historical-main helpers
live in bundle_historical.py, staged-file installation in
bundle_installation.py, and candidate/successor-added judgement
in bundle_candidate.py; every moved name is re-exported here so
existing imports keep working unchanged.
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from pr_closure.bundle_candidate import (
    _candidate_entry,
    _main_candidate,
    _sensitive_blocked,
    _successor_added_entry,
    _touched_pairs,
)
from pr_closure.bundle_content import (
    BundleContext,
    successor_touched,
)
from pr_closure.bundle_historical import (
    _FULL_SHA_RE,
    _historical_lines_entry,
    _historical_main_commit,
    _historical_main_lines,
    _stale_base_entry,
)
from pr_closure.bundle_installation import _installation_entry
from pr_closure.classify import (
    archive_candidates,
    generated_obsolete_record,
    parse_hunks,
)
from pr_closure.generated_source import (
    generated_source_entry,
    header_generated_entry,
)
from pr_closure.parsers import (
    generated_inputs,
    is_allowance_file,
    is_generated_file,
    is_generated_path,
    is_sensitive_path,
)


def mechanical_evidence(
    ctx: BundleContext,
    remaining: List[str],
    patches: Dict[str, Any],
    absorption: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """Append mechanical entries to absorption; return generated
    obsolete records."""
    successor_trees = [
        (s.pr, s.merge_commit, ctx.tree_paths(str(s.pr)))
        for s in ctx.successors
    ]
    main_tree = ctx.tree_paths("main") if ctx.main_sha else {}
    absorbed_paths = {entry["path"] for entry in absorption}
    generated_obsolete: List[Dict[str, Any]] = []

    for path in remaining:
        # Generated files are never allowance-skipped in bundle
        # paths (#8843 G2): mapped generated is judged only by
        # generator/source proof, unmapped only by header-generator
        # blob proof or direct candidate coverage, else fail.
        generated = is_generated_file(path) or is_generated_path(path)
        if path in absorbed_paths or (
                is_allowance_file(path) and not generated):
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
        added = [line for h in hunks for line in h["added"]]

        if generated and generated_inputs(path):
            # Mapped generated: generator/source proof only (G2).
            outcome_entry = generated_source_entry(
                ctx, path, hunks, lines_total,
                successor_trees, main_tree)
        else:
            outcome_entry = _installation_entry(
                ctx, path, patch, hunks, lines_total, base_text,
                successor_trees, main_tree)
        if not outcome_entry and not (generated
                                      and generated_inputs(path)):
            for candidate in archive_candidates(path):
                outcome_entry = _candidate_entry(
                    ctx, path, patch, hunks, lines_total, base_text,
                    old_blob, added, candidate, "archived",
                    _touched_pairs(
                        ctx, successor_trees, old_blob, candidate),
                    "successor merge tree union",
                ) or _main_candidate(
                    ctx, main_tree, path, patch, hunks, lines_total,
                    base_text, old_blob, candidate, "archived")
                if outcome_entry:
                    break
        if not outcome_entry and not (generated
                                      and generated_inputs(path)):
            basename = path.rpartition("/")[2]
            candidates = []
            for successor in ctx.successors:
                for candidate in successor.files:
                    if candidate == path or (
                            candidate.rpartition("/")[2] != basename):
                        continue
                    if candidate.startswith("archive/"):
                        continue
                    if candidate not in candidates:
                        candidates.append(candidate)
            for candidate in candidates:
                outcome_entry = _candidate_entry(
                    ctx, path, patch, hunks, lines_total, base_text,
                    old_blob, added, candidate, "moved-evolved",
                    _touched_pairs(
                        ctx, successor_trees, old_blob, candidate),
                    "successor merge tree union")
                if outcome_entry:
                    break
        if not outcome_entry and not generated:
            entry = _main_candidate(
                ctx, main_tree, path, patch, hunks, lines_total,
                base_text, old_blob, path, "main-absorbed")
            if entry:
                entry.pop("moved_to", None)
                outcome_entry = entry
        if not outcome_entry and not generated:
            # #8878: composed successor delta first (successor
            # touched + added lines covered), then stale-base
            # historical-main identity. Both fail closed below.
            outcome_entry = _successor_added_entry(
                ctx, path, patch, hunks, lines_total
            ) or _stale_base_entry(
                ctx, path, old_blob, main_tree, hunks, lines_total
            ) or _historical_lines_entry(
                ctx, path, old_blob, main_tree, hunks, lines_total
            )
        if not outcome_entry and generated:
            # Unmapped generated: header-generator blob proof
            # (rename-resolved, never presence-only; G3), else
            # the obsolete record below fails it closed (G2).
            outcome_entry = header_generated_entry(
                ctx, path, hunks, lines_total,
                successor_trees, main_tree)
        if not outcome_entry and hunks and not added:
            # Deletion-only old delta (#8936/#8951, J6): requires
            # a successor that touched (deleted) the path and has
            # it absent in its merge tree, contributing touched
            # only; or main-absorbed evidence: absent in every
            # successor tree and on known current main, with no
            # successor credit. Sensitive deleted still fails in
            # proof_absorption.
            touched_absent = [
                s.pr for s, (_, _, tree) in zip(
                    ctx.successors, successor_trees)
                if successor_touched(s, path) and path not in tree
            ]
            absent_everywhere = bool(successor_trees) and all(
                path not in tree for _, _, tree in successor_trees)
            main_absorbed = (
                absent_everywhere and bool(ctx.main_sha)
                and "main" not in ctx.truncated
                and path not in main_tree)
            if touched_absent or main_absorbed:
                prs = touched_absent
                where = (
                    f"successor deletion by {touched_absent}"
                    if touched_absent else
                    f"main-absorbed: absent in every successor "
                    f"merge tree and current main {ctx.main_sha}")
                outcome_entry = {
                    "path": path, "kind": "deleted",
                    "successor_prs": prs,
                    "hunks_total": len(hunks),
                    "hunks_covered": len(hunks),
                    "delta_lines_total": lines_total,
                    "delta_lines_covered": lines_total,
                    "evidence": (
                        "deleted: old delta is deletion-only and "
                        f"{path} is absent after {where}; the "
                        "deletion itself is absorbed, no unique "
                        "old content discarded; "
                        f"{len(hunks)} old-delta hunk(s) covered"),
                }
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
        record = generated_obsolete_record(
            ctx.old_pr, path, facts,
            old_head_sha=ctx.old_head_sha,
            old_base_sha=ctx.old_base_sha,
            successor_prs=[s.pr for s in ctx.successors],
            merge_commits=[s.merge_commit for s in ctx.successors],
        )
        generated_obsolete.append(record)
        absorption.append(
            {
                "path": path,
                "kind": "obsolete-generated",
                "record_id": record["record_id"],
                "evidence": (
                    "generated obsolete evidence record "
                    f"{record['record_id']}: facts {facts}; "
                    "discard exception, zero approval: harvest or "
                    "prove absorbed"
                ),
            }
        )
    return generated_obsolete
