"""Historical-main absorption for pr-closure bundles (#8878, #8900).

Split from bundle_mechanical.py (config module-line-bound contract); the
helpers here are re-exported from bundle_mechanical so existing
imports keep working. Fail closed: unproven history, a deleted or
identical current-main blob, or a truncated main tree never
qualifies; genuine delta that never landed on main never qualifies.
"""
from __future__ import annotations

import re
from collections import Counter
from typing import Any, Dict, List, Optional

from pr_closure.bundle_content import BundleContext
from pr_closure.classify import (
    IMPORT_RE,
    census_key,
    imported_symbols,
    import_symbols,
)
from pr_closure.parsers import is_sensitive_path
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
