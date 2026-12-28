"""Policy Gate check (k) — extracted verbatim from policy_gate.py (#8758 slice 3).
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
    # (k) Out-of-scope line (gitops §5/§9, issue #4099). Presence only:
    # the gate checks that the §9 "Out of scope:" line exists in the PR
    # body, never whether the [Out-of-Scope] sub-issues it names are the
    # right ones. "None" is a valid value. Checked against the PR body
    # alone (not commit messages), like (h).
    if not re.search(r"(?i)out of scope\s*:", body):
        failures.append(
            "(k) out of scope: PR body has no "
            "'Out of scope:' line "
            "(see gitops §9, issue #4099)"
        )
    return failures
