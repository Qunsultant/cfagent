"""Policy Gate check (w) — extracted verbatim from policy_gate.py (#8758 slice 3).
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

def _residency_allowlist(merge_base: str, head: str) -> set:
    """Externalized residency allowlist, trusted base first (#8716)."""
    for ref in (merge_base, head):
        proc = subprocess.run(
            ["git", "show", f"{ref}:config/residency.json"],
            capture_output=True, text=True, encoding="utf-8",
            errors="replace",
        )
        if proc.returncode == 0:
            try:
                data = json.loads(proc.stdout)
                return {
                    entry.get("family")
                    for entry in data.get("allowedOutsideFamilies") or []
                    if entry.get("family") and entry.get("reason")
                }
            except Exception:
                return set()
    return set()


def _residency_census(ref: str, allowed: set) -> Dict[str, int]:
    """Derived outside-capability-home census at a ref (#8716)."""
    listing = subprocess.run(
        ["git", "ls-tree", "-r", "--name-only", ref, "src"],
        capture_output=True, text=True, encoding="utf-8",
        errors="replace",
    ).stdout
    census: Dict[str, int] = {}
    for path in listing.splitlines():
        seg = path.split("/")
        if len(seg) < 2 or seg[1] == "supra":
            continue
        if ".test." in path or ".spec." in path or path.endswith(".md"):
            continue
        if ".deprecated." in path:
            continue
        # Static assets / entry shell (src/client/index.html,
        # src/client/public/**) are framework/entry surface, not
        # capability code (#8960 root move): never counted.
        if path.endswith(".html"):
            continue
        family = seg[1] if len(seg) > 2 else "(root)"
        if family in allowed:
            continue
        census[family] = census.get(family, 0) + 1
    return census


def _residency_failures(
    merge_base: str, head: str, touched: List[str]
) -> List[str]:
    """Check (w): residency census only shrinks (#8716/#8117)."""
    failures: List[str] = []
    allowed = _residency_allowlist(merge_base, head)
    base_census = _residency_census(merge_base, allowed)
    head_census = _residency_census(head, allowed)
    for family in sorted(head_census):
        if head_census[family] > base_census.get(family, 0):
            failures.append(
                f"(w) residency census: src/{family}/ outside "
                f"capability homes grew "
                f"{base_census.get(family, 0)}->{head_census[family]} "
                "— new code lives in src/supra/<capability>/ behind "
                "its barrel, or the externalized allowlist in "
                "config/residency.json names the framework/entry "
                "reason (#8716/#8117); no hand baseline"
            )
    base_total = sum(base_census.values())
    head_total = sum(head_census.values())
    if head_total > base_total:
        failures.append(
            f"(w) residency census: outside-home total increased "
            f"{base_total}->{head_total} — residency only shrinks "
            "toward zero (#8716/#8117)"
        )
    capability_code = [
        path for path in touched
        if path.startswith("src/supra/") and not path.endswith(".md")
        and ".test." not in path
    ]
    if capability_code and base_total > 0 and head_total >= base_total:
        failures.append(
            f"(w) residency census: capability-code PR "
            f"({capability_code[0]}) does not shrink outside-home "
            f"residency {base_total}->{head_total} — move or "
            "archive on successor proof at least one outside-home "
            "file into its capability home in the same PR until "
            "zero (#8716/#8117)"
        )
    return failures


def check(ctx: PolicyContext) -> List[str]:
    base, head, title, body, labels = ctx.base, ctx.head, ctx.title, ctx.body, ctx.labels
    text = full_body = body
    touched_files, is_pure_docs, merge_base = ctx.touched_files, ctx.is_pure_docs, ctx.merge_base
    diff_only, skip_stale_base = ctx.diff_only, ctx.skip_stale_base
    failures: List[str] = []
    if not is_pure_docs:
        try:
            failures.extend(_residency_failures(merge_base, head, touched_files))
        except Exception as e:
            failures.append(f"(w) residency census verification error: {e}")
    return failures
