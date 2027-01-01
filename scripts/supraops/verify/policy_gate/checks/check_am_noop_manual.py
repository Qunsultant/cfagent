"""Policy Gate check (am) — no noop, no manual step, diff-scoped.

Owner direction 2027-01-01: PASS-ready means no noop anywhere and
no manual CI/CD step introduced, checked mechanically, never only
reported in chat. Silent-success patterns (noop identifier, empty
handler, swallowed catch, notice-only success, workflow step
succeeding without acting, manual claim) in added code/workflow
lines fail by class; patterns and the allowlist (legitimate
default callback, test stub, and the gate's own detection text)
are externalized in config/ci/policy-gate.json premerge block.
Hand-edited generated/baseline files without their generator or
definition in the same diff fail as a manual step. The PR body
must declare the Manual steps field: none, none in scope, or
removed; a remaining manual step fails. Runs on pull request and
merge group through the existing Policy Gate workflow; the daily
count on main rides the existing SupraOps QA census step.
"""
from __future__ import annotations

import re
from typing import List

from ..context import PolicyContext
from .premerge_helpers import added_lines, body_field, name_status, require


def check(ctx: PolicyContext) -> List[str]:
    block, failures = require(
        ctx, "am", "noopManualPatterns", "noopManualAllowlistPrefixes",
        "noopManualAllowlistContains", "noopManualCodeExtensions",
        "manualStepsField", "manualStepsNonePattern",
        "generatedPathPatterns", "generatorPathPatterns",
        "manualTestConversionField", "manualTestConversionPattern",
        "manualTestPathPattern", "generatedTestMarker",
        "capabilityPrefix")
    if failures:
        return failures
    allow_prefixes = block["noopManualAllowlistPrefixes"]
    allow_contains = block["noopManualAllowlistContains"]
    extensions = tuple(block["noopManualCodeExtensions"])
    patterns = [
        (entry["class"], re.compile(entry["pattern"]))
        for entry in block["noopManualPatterns"]
    ]
    for path, lines in sorted(added_lines(ctx).items()):
        if any(path.startswith(p) for p in allow_prefixes):
            continue
        if any(p in path for p in allow_contains):
            continue
        if not path.endswith(extensions):
            continue
        for line in lines:
            for klass, pattern in patterns:
                if pattern.search(line):
                    failures.append(
                        f"(am) noop/manual: {path} adds {klass} "
                        f"pattern {line.strip()[:80]!r} — no noop and "
                        "no manual step anywhere; implement the "
                        "behavior, fail loudly, or externalize a "
                        "legitimate allowlist entry in "
                        "config/ci/policy-gate.json")
                    break
    changed = [new for _status, _old, new in name_status(ctx)]
    generated = [re.compile(p) for p in block["generatedPathPatterns"]]
    generators = [re.compile(p) for p in block["generatorPathPatterns"]]
    has_generator = any(
        any(p.search(path) for p in generators) for path in changed)
    if not has_generator:
        for path in changed:
            if any(p.search(path) for p in generated):
                failures.append(
                    f"(am) manual step: {path} is generated/baseline "
                    "but no generator or definition is in the diff — "
                    "hand-edited generated output is a manual step; "
                    "regenerate from the one definition")
    if ctx.body:
        declared = body_field(ctx.body, block["manualStepsField"])
        if not declared:
            failures.append(
                "(am) manual step: PR body has no 'Manual steps:' "
                "declaration — declare none, none in scope, or "
                "removed with the step named")
        elif not re.search(block["manualStepsNonePattern"], declared):
            failures.append(
                f"(am) manual step: declared manual step remains "
                f"{declared[:80]!r} — automate it in this PR or "
                "remove it; no manual CI/CD step is introduced")
    # Manual tests in touched capability convert to automated
    # generated/mirrored tests mapped to exactly one owning
    # capability folder, manual archived same PR, census falls,
    # or a named dedicated conversion slice (owner 2027-01-01).
    touched_caps = sorted({
        path[len(block["capabilityPrefix"]):].split("/")[0]
        for path in changed
        if path.startswith(block["capabilityPrefix"])
        and "/" in path[len(block["capabilityPrefix"]):]
    })
    manual_test = re.compile(block["manualTestPathPattern"])
    for status, _old, new in name_status(ctx):
        if status == "A" and manual_test.search(new) and \
                block["generatedTestMarker"] not in new:
            failures.append(
                f"(am) manual test: {new} adds a manual test — "
                "convert to automated generated/mirrored test in "
                "exactly one owning capability folder, archive "
                "the manual test same PR, census falls")
    if touched_caps and ctx.body:
        declared = body_field(
            ctx.body, block["manualTestConversionField"])
        if not declared:
            failures.append(
                "(am) manual test conversion: touched capability "
                f"{', '.join(touched_caps)} has no 'Manual test "
                "conversion:' declaration — converted/archived "
                "with census fall, none manual tests, or named "
                "dedicated conversion slice")
        elif not re.search(
                block["manualTestConversionPattern"], declared):
            failures.append(
                "(am) manual test conversion: declaration "
                f"{declared[:80]!r} is not converted, archived, "
                "none manual tests, or a named dedicated "
                "conversion slice")
    return failures
