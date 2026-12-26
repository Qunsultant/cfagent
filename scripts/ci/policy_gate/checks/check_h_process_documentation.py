"""Policy Gate check (h) — extracted verbatim from policy_gate.py (#8758 slice 3).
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
    # (h) Process documentation line (gitops §23). Presence only:
    # the gate checks that the §9 checklist line exists in the PR
    # body, never whether the decision it points at was correctly
    # recorded. Checked against the PR body alone (not commit
    # messages), because §23 names the PR body as the pointer.
    if not re.search(r"(?i)process documentation impact\s*:", body):
        failures.append(
            "(h) process documentation: PR body has no "
            "'Process documentation impact:' checklist line "
            "(see gitops §9/§23)"
        )
    return failures
