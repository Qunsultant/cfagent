"""Mechanical classification for still-unabsorbed files (#8478, #8878).

Typed Python port of the second embedded-python block in
superseded_proof_bundle.sh: main-absorbed / archived /
moved-evolved hunk coverage, then a GENERATED obsolete evidence
record (audit only). Fail closed: discard exceptions block until
harvested or proven absorbed; zero approval (#8818) — no comment
or claim satisfies absorption.
"""
from __future__ import annotations

import re
from collections import Counter
from typing import Any, Dict, List, Optional, Tuple

from pr_closure.bundle_content import BundleContext
from pr_closure.classify import (
    archive_candidates,
    census_key,
    generated_obsolete_record,
    imported_symbols,
    import_symbols,
    IMPORT_RE,
    parse_hunks,
)
from pr_closure.classify_delta import classify_delta
from pr_closure.parsers import (
    generated_generator_refs,
    is_allowance_file,
    is_sensitive_path,
)
from pr_closure.generated_source import generated_source_entry
from shared.git import run_git_bytes


_FULL_SHA_RE = re.compile(r"^[0-9a-f]{40}$")


def _historical_main_commit(
    ctx: BundleContext, path: str, old_blob: str
) -> str:
    """Commit on current main's history where old_blob was the blob
    at exactly this path, or "" when unproven (fail closed).

    Local git only (CI checks out fetch-depth 0): --find-object
    names commits where the blob entered/left the tree, the raw
    diff is pathspec-limited to the literal path, and the raw
    old/new blob at that path must equal old_blob. A blob that was
    only ever at another path, or only on a side branch, never
    qualifies; unknown history yields no evidence (#8878).
    """
    if not _FULL_SHA_RE.match(ctx.main_sha or ""):
        return ""
    if not _FULL_SHA_RE.match(old_blob or ""):
        return ""
    code, out, _ = run_git_bytes([
        "--literal-pathspecs", "log", "--no-renames", "--raw",
        "--no-abbrev", "--format=%H",
        f"--find-object={old_blob}", ctx.main_sha, "--", path,
    ])
    if code != 0:
        return ""
    commit = ""
    for raw in out.splitlines():
        line = raw.decode("utf-8", "replace")
        if _FULL_SHA_RE.match(line.strip()):
            commit = line.strip()
            continue
        if not line.startswith(":"):
            continue
        meta, sep, raw_path = line.partition("\t")
        if not sep or raw_path != path:
            continue
        parts = meta.split()
        if len(parts) >= 4 and old_blob in (parts[2], parts[3]):
            return commit
    return ""


