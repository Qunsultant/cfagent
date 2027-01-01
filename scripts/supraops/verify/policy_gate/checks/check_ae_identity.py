"""Policy Gate check (ae) — identity/scope, recomputed, no file-type skip.

Pre-merge gate (owner 2026-12-30, CEO-aimp sole owner): title carries
[SupraHub: <capability>][Product: SupraHub][Feature: ...], the named
capability exists in the SupraReg capability list
(config/ci/pr-scope.json, reused — no second catalogue), the body
owning-capability line agrees with the title, a lane:* label is
present, and the builder hashtag lane equals the lane label.
Runs on pure-docs PRs too: identity is never skipped by file type.
"""
from __future__ import annotations

import re
from typing import List

from ..context import PolicyContext
from . import check_ad_pr_scope as _ad
from .premerge_helpers import body_field, require

def check(ctx: PolicyContext) -> List[str]:
    if ctx.diff_only:
        return []
    block, failures = require(
        ctx, "ae", "identityExemptAuthors", "titlePattern",
        "laneLabelPrefix", "laneHashtagPattern", "owningCapabilityField")
    if failures:
        return failures
    exempt_authors = block["identityExemptAuthors"]
    if ctx.pr_author in exempt_authors:
        return []
    match = re.match(block["titlePattern"], ctx.title or "")
    if not match:
        failures.append(
            "(ae) identity: title must start "
            "'[SupraHub: <capability>][Product: SupraHub]"
            "[Feature: <feature>]' — product is SupraHub, one "
            "owning capability named in the title"
        )
        title_cap = ""
    else:
        title_cap = match.group(1).lower()
        try:
            capabilities = _ad.load_config().get("capabilities") or []
        except Exception:
            capabilities = []
        if capabilities and title_cap not in capabilities:
            failures.append(
                f"(ae) identity: title capability '{match.group(1)}' "
                "is not in the SupraReg capability list "
                "(config/ci/pr-scope.json capabilities)"
            )
    owning = body_field(ctx.body, block["owningCapabilityField"]).strip("`").lower()
    owning = owning.replace("-", "").replace("_", "")
    if owning and title_cap and owning != title_cap:
        failures.append(
            f"(ae) identity: body owning capability '{owning}' "
            f"disagrees with title capability '{title_cap}' — "
            "one owning capability, declared once, everywhere"
        )
    prefix = block["laneLabelPrefix"]
    lane_labels = [l[len(prefix):] for l in ctx.labels if l.startswith(prefix)]
    if not lane_labels:
        failures.append(
            "(ae) identity: PR carries no 'lane:*' label; a body "
            "hashtag alone does not identify the builder lane"
        )
    hashtag = re.search(block["laneHashtagPattern"], ctx.body or "")
    if hashtag and lane_labels:
        tag_lane = hashtag.group(1).lower()
        label_lanes = [l.lower().split("-")[0] for l in lane_labels]
        if tag_lane not in label_lanes:
            failures.append(
                f"(ae) identity: builder hashtag lane '{tag_lane}' "
                f"does not match lane label(s) {lane_labels} — "
                "lane label must name the builder"
            )
    return failures
