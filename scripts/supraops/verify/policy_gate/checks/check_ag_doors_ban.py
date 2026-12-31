"""Policy Gate check (ag) — doors ban, outright for new work.

Doors abolished (#8523, reaffirmed 2026-12-28): the census ratchet
only stops the handDoor count rising and exempts generated files.
Here any added/renamed-to live path under a doors/ segment, any
added doors import alias, and any new handDoor category definition
fails outright. Archiving doors (archive/, .deprecated.) is the
goal and stays allowed.
"""
from __future__ import annotations

import re
from typing import List

from ..context import PolicyContext
from .premerge_helpers import added_lines, is_archive, is_exempt, name_status, require


def check(ctx: PolicyContext) -> List[str]:
    block, failures = require(
        ctx, "ag", "doorsSegment", "doorsAliasPattern",
        "handDoorCategoryPaths", "handDoorToken", "archivePrefix",
        "deprecatedMarker", "exemptPathPrefixes", "exemptPathContains")
    if failures:
        return failures
    segment = block["doorsSegment"]
    for status, _old, new in name_status(ctx):
        if status in ("A", "R", "C") and segment in f"/{new}" \
                and not is_archive(new, block):
            failures.append(
                f"(ag) doors: {new} adds a live doors/ path — doors "
                "are abolished (#8523); ingress lives in the "
                "capability adapters/, operations are generated"
            )
    alias = block["doorsAliasPattern"]
    category_paths = block["handDoorCategoryPaths"]
    for path, lines in sorted(added_lines(ctx).items()):
        if is_archive(path, block):
            continue
        # Fixtures and the gate's own policy text name the banned
        # alias to reject it; only live code imports count.
        if is_exempt(path, block):
            continue
        for line in lines:
            if re.search(alias, line):
                failures.append(
                    f"(ag) doors: {path} adds a doors import alias — "
                    "consume the generated operation, not a door"
                )
                break
        if any(path.startswith(p) for p in category_paths) and any(
            block["handDoorToken"] in line for line in lines
        ):
            failures.append(
                f"(ag) doors: {path} defines a handDoor census "
                "category — the category is abolished, never "
                "resurrect it to measure it"
            )
    return failures
