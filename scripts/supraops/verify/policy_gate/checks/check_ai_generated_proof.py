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
        "deprecatedMarker", "generatedTestSegment",
        "customTestSegment", "generatedDoNotEditMarker",
        "customHeaderFields", "hybridSeamMarker",
        "hybridTestSegment")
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
        if status in ("R", "C") and generated_name in new:
            if not generator.search(generation_line):
                failures.append(
                    f"(ai) generation: generated file renamed to "
                    f"{new} but the 'Generation:' line names no "
                    "generator — regenerate from the definition, "
                    "never hand-rename generated output"
                )
        # Three test classes, per-capability homes, same model
        # as every aspect: generated / custom / hybrid pair.
        if new.startswith("tests/") and block["generatedTestSegment"] in new:
            if marker not in first_lines or \
                    block["generatedDoNotEditMarker"] not in header:
                failures.append(
                    f"(ai) generation: generated test {new} lacks "
                    "@generated header naming generator and "
                    "definition source with DO NOT EDIT")
            if "@custom" in head_content:
                failures.append(
                    f"(ai) generation: custom content inside "
                    f"generated test {new} — hybrid is a pair "
                    "through a named seam, never mixed")
        if new.startswith("tests/") and block["customTestSegment"] in new:
            missing = [f for f in block["customHeaderFields"]
                       if f not in header.lower()]
            if missing:
                failures.append(
                    f"(ai) generation: custom test {new} header "
                    f"missing {', '.join(missing)} — custom tests "
                    "declare rationale, owner, and migration")
        if new.startswith("tests/") and block["hybridTestSegment"] in new:
            is_base = marker in first_lines and \
                block["generatedDoNotEditMarker"] in header
            is_extension = all(
                f in header.lower()
                for f in block["customHeaderFields"])
            if is_base and "@custom" in head_content:
                failures.append(
                    f"(ai) generation: custom content inside "
                    f"hybrid generated base {new} — never mixed")
            elif not is_base and not is_extension:
                failures.append(
                    f"(ai) generation: hybrid test {new} is "
                    "neither generated base (@generated, DO NOT "
                    "EDIT) nor custom extension (rationale, "
                    "owner, migration) — hybrid pair rule")
            elif is_extension and not is_base and \
                    block["hybridSeamMarker"] not in header.lower():
                failures.append(
                    f"(ai) generation: hybrid custom extension "
                    f"{new} names no seam — hybrid without seam "
                    "fails")
    return failures

