"""Policy Gate check (ad) — PR scope boundary (#9080).

Every PR declares its scope definition in the PR body:

    Scope-Product: SupraHub
    Scope-Feature: pr-scope-boundary
    Scope-Capability: supraops
    Scope-Paths: scripts/supraops/verify/policy_gate/**, config/ci/pr-scope.json
    Scope-Generated: config/ci/pr-scope.json (or none — reason)
    Scope-Tests: tests/ci/policy_gate/check_ad_pr_scope_test.py
    Scope-Docs: docs/agents/gitops.md, docs/supra/supraops.md
    Scope-Acceptance: planted out-of-scope file fails by name; census 100% in scope
    Category-Priority: P1  Category-Size: M  Category-Type: Task
    Category-Owner: ciso-bhdm  Category-Status: in-progress

Categorization (settled 2026-12-30; CLO decisions 2026-12-31):
capability (Scope-Capability, exactly one, existence governed by the
capability register) + priority/size/type/owner/status on every
issue/PR. config/ci/pr-scope.json controlledValues is the one
canonical source once encoded — validator, this check, templates,
docs and dashboard consume/derive from it; template/documented lists
are generated from it or pinned equal by a derived equality test;
corrections via definition change encoded by CISO. Dashboard
Backlog & Flow only consumes them. Grandfathering: missing
Category-* fields only, for PRs created before the effectiveFrom
cutoff parameter in the same config; present fields always
validate; no grandfathering for post-cutoff, successor, or reopened
PRs. One-time backfill through this mechanism after it lands closes
the gap, then CLO takes over.

The same definition is declared in the issue at creation (Plan:
product/feature/capability; Design: paths; Build:
generated/tests/docs; Verify: acceptance — fieldPhases in config),
validated by scripts/supraops/verify/validate_issue_definition.py,
carried unchanged into the PR body, and measured here in Verify.

The changed-file census (ctx.touched_files, generated from the diff)
is measured against that definition: the owning capability's home
paths (config capabilityPathTemplates), the declared Scope-Paths, and
config alwaysAllowedPaths are in scope; every other changed file is
out of scope and fails the gate by name, with the census
(total / in / out / conformance %) in the failure.

All parameters live in config/ci/pr-scope.json (externalized, no
literals here): enabled, requireDeclaration, alwaysAllowedPaths,
capabilityPathTemplates, capabilities. PR_SCOPE_CONFIG overrides the
path (tests/replay). A missing/invalid config fails closed.
"""
from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

from ..context import PolicyContext

_REPO_ROOT = Path(__file__).resolve().parents[5]
_CONFIG_PATH = _REPO_ROOT / "config" / "ci" / "pr-scope.json"

_DEFAULT_FIELDS = ("Scope-Product", "Scope-Feature", "Scope-Capability", "Scope-Paths")


def load_config(path: Optional[str] = None) -> Dict[str, Any]:
    config_path = Path(path or os.environ.get("PR_SCOPE_CONFIG") or _CONFIG_PATH)
    config = json.loads(config_path.read_text(encoding="utf-8"))
    if not isinstance(config, dict) or config.get("version") != 1:
        raise ValueError("config/ci/pr-scope.json: version must be 1")
    for field in ("enabled", "requireDeclaration"):
        if not isinstance(config.get(field), bool):
            raise ValueError(f"config/ci/pr-scope.json: {field} must be a boolean")
    for field in ("alwaysAllowedPaths", "capabilityPathTemplates", "capabilities", "requiredFields", "placeholderValues"):
        value = config.get(field)
        if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
            raise ValueError(f"config/ci/pr-scope.json: {field} must be a list of strings")
    if not isinstance(config.get("fieldPhases"), dict):
        raise ValueError("config/ci/pr-scope.json: fieldPhases must be an object")
    grandfather = (config.get("categorization") or {}).get("grandfather")
    if grandfather is not None and (
        not isinstance(grandfather, dict)
        or not isinstance(grandfather.get("effectiveFrom"), str)
        or not isinstance(grandfather.get("excludeBodyMarkers", []), list)
    ):
        raise ValueError("config/ci/pr-scope.json: categorization.grandfather malformed")
    controlled = config.get("controlledValues", {})
    if not isinstance(controlled, dict) or not all(
        isinstance(v, list) and all(isinstance(x, str) for x in v)
        for v in controlled.values()
    ):
        raise ValueError("config/ci/pr-scope.json: controlledValues must map fields to string lists")
    return config


