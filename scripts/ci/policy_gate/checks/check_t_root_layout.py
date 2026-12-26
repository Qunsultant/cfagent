"""Policy Gate check (t) — extracted verbatim from policy_gate.py (#8758 slice 3).
Behavior-identical: same verdicts and failure messages; see registry.py for order.
"""
import difflib
import json
import os
import posixpath
import re
import subprocess
from typing import Any, Dict, List, Optional, Set

from ..context import PolicyContext

def _root_layout(merge_base: str, head: str) -> Dict[str, Any]:
    """Externalized root layout, trusted base first (#8698)."""
    for ref in (merge_base, head):
        proc = subprocess.run(
            ["git", "show", f"{ref}:config/root-layout.json"],
            capture_output=True, text=True, encoding="utf-8", errors="replace",
        )
        if proc.returncode == 0:
            try:
                return json.loads(proc.stdout)
            except Exception:
                return {}
    return {}


def _root_ratchet_failures(merge_base: str, head: str) -> List[str]:
    """Check (t): root layout ratchet (#8667 scripts/tests, #8698 repo root)."""
    failures: List[str] = []
    layout = _root_layout(merge_base, head)
    allowed_dirs = set(layout.get("allowedRootDirs") or [])
    allowed_files = set(layout.get("allowedRootFiles") or [])
    residual_dirs = {
        entry.get("path") for entry in layout.get("residualRootDirs") or []
    }
    residual_files = {
        entry.get("path") for entry in layout.get("residualRootFiles") or []
    }
    status_text = subprocess.run(
        ["git", "diff", "--name-status", "-M", f"{merge_base}...{head}"],
        capture_output=True, text=True, encoding="utf-8",
    ).stdout
    for line in status_text.splitlines():
        parts = line.split("\t")
        if len(parts) < 2:
            continue
        status, path = parts[0], parts[-1]
        seg = path.split("/")
        if len(seg) == 2 and seg[0] in ("scripts", "tests"):
            if status.startswith("A") or status.startswith("R"):
                failures.append(
                    f"(t) root reorganization: new root file {path} — place it in "
                    "its category/capability subfolder, no files in root (#8667)"
                )
            elif status.startswith("M") and seg[0] == "scripts":
                failures.append(
                    f"(t) root reorganization: root script {path} modified in place "
                    "— move it into its category subfolder in the same PR (#8667)"
                )
            continue
        if not layout:
            continue
        if len(seg) == 1:
            if (status.startswith("A") or status.startswith("R")) and path not in allowed_files:
                failures.append(
                    f"(t) root reorganization: new root file {path} — place it "
                    "where it belongs under src/tests/scripts/docs/config, "
                    "no files in root (#8698)"
                )
            elif status.startswith("M") and path in residual_files:
                failures.append(
                    f"(t) root reorganization: residual root file {path} modified "
                    "in place — move it into its home in the same PR (#8698)"
                )
        elif status.startswith("A") or status.startswith("R"):
            top = seg[0]
            if top not in allowed_dirs and top not in residual_dirs:
                failures.append(
                    f"(t) root reorganization: new top-level folder {top}/ "
                    f"({path}) — place it under an existing root folder, "
                    "no new root folders (#8698)"
                )
    return failures




def check(ctx: PolicyContext) -> List[str]:
    base, head, title, body, labels = ctx.base, ctx.head, ctx.title, ctx.body, ctx.labels
    text = full_body = body
    touched_files, is_pure_docs, merge_base = ctx.touched_files, ctx.is_pure_docs, ctx.merge_base
    diff_only, skip_stale_base = ctx.diff_only, ctx.skip_stale_base
    failures: List[str] = []
    if not is_pure_docs:
        try:
            failures.extend(_root_ratchet_failures(merge_base, head))
        except Exception as e:
            failures.append(f"(t) root reorganization verification error: {e}")
    return failures
