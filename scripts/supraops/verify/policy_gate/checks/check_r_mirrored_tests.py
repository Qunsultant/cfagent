"""Policy Gate check (r) — extracted verbatim from policy_gate.py (#8758 slice 3).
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
from .check_r_helpers import _MIRRORED_GRAMMAR_RE, _TEST_FILE_RE, _generated_capability, _is_classified_playwright_test, _is_flat_manual_test, _is_generated_test, _is_test_file, _manual_census, _mirrored_capability

def _test_structure_failures(
    merge_base: str, head: str, touched: List[str], body: str = "",
    policy: Optional[Dict[str, Any]] = None
) -> List[str]:
    """Check (r): generated mirrored tests + manual retirement (#8621)."""
    failures: List[str] = []
    status_text = subprocess.run(
        ["git", "diff", "--name-status", "-M", f"{merge_base}...{head}"],
        capture_output=True, text=True, encoding="utf-8",
        errors="replace", check=True,
    ).stdout
    added: List[str] = []
    deleted: List[str] = []
    renamed: List[tuple] = []
    modified: List[str] = []
    for line in status_text.splitlines():
        fields = line.split("\t")
        if len(fields) < 2:
            continue
        code = fields[0]
        if code.startswith("R") and len(fields) >= 3:
            renamed.append((fields[1], fields[2]))
        elif code in ("A", "C", "T"):
            added.append(fields[-1])
        elif code == "D":
            deleted.append(fields[1])
        elif code == "M":
            modified.append(fields[1])

    # (0) Naming standard: no issue/PR number in a test filename,
    # generated segment only with @generated header naming source.
    block = (policy or {}).get("premerge") or {}
    issue_pattern = block.get("testIssueNumberPattern")
    if not issue_pattern:
        failures.append(
            "(r) naming: premerge.testIssueNumberPattern missing "
            "in config/ci/policy-gate.json — fail closed")
    else:
        for path in added + [new for _old, new in renamed]:
            if not _is_test_file(path):
                continue
            filename = path.rsplit("/", 1)[-1]
            if re.search(issue_pattern, filename):
                failures.append(
                    f"(r) naming: test filename {path} contains an "
                    "issue/PR number — subject is the kebab-case "
                    "operation/code subject; issue/PR reference "
                    "only as a code comment if needed")
            if "/generated/" in path or "generated" in filename:
                content = subprocess.run(
                    ["git", "show", f"{head}:{path}"],
                    capture_output=True, text=True, encoding="utf-8",
                    errors="replace").stdout[:4000]
                if "@generated" not in content:
                    failures.append(
                        f"(r) naming: generated test {path} has no "
                        "@generated header naming its definition "
                        "source — generated segment only on truly "
                        "generated tests")
    for path in added + [new for _old, new in renamed]:
        if any(path.startswith(p)
               for p in block.get("topLevelClassHomes", [])):
            failures.append(
                f"(r) naming: {path} uses a top-level class home "
                "— generated/custom/hybrid homes are per "
                "capability: src/supra/<capability>/generated|"
                "custom|hybrid mirrored by tests/supra/"
                "<capability>/generated|custom|hybrid/<level>/")
    # (1) No new flat manual tests / flat generated artifacts.
    for path in added:
        if _is_flat_manual_test(path) or path.startswith("tests/generated/"):
            failures.append(
                f"(r) generated mirrored tests: new flat manual test "
                f"{path} — tests mirror capabilities: place it under "
                "classified mirrored tests/supra/<capability>/<level>/ "
                "per QA grammar (#8187/#8621, "
                "owner direction 2026-12-25)"
            )
    for path in added:
        if (
            _is_test_file(path)
            and _mirrored_capability(path) and not _is_classified_playwright_test(path)
            and not _MIRRORED_GRAMMAR_RE.match(path)
        ):
            failures.append(
                f"(r) generated mirrored tests: unclassified mirrored "
                f"test {path} — QA standard grammar is "
                "tests/supra/<capability>/<level>/<subject>.<type>."
                "<size>.<integrity>.test.ts (#8187/#8621)"
            )
    for _old, new in renamed:
        if (
            _is_test_file(new)
            and _mirrored_capability(new) and not _is_classified_playwright_test(new)
            and not _MIRRORED_GRAMMAR_RE.match(new)
        ):
            failures.append(
                f"(r) generated mirrored tests: unclassified mirrored "
                f"test {new} — QA standard grammar is "
                "tests/supra/<capability>/<level>/<subject>.<type>."
                "<size>.<integrity>.test.ts (#8187/#8621)"
            )
        if _is_flat_manual_test(new):
            failures.append(
                f"(r) generated mirrored tests: test renamed to flat "
                f"manual path {new} — rename into the mirrored suite "
                "tests/supra/<capability>/<level>/ per QA grammar "
                "so the manual suite shrinks (#8621)"
            )

    # Capability code touched in this diff.
    touched_caps = set()
    for path in touched:
        parts = path.split("/")
        if (
            len(parts) >= 4
            and parts[0] == "src"
            and parts[1] == "supra"
            and not path.endswith(".md")
        ):
            touched_caps.add(parts[2])
    # (4) Derived census (#8643): net manual growth fails, always.
    base_census = _manual_census(merge_base)
    head_census = _manual_census(head)
    if head_census["total"] > base_census["total"]:
        failures.append(
            "(r) generated mirrored tests: net manual growth "
            f"{base_census['total']}->{head_census['total']} manual "
            "test file(s) — manual census never increases; retire "
            "the equivalent manual test in the same PR on generated "
            "equivalence (#8643, owner direction 2026-12-25)"
        )
    for family in sorted(set(base_census) | set(head_census)):
        if family == "total":
            continue
        if head_census.get(family, 0) > base_census.get(family, 0):
            failures.append(
                "(r) generated mirrored tests: manual census growth "
                f"in family {family} "
                f"{base_census.get(family, 0)}->{head_census.get(family, 0)} "
                "— per-family manual counts never increase (#8643)"
            )
    generated_added = [
        path for path in added if _is_generated_test(path)
    ] + [
        new for _old, new in renamed if _is_generated_test(new)
    ]
    code_touched = any(
        (path.startswith("src/") or path.startswith("scripts/"))
        and not path.endswith(".md")
        for path in touched
    )
    if (
        (code_touched or generated_added)
        and base_census["total"] > 0
        and head_census["total"] >= base_census["total"]
    ):
        failures.append(
            "(r) generated mirrored tests: manual census does not "
            f"decrease {base_census['total']}->{head_census['total']} "
            "— a code/generated PR retires at least one equivalent "
            "manual test in the same PR until none remain; rename "
            "to a mirrored manual suite is not retirement (#8643)"
        )
    # (5) Family pairing + (q) cross-check (#8643). Skipped when the
    # body is unavailable (diff-only aggregate); per-PR evaluation
    # carries the body and enforces it.
    if body and generated_added:
        gen_line = re.search(
            r"(?im)^[^\S\n]*(?:[-*]\s*)?(?:\[[ x]\]\s*)?"
            r"generation\s*:\s*(generated|behavior|not-applicable)\b(.*)$",
            body,
        )
        if gen_line and gen_line.group(1).lower() != "generated":
            failures.append(
                "(r) generated mirrored tests: generated test delta "
                "with Generation: "
                f"{gen_line.group(1).lower()} declaration — check (q) "
                "declaration must match the delta (#8643)"
            )
        named_retired = set(
            re.findall(r"tests/[\w./-]+\.(?:test|spec)\.(?:tsx|ts|jsx|js)\b", gen_line.group(2) if gen_line else "")
        )
        actual_retired = {
            path for path in deleted
            if _is_test_file(path) and not _is_generated_test(path)
        } | {
            old for old, new in renamed
            if _is_test_file(old) and not _is_generated_test(old)
            and (_is_generated_test(new) or new.startswith("archive/"))
        }
        if len(named_retired & actual_retired) < len(generated_added):
            failures.append(
                "(r) generated mirrored tests: new generated family "
                f"({', '.join(sorted(generated_added))}) without named "
                "equivalent manual retirement in the Generation: line "
                "— name each retired manual test path; it must be "
                "deleted/archived in this same PR on generated "
                "equivalence (#8643)"
            )
    if not touched_caps:
        return failures

    # (2) Generated mirrored delta per touched capability.
    generated_delta = set()
    for path in added + modified:
        cap = _generated_capability(path, head)
        if cap:
            generated_delta.add(cap)
    for _old, new in renamed:
        cap = _generated_capability(new, head)
        if cap:
            generated_delta.add(cap)
    for cap in sorted(touched_caps - generated_delta):
        failures.append(
            f"(r) generated mirrored tests: src/supra/{cap}/ touched "
            f"without a generated test delta under "
            f"tests/supra/{cap}/<level>/ (generated, QA grammar) — generate from the one "
            "definition through the CTO generation pipeline "
            "(#8163/#8116), no private generator, no manual-only "
            "coverage (#8621)"
        )

    # (3) Manual retirement ratchet until no flat manual tests remain.
    retired = sum(1 for path in deleted if _is_flat_manual_test(path))
    retired += sum(
        1
        for old, new in renamed
        if _is_flat_manual_test(old) and _mirrored_capability(new) and not _is_classified_playwright_test(new)
    )
    if retired == 0:
        head_tests = subprocess.run(
            ["git", "ls-tree", "-r", "--name-only", head, "tests"],
            capture_output=True, text=True, encoding="utf-8",
            errors="replace", check=True,
        ).stdout.splitlines()
        flat_remaining = sum(1 for path in head_tests if _is_flat_manual_test(path))
        if flat_remaining > 0:
            failures.append(
                "(r) generated mirrored tests: capability-code PR "
                "retires no flat manual test — rename/move at least "
                "one flat manual test into the mirrored generated suite "
                "preserving its titles (check (i)), or "
                "delete it on named generated-equivalence, until "
                f"none remain ({flat_remaining} flat manual test "
                "file(s) at head) (#8621, owner direction 2026-12-25)"
            )
    return failures


_MANUAL_SURFACE_DIRS = {"catalogue", "catalog", "registry", "doors"}
_MANUAL_SURFACE_NAME = re.compile(
    r"(catalogue|catalog|registry|doors?)(\.[a-z]+)?\.(ts|tsx|js|mjs|json)$",
    re.IGNORECASE,
)


def check(ctx: PolicyContext) -> List[str]:
    base, head, title, body, labels = ctx.base, ctx.head, ctx.title, ctx.body, ctx.labels
    text = full_body = body
    touched_files, is_pure_docs, merge_base = ctx.touched_files, ctx.is_pure_docs, ctx.merge_base
    diff_only, skip_stale_base = ctx.diff_only, ctx.skip_stale_base
    failures: List[str] = []
    if not is_pure_docs:
        try:
            failures.extend(_test_structure_failures(merge_base, head, touched_files, body, ctx.policy))
        except Exception as e:
            failures.append(f"(r) generated mirrored tests verification error: {e}")
    return failures
