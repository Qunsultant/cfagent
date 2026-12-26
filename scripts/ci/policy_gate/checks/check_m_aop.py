"""Policy Gate check (m) — extracted verbatim from policy_gate.py (#8758 slice 3).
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
    # (m) AOP-by-default growth gate (#2363, suprahub-SW-6). Diff-scoped,
    # fail-closed, new code only; existing backlog is pinned by
    # tests/aop_migration_pins_2363.test.ts and ratchets down.
    # (m1) no new raw throw, (m2) no new console.log, (m3) ADD.md
    # conformance line in PR body (pure-docs exempt), (m4) no new direct
    # env reads outside src/config/ and registered port/adapter homes.
    try:
        if not diff_only and not is_pure_docs:
            if not re.search(r"(?i)ADD\.md conformance\s*:", full_body):
                failures.append(
                    "(m3) ADD.md conformance: PR body has no "
                    "'ADD.md conformance:' line naming the standard(s) "
                    "touched and their enforcement mechanism (#2363)"
                )
        diff_text = subprocess.run(
            # --no-renames (#8142): rename pairing would hide the
            # deleted old path, breaking net counting below.
            ["git", "diff", "--no-renames", base, head],
            capture_output=True, text=True, encoding="utf-8",
            errors="replace", check=True,
        ).stdout
        env_allow_prefixes = ("src/config/", "src/ports/", "src/messaging/", "src/data/", "src/supra/supratap/adapters/", "src/supra/supratap/ports/", "src/supra/suprasec/core/identity/")  # registered SupraTap adapter/port + SupraSec identity homes (#8042)
        current_path = None
        removed_path = None
        # Net counting (#8142): a pure rename/cutover deletes the old
        # path and adds the canonical path with the same body, so its
        # existing raw throws/console.logs appear as additions. Only
        # NET-new occurrences across src/ fail; a rename that also
        # adds a throw still fails on the excess.
        net_throws = 0
        net_console = 0
        throw_paths = []
        console_paths = []
        for line in diff_text.splitlines():
            if line.startswith("+++ "):
                target = line[4:].strip()
                current_path = target[2:] if target.startswith("b/") else target
                continue
            if line.startswith("--- "):
                target = line[4:].strip()
                removed_path = target[2:] if target.startswith("a/") else target
                continue
            if line.startswith("-") and not line.startswith("---"):
                if removed_path and removed_path.startswith("src/"):
                    if "throw new Error(" in line[1:]:
                        net_throws -= 1
                    if "console.log(" in line[1:]:
                        net_console -= 1
                continue
            if current_path is None or not line.startswith("+") or line.startswith("+++"):
                continue
            if not current_path.startswith("src/"):
                continue
            added = line[1:]
            if "throw new Error(" in added:
                net_throws += 1
                throw_paths.append(current_path)
            if "console.log(" in added:
                net_console += 1
                console_paths.append(current_path)
            if re.search(r"\benv\.[A-Z_][A-Z0-9_]*", added) and not current_path.startswith(env_allow_prefixes):
                failures.append(
                    f"(m4) AOP: {current_path} adds a direct env read outside "
                    "src/config/ and registered ports — resolve through "
                    "SupraSet/config ports (#2363)"
                )
        if net_throws > 0:
            failures.append(
                f"(m1) AOP: net +{net_throws} raw 'throw new Error(' in "
                f"{sorted(set(throw_paths))} — use the cataloged "
                "outcome/BusinessError path (#2363)"
            )
        if net_console > 0:
            failures.append(
                f"(m2) AOP: net +{net_console} 'console.log(' in "
                f"{sorted(set(console_paths))} — use the structured "
                "logger/aspect path (#2363)"
            )
    except Exception as e:
        failures.append(f"(m) AOP verification error: {e}")
    return failures
