"""Policy Gate check (x) — extracted verbatim from policy_gate.py (#8758 slice 3).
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
    # (x) Product name (owner 2026-12-26): the product is
    # SupraHub; cfagent is the repository name only and must
    # never appear as the Product value in title or body.
    if re.search(r"(?i)\[Product:\s*cf\s*agent\s*\]", title) or re.search(
        r"(?im)^Product:\s*cf\s*agent\s*$", body
    ):
        failures.append(
            "(x) product name: Product is SupraHub; cfagent is "
            "the repository name only — never Product: cfagent"
        )
    return failures
