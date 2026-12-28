"""Policy Gate check (b) — extracted verbatim from policy_gate.py (#8758 slice 3).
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
    # (b) Lane label
    has_lane_label = any(label.startswith("lane:") for label in labels) or bool(
        re.search(r"lane:[a-zA-Z0-9_-]+", full_body)
    )
    has_agent_hashtag = bool(re.search(r"#[A-Za-z][A-Za-z0-9]*-[A-Za-z0-9]+", full_body))
    if not (has_lane_label or has_agent_hashtag):
        failures.append(
            "(b) lane label: PR carries no 'lane:*' label "
            "and no valid '#<agent>-<id>' hashtag in body (see gitops §21)"
        )
    return failures
