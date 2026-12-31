"""Policy Gate check (aj) — wired consumer + acceptance proof.

Pre-merge gate (owner 2026-12-30, CEO-aimp sole owner).
Foundation-only PRs and 'Fixes #N' without proof merged because
nothing recomputed the claim. Here: capability code touched
requires a 'Consumer:' line naming a path that exists at head
outside the owning capability (or a journey/test path), and a
Fixes/Closes/Resolves keyword requires a 'Proof:' line naming a
test/journey path in this diff or a Docker/live evidence token
(externalized in config).
"""
from __future__ import annotations

import re
from typing import List

from ..context import PolicyContext
from .premerge_helpers import body_field, exists_at, require



def check(ctx: PolicyContext) -> List[str]:
    if ctx.diff_only:
        return []
    block, failures = require(
        ctx, "aj", "consumerPathPattern", "consumerField", "proofField",
        "fixesPattern", "capabilityPrefix", "capabilityDocSuffix",
        "proofEvidenceTokens")
    if failures:
        return failures
    path_pattern = re.compile(block["consumerPathPattern"])
    cap_prefix = block["capabilityPrefix"]
    capability_code = [
        p for p in ctx.touched_files
        if p.startswith(cap_prefix)
        and not p.endswith(block["capabilityDocSuffix"])
    ]
    if capability_code and not ctx.is_pure_docs:
        consumer = body_field(ctx.body, block["consumerField"])
        named = path_pattern.findall(consumer)
        owning = capability_code[0][len(cap_prefix):].split("/")[0]
        wired = [
            p for p in named
            if exists_at(ctx.head, p)
            and not p.startswith(f"{cap_prefix}{owning}/")
        ]
        if not wired:
            failures.append(
                "(aj) consumer: capability code "
                f"{capability_code[0]} touched but no 'Consumer:' "
                "line names a wired consumer path existing at "
                "head outside the owning capability — no "
                "foundation-only merge; name the consumer that "
                "uses this in the same PR"
            )
    if re.search(block["fixesPattern"], ctx.title + "\n" + ctx.body):
        proof = body_field(ctx.body, block["proofField"])
        tokens = block["proofEvidenceTokens"]
        named = path_pattern.findall(proof)
        proven = any(p in ctx.touched_files for p in named) or any(
            token.lower() in proof.lower() for token in tokens
        )
        if not proven:
            failures.append(
                "(aj) proof: Fixes/Closes keyword without "
                "acceptance proof — 'Proof:' must name a "
                "test/journey path in this diff or Docker/live "
                "evidence; merged is not live, claimed is not proven"
            )
    return failures
