"""Policy Gate check (ai) — generated files name their generator.

Pre-merge gate (owner 2026-12-30, CEO-aimp sole owner). gen:check
in SupraOps QA proves regenerate-and-clean-tree for generators it
runs; a filename containing 'generated' was treated as proof and
generated tests were hand-renamed. Here: a touched @generated file
must name a generator script path in its header that exists at
head, and a renamed generated file requires the body Generation:
line to name the generator that produced it.
"""
from __future__ import annotations

import re
from typing import List

from ..context import PolicyContext
from .premerge_helpers import (body_field, content_at, exists_at,
                               is_archive, name_status, require)

def check(ctx: PolicyContext) -> List[str]:
    block, failures = require(
        ctx, "ai", "generatedHeaderMarker", "generatedNameMarker",
        "generatedScriptPattern", "generatedHeaderBytes",
        "generatedHeaderLines", "generatedJsonSuffix",
        "generatedJsonMarker", "generationField", "archivePrefix",
        "deprecatedMarker")
    if failures:
        return failures
    marker = block["generatedHeaderMarker"]
    generated_name = block["generatedNameMarker"]
    generator = re.compile(block["generatedScriptPattern"])
    generation_line = body_field(ctx.body, block["generationField"])
    for status, _old, new in name_status(ctx):
        if status == "D" or is_archive(new, block):
            continue
        head_content = content_at(ctx.head, new)
        header = head_content[:block["generatedHeaderBytes"]]
        first_lines = "\n".join(head_content.splitlines()[:block["generatedHeaderLines"]])
        marked = marker in first_lines or (
            new.endswith(block["generatedJsonSuffix"]) and block["generatedJsonMarker"] in header)
        if marked:
            named = generator.findall(header)
            existing = [p for p in named if exists_at(ctx.head, p)]
            if not existing:
                failures.append(
                    f"(ai) generation: {new} carries {marker} but "
                    "its header names no generator script that "
                    "exists at head — generated files name their "
                    "generator and source; a marker is not proof"
                )
        # Rename leg is body-dependent: the merge_group aggregate runs
        # diff-only with empty title/body/labels, so it cannot read the
        # Generation declaration and must not eject queued PRs for it.
        # Per-PR evaluation in the same merge_group run carries the real
        # body and enforces this leg (same split as check (r) leg 5).
        if not ctx.diff_only and status in ("R", "C") and generated_name in new:
            if not generator.search(generation_line):
                failures.append(
                    f"(ai) generation: generated file renamed to "
                    f"{new} but the 'Generation:' line names no "
                    "generator — regenerate from the definition, "
                    "never hand-rename generated output"
                )
    return failures


