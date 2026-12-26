"""Policy Gate check (q) — extracted verbatim from policy_gate.py (#8758 slice 3).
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
    # (q) Fleet routines (owner direction 2026-12-25, issue #8610).
    # Generation-first: the "Generation:" line names how tests /
    # catalogue surfaces were produced — generated (derived from
    # the one definition, evidence named), behavior (generation
    # does not cover this surface, reason named), or
    # not-applicable — and declares no new manual pin/census;
    # check (n) mechanically blocks the pin itself. Decision
    # documentation: the line names a document in this same diff
    # (decision documented the same day, docs in the same PR), or
    # "none — <reason>" when no decision was made; a named doc
    # outside the diff is the unpromoted-decision failure made
    # mechanical. Presence + same-diff proof only, like (h)/(k)/(l).
    gen = re.search(
        r"(?im)^[^\S\n]*(?:[-*]\s*)?(?:\[[ x]\]\s*)?"
        r"generation\s*:\s*(generated|behavior|not-applicable)\b(.*)$",
        body,
    )
    if not gen:
        failures.append(
            "(q) generation: PR body has no 'Generation:' line naming "
            "generated, behavior, or not-applicable "
            "(see gitops §9, documentation-promotion §7, issue #8610)"
        )
    elif "no new manual pin/census" not in gen.group(0).lower():
        failures.append(
            "(q) generation: 'Generation:' line lacks the "
            "'no new manual pin/census' declaration "
            "(see gitops §9, documentation-promotion §7, issue #8610)"
        )
    if gen and gen.group(1).lower() == "generated":
        remainder = gen.group(2) or ""
        if not re.search(
            r"tests/[^\s]*generated[^\s]*|scripts/generate/|"
            r"npm run gen|gen:check|generated[^\n]*\.test\.ts",
            remainder,
        ):
            failures.append(
                "(q) generation: 'Generation: generated' names no "
                "evidence — name the generated test path or the "
                "generator that produced the surface in the same "
                "line (#8610/#8716); the declaration alone is not "
                "proof of generation"
            )
    # (q) conformance extension (#8743): behavior/not-applicable
    # on src/supra/** capability code must name a residue issue
    # and why generation does not cover the surface. Presence of
    # a bare declaration is not a blanket bypass.
    if gen and gen.group(1).lower() in ("behavior", "not-applicable"):
        supra_touched = [
            path for path in touched_files
            if path.startswith("src/supra/") and not path.endswith(".md")
        ]
        if supra_touched:
            remainder = gen.group(2) or ""
            residue = re.search(r"#\d+", remainder)
            why = re.search(
                r"(?i)\b(?:because|why|does not cover|not covered|"
                r"no generator|generator (?:missing|residue|not))\b(.+)",
                remainder,
            )
            why_words = (
                [
                    word for word in re.findall(r"[A-Za-z]+", why.group(1))
                    if word.lower()
                    not in ("no", "new", "manual", "pin", "census")
                ]
                if why else []
            )
            if not residue or len(why_words) < 4:
                failures.append(
                    "(q) generation: src/supra/** capability code "
                    f"touched ({supra_touched[0]}) with 'Generation: "
                    f"{gen.group(1).lower()}' naming no residue issue "
                    "and why generation does not cover it — declare "
                    "'Generation: behavior — residue #N because "
                    "<why generation does not cover this surface>; "
                    "no new manual pin/census', or generate from the "
                    "one definition (#8610/#8743)"
                )
    dec = re.search(
        r"(?im)^[^\S\n]*(?:[-*]\s*)?(?:\[[ x]\]\s*)?"
        r"decision documentation\s*:\s*(.+)$",
        body,
    )
    if not dec:
        failures.append(
            "(q) decision documentation: PR body has no "
            "'Decision documentation:' line naming a document updated "
            "in this PR, or 'none — <reason>' "
            "(see gitops §9, documentation-promotion §7, issue #8610)"
        )
    else:
        value = dec.group(1).strip().strip("`")
        if re.match(r"(?i)none\b", value):
            if not re.match(r"(?i)none\s*[—–-]\s*\S.{9,}", value):
                failures.append(
                    "(q) decision documentation: 'none' needs a reason "
                    "('none — <reason>'); a decision documented nowhere "
                    "is an unpromoted decision "
                    "(see documentation-promotion §7, issue #8610)"
                )
        else:
            named = re.findall(r"(docs/[\w./-]+\.md|AGENTS\.md)", value)
            if not named:
                failures.append(
                    "(q) decision documentation: line names no document "
                    "path (docs/…md or AGENTS.md) and is not "
                    "'none — <reason>' "
                    "(see documentation-promotion §7, issue #8610)"
                )
            elif not any(p in touched_files for p in named):
                failures.append(
                    "(q) decision documentation: named document "
                    f"{named[0]} is not in this PR's diff; update it in "
                    "this PR or declare 'none — <reason>' "
                    "(see documentation-promotion §7, issue #8610)"
                )
    return failures
