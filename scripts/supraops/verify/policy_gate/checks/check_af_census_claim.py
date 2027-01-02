"""Policy Gate check (af) — census delta is gate-computed, never claimed.

Owner 2027-01-01: manual census maintenance goes away. The census
delta is computed by SupraOps QA (scripts/ci/archive-census.mjs)
from source at the base ref and at head, and again in the merge
group against current main, so the same shrink cannot count twice
and a stale baseline cannot pass. No hand-edited census baseline
file may appear in a PR diff, and no body 'Census:' claim is
required or trusted — a false claim changes nothing because the
gate number is authoritative.
"""
from __future__ import annotations

from typing import List

from ..context import PolicyContext
from .premerge_helpers import require


def check(ctx: PolicyContext) -> List[str]:
    block, failures = require(ctx, "af", "censusBaselinePath")
    if failures:
        return failures
    if block["censusBaselinePath"] in ctx.touched_files:
        failures.append(
            "(af) census: hand-edited census baseline "
            f"{block['censusBaselinePath']} in this PR — census delta "
            "is gate-computed against current main at review and in "
            "the merge group; remove the baseline edit, no body "
            "census claim is required"
        )
    return failures
