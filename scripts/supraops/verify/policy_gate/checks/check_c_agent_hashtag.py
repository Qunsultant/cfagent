"""Policy Gate check (c) — extracted verbatim from policy_gate.py (#8758 slice 3).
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
    # (c) Agent hashtag
    if not re.search(r"#[A-Za-z][A-Za-z0-9]*-[A-Za-z0-9]+", full_body):
        failures.append(
            "(c) agent hashtag: PR body has no '#<agent>-<id>' "
            "hashtag (see AGENTS.md hashtag rule)"
        )
    return failures
