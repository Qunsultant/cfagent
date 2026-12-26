"""Policy Gate check (j) — extracted verbatim from policy_gate.py (#8758 slice 3).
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

def check(ctx: PolicyContext) -> List[str]:
    base, head, title, body, labels = ctx.base, ctx.head, ctx.title, ctx.body, ctx.labels
    text = full_body = body
    touched_files, is_pure_docs, merge_base = ctx.touched_files, ctx.is_pure_docs, ctx.merge_base
    diff_only, skip_stale_base = ctx.diff_only, ctx.skip_stale_base
    failures: List[str] = []
    # (j) Deprecation completeness (owner direction 2026-10-27, #1894):
    # Deprecated code must not be used, and a deprecation must name what
    # superseded it — e.g. 'superseded by src/new_module.ts'. Applies to
    # ADDED lines in code files only (src/, scripts/); tests, docs, and
    # prose are excluded because their comments routinely mention
    # already-deprecated APIs without declaring a new deprecation.
    # Lines negating deprecation ("not deprecated", "never deprecated")
    # are not markers. File-level: if a file's added lines contain any
    # marker but no superseding reference anywhere in that file's added
    # lines, the deprecation is incomplete.
    try:
        diff_text = subprocess.run(
            # --no-renames (#8142): rename pairing would hide the
            # deleted old path, breaking net counting below.
            ["git", "diff", "--no-renames", base, head],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=True,
        ).stdout
        # Issue #1894, refined in #3504: match deliberate deprecation markers
        # (JSDoc deprecation tag, uppercase directive, or comment-leading directive tags),
        # distinguishing them from casual conversational prose; superseded by Issue #3504 scoped regex.
        deprecation_re = re.compile(
            r"@[dD]eprecated\b"
            r"|\bDEPRECATED\s*[:—\-]"
            r"|/\*\s*DEPRECATED\s*\*/"
            r"|^\s*(?://|/\*|\*|#)\s*(?:deprecated|Deprecated|DEPRECATED)\b"
        )
        negation_re = re.compile(
            r"\b(not|never|isn'?t)\s+deprecated\b|not-deprecated", re.IGNORECASE
        )
        superseding_re = re.compile(
            r"superseded\s+by|superseded-by|replaced\s+by|in\s+favor\s+of|use\s+.+\s+instead",
            re.IGNORECASE,
        )
        current_path = None
        current_added: List[str] = []
        file_chunks = []

        def flush():
            if current_path is not None:
                file_chunks.append((current_path, list(current_added)))

        for line in diff_text.splitlines():
            if line.startswith("diff --git "):
                flush()
                current_path = None
                current_added = []
                continue
            if line.startswith("+++ "):
                target = line[4:].strip()
                if target.startswith("b/"):
                    target = target[2:]
                current_path = target
                continue
            if current_path is not None and line.startswith("+") and not line.startswith("+++"):
                current_added.append(line[1:])
        flush()
        for path, added in file_chunks:
            if not (path.startswith("src/") or path.startswith("scripts/")):
                continue
            if path.endswith(".md"):
                continue
            markers = [
                line.strip()
                for line in added
                if deprecation_re.search(line) and not negation_re.search(line)
            ]
            if markers and not any(superseding_re.search(line) for line in added):
                marker = markers[0][:100]
                failures.append(
                    f"(j) deprecation incomplete: {path} adds a deprecation marker "
                    f"({marker}) but no superseding reference in the same file's added lines. "
                    "Deprecated code must not be used — name what superseded it, "
                    "e.g. 'superseded by src/new_module.ts'."
                )
    except Exception as e:
        failures.append(f"(j) deprecation verification error: {e}")
    return failures