def parse_definition(body: str, fields=None) -> Dict[str, str]:
    definition: Dict[str, str] = {}
    for field in fields or _DEFAULT_FIELDS:
        match = re.search(rf"(?im)^{re.escape(field)}\s*:\s*(.+?)\s*$", body or "")
        if match:
            definition[field] = match.group(1).strip()
    return definition


def _glob_regex(pattern: str) -> "re.Pattern[str]":
    pattern = pattern.strip().strip("`")
    if pattern.endswith("/"):
        pattern += "**"
    out = []
    i = 0
    while i < len(pattern):
        if pattern.startswith("**/", i):
            out.append("(?:.*/)?")
            i += 3
        elif pattern.startswith("**", i):
            out.append(".*")
            i += 2
        elif pattern[i] == "*":
            out.append("[^/]*")
            i += 1
        elif pattern[i] == "?":
            out.append("[^/]")
            i += 1
        else:
            out.append(re.escape(pattern[i]))
            i += 1
    return re.compile("^" + "".join(out) + "$")


def grandfathered_missing_category(
    config: Dict[str, Any], created_at: str = "", reopened: bool = False, body: str = ""
) -> bool:
    """CLO grandfathering: missing Category-* only, pre-cutoff PRs.

    Fails closed: unknown creation time, reopened, successor-marked,
    or post-cutoff PRs are never grandfathered. Present fields are
    validated by validate_definition regardless.
    """
    grandfather = (config.get("categorization") or {}).get("grandfather") or {}
    effective_from = grandfather.get("effectiveFrom") or ""
    if not created_at or not effective_from or reopened:
        return False
    if any(marker in (body or "") for marker in grandfather.get("excludeBodyMarkers", [])):
        return False
    return created_at < effective_from


def validate_definition(
    definition: Dict[str, str],
    config: Dict[str, Any],
    grandfather_missing_category: bool = False,
) -> List[str]:
    """Missing/placeholder required fields, named with their phase.

    Shared by issue-creation validation and this Verify check: one
    definition, declared once in the issue, measured in the PR.
    Grandfathering waives missing Category-* fields only; a present
    Category-* field always validates against controlledValues.
    """
    placeholders = {v.lower() for v in config["placeholderValues"]}
    problems = []
    for field in config["requiredFields"]:
        value = (definition.get(field) or "").strip()
        if grandfather_missing_category and field.startswith("Category-") and not value:
            continue
        if not value or value.lower() in placeholders or value.startswith("<"):
            phase = config["fieldPhases"].get(field, "?")
            problems.append(f"{field} ({phase})")
    for field, allowed in config.get("controlledValues", {}).items():
        value = (definition.get(field) or "").strip()
        if value and value not in allowed:
            phase = config["fieldPhases"].get(field, "?")
            problems.append(
                f"{field} ({phase}): '{value}' not in controlled values {allowed}"
            )
    return problems


