"""Policy Gate check (e) — extracted verbatim from policy_gate.py (#8758 slice 3).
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
    # (e) Docs scope guard: docs-only PR cannot touch src/ or tests/
    is_docs_pr = bool(
        re.search(r"^(docs(\([^\)]+\))?:|\[docs\])", title.strip(), re.IGNORECASE)
    )
    try:
        touched_files = subprocess.run(
            ["git", "diff", "--name-only", f"{base}...{head}"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=True,
        ).stdout.splitlines()

        if is_docs_pr:
            disallowed_code_files = [
                f for f in touched_files if f.startswith("src/") or f.startswith("tests/")
            ]
            if disallowed_code_files:
                sample = ", ".join(disallowed_code_files[:5])
                suffix = "..." if len(disallowed_code_files) > 5 else ""
                failures.append(
                    f"(e) docs scope: PR is scoped as documentation ('{title[:30]}...') "
                    f"but touches {len(disallowed_code_files)} code/test file(s): {sample}{suffix}. "
                    "Code changes must not ride in docs PRs."
                )
    except Exception as e:
        failures.append(f"(e) docs scope verification error: {e}")
    ctx.touched_files = touched_files  # (e) refreshes the touched set for later checks, as before
    return failures
