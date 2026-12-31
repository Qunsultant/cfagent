# superseded-by: scripts/supraops/verify/policy_gate/checks/check_ab_owner_reviews.py
# DEPRECATED: consolidated into the ONE Policy Gate check (ab),
# scripts/supraops/verify/policy_gate/checks/check_ab_owner_reviews.py
# (owner reviews + consultation + no data migration, #9007/#9037).
# Zero callers; preserved path-mirrored per deprecation lifecycle.
"""Policy Gate check (ab) — owner consultation + no data migration.

Owner ruling 2026-12-28 (#9035): never change a capability without
consulting the owner; no legacy tables/transforms, no data
migration, canonical seed only. Capability-touching diffs declare
the owning capability (derived from the touched capability home)
and an owner-consultation reference in the PR body. Added lines
introducing `*_legacy` creation/rename, legacy transforms, or
INSERT..SELECT data migration fail by name. Deletions of those
intruders pass — this check judges added lines only.
"""
import re
import subprocess
from typing import List

from ..context import PolicyContext

_CAPABILITY_PATH = re.compile(r"^src/supra/([a-z0-9]+)/")
_INTRUDER_PATTERNS = [
    (re.compile(r"(?i)CREATE TABLE[^;\n]*_legacy\b"), "legacy table creation"),
    (re.compile(r"(?i)RENAME TO[^;\n]*_legacy\b"), "legacy table rename"),
    (re.compile(r"legacySeedTransforms|LEGACY_TRANSFORMS|runLegacySeedTransforms"),
     "legacy transform"),
    (re.compile(r"(?i)INSERT( OR [A-Z]+)? INTO [^;\n]*\bSELECT\b[^;\n]*_legacy\b"),
     "INSERT..SELECT data migration from legacy table"),
]
# The gate's own definition and its generated tests name the
# intruder patterns to reject them; they are not introductions.
_EXEMPT = (
    "scripts/supraops/verify/policy_gate/checks/check_ab_owner_consultation.py",
    "scripts/supraops/verify/policy_gate/registry.py",
)


def check(ctx: PolicyContext) -> List[str]:
    failures: List[str] = []
    if ctx.is_pure_docs:
        return failures
    capabilities = sorted(
        {m.group(1) for f in ctx.touched_files if (m := _CAPABILITY_PATH.match(f))}
    )
    if capabilities and not ctx.diff_only:
        owning = re.search(r"(?im)^Owning capability:\s*(.+)$", ctx.body)
        if not owning:
            failures.append(
                "(ab) owner consultation: capability-touching diff "
                f"({', '.join(capabilities)}) has no 'Owning capability:' line"
            )
        elif not any(c in owning.group(1).lower() for c in capabilities):
            failures.append(
                "(ab) owner consultation: 'Owning capability:' does not name "
                f"a touched capability ({', '.join(capabilities)})"
            )
        consultation = re.search(r"(?im)^Owner consultation:\s*(.+)$", ctx.body)
        if not consultation or not re.search(r"#\d+|\d{4}-\d{2}-\d{2}", consultation.group(1)):
            failures.append(
                "(ab) owner consultation: no 'Owner consultation:' reference "
                "(issue number or date) — capability changes require prior "
                "owner consultation"
            )
    # Intruder introductions in added lines (diff checks run even
    # diff-only; trusted base means a PR cannot weaken its own gate).
    try:
        diff = subprocess.run(
            ["git", "diff", f"{ctx.base}...{ctx.head}", "--", "src", "scripts"],
            capture_output=True, text=True, encoding="utf-8", errors="replace",
            check=True,
        ).stdout
    except Exception:
        return failures
    current = ""
    for line in diff.splitlines():
        if line.startswith("+++ b/"):
            current = line[6:]
        elif line.startswith("+") and not line.startswith("+++"):
            if current in _EXEMPT or current.startswith("archive/"):
                continue
            for pattern, name in _INTRUDER_PATTERNS:
                if pattern.search(line[1:]):
                    failures.append(
                        f"(ab) no data migration: {name} introduced in {current} "
                        "— canonical seed only, history restarts"
                    )
                    break
    return failures