def collect_categorization(records, config):
    """Dashboard Backlog & Flow consumer proof (CFO bar): deterministic
    collector over issue/PR bodies reading only config/ci/pr-scope.json.
    Three-way bucket: pre-cutoff missing Category grandfathered/named,
    present-but-invalid defects, post-cutoff missing defects; totals
    reconcile; cutoff from config, never hard-coded. Aggregation gives
    counts/percentages with named denominator and drill-down ids."""
    fields = [f for f in config["requiredFields"] if f.startswith("Category-")]
    buckets = {"categorized": [], "grandfathered": [], "defects": []}
    counts = {f: {} for f in fields}
    for record in records:
        body = record.get("body") or ""
        definition = parse_definition(body, fields + ["Scope-Capability"])
        missing = [f for f in fields if not definition.get(f)]
        invalid = [f for f in fields if definition.get(f) and definition[f] not in config.get("controlledValues", {}).get(f, [definition[f]])]
        if invalid:
            buckets["defects"].append({"id": record.get("id"), "reason": "present-invalid:" + ",".join(invalid)})
        elif missing and grandfathered_missing_category(config, record.get("created_at", ""), bool(record.get("reopened")), body):
            buckets["grandfathered"].append({"id": record.get("id"), "missing": missing})
        elif missing:
            buckets["defects"].append({"id": record.get("id"), "reason": "post-cutoff-missing:" + ",".join(missing)})
        else:
            buckets["categorized"].append(record.get("id"))
            for f in fields:
                counts[f][definition[f]] = counts[f].get(definition[f], 0) + 1
    total = len(records)
    categorized = len(buckets["categorized"])
    return {"total": total, "denominator": "all records", "categorized": categorized,
            "categorizedPercent": round(100.0 * categorized / total, 1) if total else 100.0,
            "counts": counts, "buckets": buckets,
            "reconciles": categorized + len(buckets["grandfathered"]) + len(buckets["defects"]) == total}


def allowed_patterns(definition: Dict[str, str], config: Dict[str, Any]) -> List[str]:
    patterns = list(config["alwaysAllowedPaths"])
    capability = definition.get("Scope-Capability", "")
    patterns.extend(
        template.format(capability=capability)
        for template in config["capabilityPathTemplates"]
    )
    patterns.extend(
        p.strip()
        for p in definition.get("Scope-Paths", "").split(",")
        if p.strip()
    )
    return patterns


def scope_census(
    touched_files: List[str], definition: Dict[str, str], config: Dict[str, Any]
) -> Dict[str, Any]:
    """Generated changed-file census: in/out of declared scope, with %."""
    matchers = [_glob_regex(p) for p in allowed_patterns(definition, config)]
    in_scope = [f for f in touched_files if any(m.match(f) for m in matchers)]
    out_of_scope = [f for f in touched_files if f not in in_scope]
    total = len(touched_files)
    return {
        "total": total,
        "inScope": len(in_scope),
        "outOfScope": out_of_scope,
        "conformancePercent": round(100.0 * len(in_scope) / total, 1) if total else 100.0,
    }


def check(
    ctx: PolicyContext, config: Optional[Dict[str, Any]] = None
) -> List[str]:
    if ctx.diff_only:
        return []
    try:
        config = config if config is not None else load_config()
    except Exception as exc:  # fail closed: a broken config blocks, never passes
        return [f"(ad) pr scope: config unreadable ({exc}); fix config/ci/pr-scope.json"]
    if not config["enabled"]:
        return []
    definition = parse_definition(ctx.body, config["requiredFields"])
    missing = validate_definition(
        definition,
        config,
        grandfather_missing_category=grandfathered_missing_category(
            config,
            created_at=getattr(ctx, "pr_created_at", "") or "",
            reopened=getattr(ctx, "pr_reopened", False),
            body=ctx.body,
        ),
    )
    if missing:
        if not config["requireDeclaration"]:
            return []
        return [
            "(ad) pr scope: PR body has no scope definition (missing "
            + ", ".join(missing)
            + "); declare the full issue definition "
            + "/".join(config["requiredFields"])
            + " (Plan/Design/Build/Verify; see docs/agents/gitops.md, issue #9080)"
        ]
    capability = definition["Scope-Capability"]
    if capability not in config["capabilities"]:
        return [
            f"(ad) pr scope: Scope-Capability '{capability}' is not a known "
            "capability in config/ci/pr-scope.json"
        ]
    census = scope_census(ctx.touched_files, definition, config)
    if census["outOfScope"]:
        return [
            "(ad) pr scope: "
            f"{len(census['outOfScope'])} of {census['total']} changed files are "
            f"outside the declared scope ({census['conformancePercent']}% in scope; "
            f"product={definition['Scope-Product']}, "
            f"feature={definition['Scope-Feature']}, capability={capability}): "
            + ", ".join(census["outOfScope"])
            + ". Remove them or declare them in Scope-Paths before building."
        ]
    return []
