"""Issue definition validation (#9080) — Plan/Design/Build/Verify.

An issue declares its definition once, at creation, in the task
template's Scope definition block:

    Scope-Product: SupraHub                      (Plan)
    Scope-Feature: pr-scope-boundary             (Plan)
    Scope-Capability: supraops                   (Plan)
    Scope-Paths: scripts/supraops/**             (Design)
    Scope-Generated: config/ci/pr-scope.json     (Build)
    Scope-Tests: tests/ci/policy_gate/...        (Build)
    Scope-Docs: docs/agents/gitops.md            (Build)
    Scope-Acceptance: planted file fails by name (Verify)
    Category-Priority/Size/Type/Owner/Status: controlled values
    from config/ci/pr-scope.json (categorization, Plan)

This validator fails an incomplete definition before build starts.
The same definition is carried unchanged into the PR body, where
Policy Gate check (ad) measures the changed-file census against it
in Verify — one definition, no re-interpretation. Required fields,
phases, placeholders and known capabilities are externalized in
config/ci/pr-scope.json; PR_SCOPE_CONFIG overrides the path.

Usage: validate_issue_definition.py [body-file]  (default: stdin)
Exit 0 = complete definition; exit 1 = problems named by field+phase.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from policy_gate.checks.check_ad_pr_scope import (  # noqa: E402
    load_config,
    parse_definition,
    validate_definition,
)


def validate_body(body: str, config=None) -> list:
    config = config if config is not None else load_config()
    if not config["enabled"]:
        return []
    definition = parse_definition(body, config["requiredFields"])
    problems = validate_definition(definition, config)
    capability = definition.get("Scope-Capability", "")
    if capability and capability not in config["capabilities"]:
        problems.append(
            f"Scope-Capability (Plan): '{capability}' is not a known "
            "capability in config/ci/pr-scope.json"
        )
    return problems


def main(argv) -> int:
    body = Path(argv[1]).read_text(encoding="utf-8") if len(argv) > 1 else sys.stdin.read()
    try:
        problems = validate_body(body)
    except Exception as exc:  # fail closed: broken config blocks, never passes
        print(f"issue definition: config unreadable ({exc})")
        return 1
    if problems:
        print("issue definition incomplete — missing/placeholder: " + ", ".join(problems))
        print("Declare the full Plan/Design/Build/Verify definition (docs/agents/gitops.md, #9080).")
        return 1
    print("issue definition complete: Plan/Design/Build/Verify fields declared.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
