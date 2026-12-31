"""Policy Gate check (af) — census claims recomputed from the baseline diff.

Pre-merge gate (owner 2026-12-30, CEO-aimp sole owner). SupraOps QA
ratchets current counts against the baseline IN THE PR TREE, so a PR
could raise the baseline to pass, and a shrink only prints. Here:
no baseline metric may rise vs merge-base, and every number in the
body 'Census:' line (metric A->B) must equal the recomputed
baseline delta. A claimed shrink with an unchanged baseline fails.
"""
from __future__ import annotations

import re
from typing import List

from ..context import PolicyContext
from .premerge_helpers import body_field, json_at, require

def check(ctx: PolicyContext) -> List[str]:
    block, failures = require(
        ctx, "af", "censusBaselinePath", "censusField", "censusClaimPattern")
    if failures:
        return failures
    baseline_path = block["censusBaselinePath"]
    base = json_at(ctx.merge_base, baseline_path)
    head = json_at(ctx.head, baseline_path)
    if not base or not head:
        return failures
    metrics = [k for k in base if isinstance(base.get(k), (int, float))]
    for metric in sorted(metrics):
        if isinstance(head.get(metric), (int, float)) and head[metric] > base[metric]:
            failures.append(
                f"(af) census: baseline {metric} raised "
                f"{base[metric]}->{head[metric]} in this PR — "
                "census baseline is shrink-only; fix the code, "
                "never raise the baseline to pass"
            )
    if ctx.diff_only:
        return failures
    census_line = body_field(ctx.body, block["censusField"])
    for metric, claimed_from, claimed_to in re.findall(block["censusClaimPattern"], census_line):
        if metric not in metrics:
            failures.append(
                f"(af) census: body claims unknown metric '{metric}'; "
                f"known metrics: {', '.join(sorted(metrics))}"
            )
            continue
        actual_from, actual_to = base[metric], head.get(metric)
        if int(claimed_from) != actual_from or int(claimed_to) != actual_to:
            failures.append(
                f"(af) census: body claims {metric} "
                f"{claimed_from}->{claimed_to} but recomputed "
                f"baseline delta is {actual_from}->{actual_to} — "
                "body numbers are recomputed from the diff; "
                "regenerate the baseline in this PR "
                "(node scripts/ci/archive-census.mjs --write-baseline) "
                "or correct the claim"
            )
    if baseline_path in ctx.touched_files and not census_line:
        failures.append(
            "(af) census: baseline regenerated in this PR but body "
            "has no 'Census:' line naming the recomputed delta"
        )
    return failures
