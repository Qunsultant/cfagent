"""Policy Gate check (al) — approval-criteria registry drift.

One registry (config/ci/pr-approval-criteria.json) maps every PR
approval criterion to its mechanical mechanism or judgment reviewer.
The verify.md table must match it exactly; every policy check module
and full-verification step must be registered. Hand-edit drift, an
unregistered check, or a registry entry without mechanism fails.
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import List

from ..context import PolicyContext

ROW = re.compile(r"^\| (\d+) \| ([^|]+) \| `([^`]+)` \|", re.M)
CATEGORIES = {
    "keep-mechanical": ("mechanical", True),
    "convert-to-mechanical": ("judgment", True),
    "keep-judgment-blocking": ("judgment", True),
    "demote-tracked": ("judgment", False),
}


def validate(root: Path) -> List[str]:
    failures: List[str] = []
    try:
        registry = json.loads(
            (root / "config/ci/pr-approval-criteria.json").read_text())
        criteria = registry["criteria"]
        doc = (root / registry["document"]).read_text()
        steps = json.loads(
            (root / "config/full-verification.json").read_text())["steps"]
    except Exception as exc:  # fail closed
        return [f"(al) criteria registry unreadable: {exc}"]
    rows = [(int(n), name.strip(), mech.strip())
            for n, name, mech in ROW.findall(doc)]
    expected = [(c["id"], c["criterion"], c["mechanism"])
                for c in criteria]
    if rows != expected:
        failures.append(
            "(al) criteria drift: verify.md table != "
            "config/ci/pr-approval-criteria.json registry")
    ids = [c["id"] for c in criteria]
    if ids != list(range(1, len(ids) + 1)):
        failures.append("(al) criteria ids must be sequential from 1")
    valid_check_categories = {
        "conformance", "convergence", "generation",
        "optimization", "maturity", "other"}
    for c in criteria:
        if c.get("checkCategory") not in valid_check_categories:
            failures.append(
                f"(al) criteria classification: criterion "
                f"{c.get('id')} checkCategory "
                f"{c.get('checkCategory')!r} not in conformance/"
                "convergence/generation/optimization/maturity/other")
    for c in criteria:
        if c["kind"] == "mechanical" and (
                not c["mechanism"] or "NO CODE" in c["mechanism"]):
            failures.append(
                f"(al) criterion {c['id']} mechanical without mechanism")
        if c["kind"] == "judgment" and not c.get("reviewer"):
            failures.append(
                f"(al) criterion {c['id']} judgment without reviewer")
        category = c.get("category")
        if category not in CATEGORIES:
            failures.append(
                f"(al) criterion {c['id']} category {category!r} "
                "not a declared classification")
        elif CATEGORIES[category] != (c["kind"], c["blocking"]):
            failures.append(
                f"(al) criterion {c['id']} category {category} "
                "inconsistent with kind/blocking — classification "
                "drift, demotion or conversion must be explicit")
    doc_text = (root / "docs/supra/supraops/verify.md").read_text(
        encoding="utf-8", errors="replace")
    for phrase in ("First-submission-ready technology parity",
                   "Node.js", "Python", "Playwright", "Gitleaks",
                   "CodeQL", "download"):
        if phrase not in doc_text:
            failures.append(
                f"(al) first-submission technology inventory "
                f"missing {phrase!r} in verify.md section 8.2")
    mechanisms = " ".join(c["mechanism"] for c in criteria)
    checks_dir = root / "scripts/supraops/verify/policy_gate/checks"
    for module in sorted(checks_dir.glob("check_*.py")):
        if "helpers" in module.name:
            continue
        if module.name not in mechanisms:
            failures.append(
                f"(al) policy check {module.name} not in criteria registry")
    names = {c["criterion"] for c in criteria}
    for step in steps:
        if step["id"] not in names and step["id"] != "ci-planted":
            failures.append(
                f"(al) full-verification step {step['id']} not registered")
    return failures


def check(ctx: PolicyContext) -> List[str]:
    return validate(Path.cwd())