def _stale_base_entry(
    ctx: BundleContext, path: str, old_blob: str,
    main_tree: Dict[str, str], hunks: List[Dict[str, Any]],
    lines_total: int,
) -> Optional[Dict[str, Any]]:
    """Stale-base absorption (#8878): old-head blob is a historical
    blob on main for the same path AND current main evolved to a
    different blob at that path. Present-but-evolved is required:
    deleted on current main, identical current blob, truncated
    main tree, or unproven history never qualifies here."""
    if not hunks or not old_blob or "main" in ctx.truncated:
        return None
    main_blob = main_tree.get(path, "")
    if not main_blob or main_blob == old_blob:
        return None
    commit = _historical_main_commit(ctx, path, old_blob)
    if not commit:
        return None
    return {
        "path": path, "kind": "main-absorbed",
        "successor_prs": [],
        "hunks_total": len(hunks),
        "hunks_covered": len(hunks),
        "delta_lines_total": lines_total,
        "delta_lines_covered": lines_total,
        "evidence": (
            f"main-absorbed stale-base: old-head blob {old_blob} "
            f"historical on main for {path} at {commit}; current "
            f"main {ctx.main_sha} evolved to blob {main_blob}; "
            f"{len(hunks)} old-delta hunk(s) superseded by main "
            "evolution, no unique old content discarded"
        ),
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
    merge_texts: List[str] = []
    contributing: List[int] = []
    for successor in ctx.successors:
        if successor.renames_unknown:
            continue
        if path not in successor.files:
            continue
        text = ctx.content_text(
            path, successor.merge_commit, str(successor.pr)
        )
        if text:
            merge_texts.append(text)
            contributing.append(successor.pr)
    if not contributing:
        return None
    old_head_text = ctx.content_text(
        path, ctx.old_head_sha, "old-head"
    )
    if old_head_text is None:
        return None
    outcome = classify_delta(
        path, patch, merge_texts, "",
        added_only=True, old_head_text=old_head_text,
    )
    if not outcome:
        return None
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


def _historical_main_lines(
    ctx: BundleContext, path: str
) -> Optional[set]:
    """Substantive lines ever added at exactly this path in
    current main ancestor history, or None when unproven.

    Local git only (watchdog checkout fetch-depth 0):
    first-parent merge diffs included so successor merge
    additions count; literal pathspec, exact path. Unknown
    history yields None and the caller fails closed (#8900).
    """
    if not _FULL_SHA_RE.match(ctx.main_sha or ""):
        return None
    code, out, _ = run_git_bytes([
        "--literal-pathspecs", "log", "--no-renames",
        "--diff-merges=first-parent", "--patch", "-U0",
        "--format=%H", ctx.main_sha, "--", path,
    ])
    if code != 0:
        return None
    lines = set()
    for raw in out.splitlines():
        line = raw.decode("utf-8", "replace")
        if line.startswith("+") and not line.startswith("+++"):
            lines.add(line[1:].strip())
    return lines


def _historical_lines_entry(
    ctx: BundleContext, path: str, old_blob: str,
    main_tree: Dict[str, str], hunks: List[Dict[str, Any]],
    lines_total: int,
) -> Optional[Dict[str, Any]]:
    """Historical-lines absorption (#8900): every substantive
    old added line was present at the same path in current
    main ancestor history, or is covered in current main
    (exact / import-by-symbol / census key), AND current main
    evolved to a different blob at that path. Genuine delta
    that never landed on main, deletion-only delta, absent
    current main, unknown history, and sensitive absent-import
    outcomes never qualify."""
    added = [line for hunk in hunks for line in hunk["added"]]
    if not added or not old_blob or "main" in ctx.truncated:
        return None
    main_blob = main_tree.get(path, "")
    if not main_blob or main_blob == old_blob:
        return None
    main_text = ctx.content_text(path, ctx.main_sha, "main")
    if main_text is None:
        return None
    main_lines = Counter(
        line.strip() for line in main_text.splitlines()
    )
    imported = imported_symbols(main_text)
    main_census = {
        key for line in main_text.splitlines()
        if (key := census_key(line.strip())) is not None
    }
    if is_sensitive_path(path):
        for line in added:
            if IMPORT_RE.match(line):
                symbols = import_symbols(line)
                if symbols and any(
                    s not in imported for s in symbols
                ):
                    return None
    uncovered = []
    for line in added:
        if main_lines[line] > 0:
            continue
        if IMPORT_RE.match(line):
            symbols = import_symbols(line)
            if symbols and all(s in imported for s in symbols):
                continue
        key = census_key(line)
        if key and key in main_census:
            continue
        uncovered.append(line)
    historical_count = 0
    if uncovered:
        historical = _historical_main_lines(ctx, path)
        if historical is None:
            return None
        if any(line not in historical for line in uncovered):
            return None
        historical_count = len(uncovered)
    return {
        "path": path, "kind": "main-absorbed",
        "successor_prs": [],
        "hunks_total": len(hunks),
        "hunks_covered": len(hunks),
        "delta_lines_total": lines_total,
        "delta_lines_covered": lines_total,
        "evidence": (
            f"main-absorbed historical-lines: every old added "
            f"line present at {path} in current main "
            f"{ctx.main_sha} or its ancestor history "
            f"({historical_count} historical, "
            f"{len(added) - historical_count} current); "
            f"current main evolved to blob {main_blob}; "
            f"{len(hunks)} old-delta hunk(s) superseded by "
            "main evolution, no unique old content discarded"
        ),
    }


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
            if outcome and is_sensitive_path(path) and (
                outcome["kind"] == "obsolete-import"
                or outcome.get("absent_symbols")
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
        if not outcome_entry:
            # #8878: composed successor delta first (successor
            # touched + added lines covered), then stale-base
            # historical-main identity. Both fail closed to the
            # generated discard exception below.
            outcome_entry = _successor_added_entry(
                ctx, path, patch, hunks, lines_total
            ) or _stale_base_entry(
                ctx, path, old_blob, main_tree, hunks, lines_total
            ) or _historical_lines_entry(
                ctx, path, old_blob, main_tree, hunks, lines_total
            ) or generated_source_entry(ctx, path, hunks, lines_total, successor_trees, main_tree)
        if not outcome_entry and hunks and not any(
            line for hunk in hunks for line in hunk["added"]
        ):
            # Deletion-only old delta (#8936/#8951): the old PR only
            # removed this path, and a merged successor (or current
            # main) also has it absent -- the deletion itself is the
            # absorbed delta. Previously no clause judged this, so
            # double-archive deletions a successor also performed
            # fell through to the obsolete-generated discard record
            # and blocked closure forever. Sensitive paths keep
            # failing closed in proof_absorption (deleted kind).
            absent_successors = [
                pr for pr, _, tree in successor_trees if path not in tree
            ]
            touched = [
                s.pr for s in ctx.successors if path in s.files
            ]
            if absent_successors and (touched or path not in main_tree):
                outcome_entry = {
                    "path": path, "kind": "deleted",
                    "successor_prs": touched or absent_successors,
                    "evidence": (
                        "deleted: old delta is deletion-only and "
                        f"{path} is absent in successor merge "
                        f"tree(s) {absent_successors} and current "
                        f"main {ctx.main_sha}; successor deletion "
                        "absorbs the old deletion, no unique old "
                        "content discarded"
                    ),
                }
        if outcome_entry:
            absorption.append(outcome_entry)
            absorbed_paths.add(path)
            continue
        # Generated/evolving files must not block closure (owner
        # 2026-12-27): proof compares source/generator, not the
        # generated artifact. Absorbed only when the old-head
        # header names its generator AND that generator is present
        # in a successor merge tree or current main — the artifact
        # is regenerated in CI, so an evolved/formatting delta is
        # not work loss. No named/present generator: fail closed
        # below, exactly like any other delta. Sensitive paths
        # never take this route.
        if not is_sensitive_path(path):
            old_text = ctx.content_text(
                path, ctx.old_head_sha, "old-head"
            )
            refs = generated_generator_refs(old_text or "")
            if refs:
                proven = None
                for ref in refs:
                    for pr, merge_commit, tree in successor_trees:
                        if ref in tree:
                            proven = (ref, f"successor merge tree #{pr}", [pr])
                            break
                    if proven is None and ref in main_tree:
                        proven = (ref, "current main", [])
                    if proven is not None:
                        break
                if proven is not None:
                    ref, where, prs = proven
                    absorption.append({
                        "path": path,
                        "kind": "generated-evolved",
                        "successor_prs": prs,
                        "hunks_total": max(len(hunks), 1),
                        "hunks_covered": max(len(hunks), 1),
                        "delta_lines_total": max(lines_total, 1),
                        "delta_lines_covered": max(lines_total, 1),
                        "evidence": (
                            f"generated-evolved: hunk delta is generated "
                            f"output; generator {ref} present in {where}; "
                            "proof compares source/generator, artifact "
                            "regenerated in CI — evolved generated delta "
                            "is not work loss"
                        ),
                    })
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



