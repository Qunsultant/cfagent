"""Policy Gate check (l) — extracted verbatim from policy_gate.py (#8758 slice 3).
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
    # (l) Reuse class + dependencies lines (gitops §5/§9, issue #5124):
    # Presence only: the gate checks that the §9 "Reuse class:" line
    # exists and names one of reuse / enhancement / new, and that the
    # §9 "Dependencies:" line exists. "None" is a valid Dependencies
    # value. The gate never judges whether the class is right or the
    # dependencies are complete — that is the reviewer's job. Checked
    # against the PR body alone (not commit messages), like (h)/(k).
    if not re.search(r"(?i)reuse class\s*:\s*(reuse|enhancement|new)\b", body):
        failures.append(
            "(l) reuse class: PR body has no "
            "'Reuse class:' line naming reuse, enhancement, or new "
            "(see gitops §5/§9, issue #5124)"
        )
    if not re.search(r"(?i)dependencies\s*:", body):
        failures.append(
            "(l) dependencies: PR body has no "
            "'Dependencies:' line "
            "(see gitops §5/§9, issue #5124)"
        )
    return failures
