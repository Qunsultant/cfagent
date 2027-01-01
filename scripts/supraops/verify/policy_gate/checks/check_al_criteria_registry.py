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
    for c in criteria:
        if c["kind"] == "mechanical" and (
                not c["mechanism"] or "NO CODE" in c["mechanism"]):
            failures.append(
                f"(al) criterion {c['id']} mechanical without mechanism")
        if c["kind"] == "judgment" and not c.get("reviewer"):
            failures.append(
                f"(al) criterion {c['id']} judgment without reviewer")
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
