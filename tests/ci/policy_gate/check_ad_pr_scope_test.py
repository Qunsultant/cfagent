"""Unit tests for Policy Gate check (ad) PR scope boundary (#9080).

Run: python3 -m unittest tests.ci.policy_gate.check_ad_pr_scope_test
or directly: python3 tests/ci/policy_gate/check_ad_pr_scope_test.py
"""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT))
from scripts.supraops.verify.policy_gate.checks import check_ad_pr_scope as ad  # noqa: E402
from scripts.supraops.verify.policy_gate.context import PolicyContext  # noqa: E402

CONFIG = {
    "version": 1,
    "enabled": True,
    "requireDeclaration": True,
    "alwaysAllowedPaths": ["changelog.d/**"],
    "capabilityPathTemplates": [
        "src/supra/{capability}/**",
        "tests/supra/{capability}/**",
        "docs/supra/{capability}.md",
    ],
    "capabilities": ["supraops", "supraexp"],
    "requiredFields": [
        "Scope-Product", "Scope-Feature", "Scope-Capability", "Scope-Paths",
        "Scope-Generated", "Scope-Tests", "Scope-Docs", "Scope-Acceptance",
        "Category-Priority", "Category-Size", "Category-Type",
        "Category-Owner", "Category-Status",
    ],
    "fieldPhases": {
        "Scope-Product": "Plan", "Scope-Feature": "Plan",
        "Scope-Capability": "Plan", "Scope-Paths": "Design",
        "Scope-Generated": "Build", "Scope-Tests": "Build",
        "Scope-Docs": "Build", "Scope-Acceptance": "Verify",
        "Category-Priority": "Plan", "Category-Size": "Plan",
        "Category-Type": "Plan", "Category-Owner": "Plan",
        "Category-Status": "Plan",
    },
    "controlledValues": {
        "Category-Priority": ["P0", "P1", "P2", "P3"],
        "Category-Size": ["XS", "S", "M", "L", "XL"],
        "Category-Type": ["Task", "Bug", "Feature"],
        "Category-Owner": ["ciso-bhdm", "clo-arsi"],
        "Category-Status": ["triage", "ready", "in-progress", "in-review", "blocked", "done"],
    },
    "placeholderValues": ["tbd", "todo", "none"],
}

BODY = (
    "Scope-Product: SupraHub\n"
    "Scope-Feature: pr-scope-boundary\n"
    "Scope-Capability: supraops\n"
    "Scope-Paths: scripts/supraops/verify/policy_gate/**, config/ci/pr-scope.json\n"
    "Scope-Generated: config/ci/pr-scope.json\n"
    "Scope-Tests: tests/ci/policy_gate/check_ad_pr_scope_test.py\n"
    "Scope-Docs: docs/agents/gitops.md\n"
    "Scope-Acceptance: planted out-of-scope file fails by name\n"
    "Category-Priority: P1\n"
    "Category-Size: M\n"
    "Category-Type: Task\n"
    "Category-Owner: ciso-bhdm\n"
    "Category-Status: in-progress\n"
)


def ctx(touched, body=BODY, diff_only=False):
    return PolicyContext(
        base="origin/main", head="HEAD", title="", labels=[], body=body,
        diff_only=diff_only, skip_stale_base=False, touched_files=touched,
    )


class CheckAdPrScopeTest(unittest.TestCase):
    def test_declared_scope_passes_with_census(self):
        touched = [
            "scripts/supraops/verify/policy_gate/checks/check_ad_pr_scope.py",
            "config/ci/pr-scope.json",
            "src/supra/supraops/generation/x.ts",
            "changelog.d/9080-pr-scope.md",
        ]
        self.assertEqual(ad.check(ctx(touched), config=CONFIG), [])
        census = ad.scope_census(touched, ad.parse_definition(BODY), CONFIG)
        self.assertEqual(census["total"], 4)
        self.assertEqual(census["inScope"], 4)
        self.assertEqual(census["conformancePercent"], 100.0)

    def test_planted_out_of_scope_file_fails_by_name(self):
        # The #9085 failure class: SupraExp memory files in a gate PR.
        touched = [
            "scripts/supraops/verify/policy_gate/checks/check_ad_pr_scope.py",
            "src/client/MemoryBrowser.tsx",
            "docs/operations/cobit-balanced-scorecard.md",
        ]
        failures = ad.check(ctx(touched), config=CONFIG)
        self.assertEqual(len(failures), 1)
        self.assertIn("src/client/MemoryBrowser.tsx", failures[0])
        self.assertIn("docs/operations/cobit-balanced-scorecard.md", failures[0])
        self.assertIn("33.3% in scope", failures[0])

    def test_undeclared_scope_fails(self):
        failures = ad.check(ctx(["src/supra/supraops/x.ts"], body=""), config=CONFIG)
        self.assertEqual(len(failures), 1)
        self.assertIn("no scope definition", failures[0])

    def test_unknown_capability_fails(self):
        body = BODY.replace("supraops", "supranope")
        failures = ad.check(ctx(["src/supra/supraops/x.ts"], body=body), config=CONFIG)
        self.assertEqual(len(failures), 1)
        self.assertIn("not a known capability", failures[0])

    def test_disabled_config_passes_everything(self):
        config = dict(CONFIG, enabled=False)
        self.assertEqual(ad.check(ctx(["src/client/x.tsx"], body=""), config=config), [])

    def test_declaration_not_required_when_configured_off(self):
        config = dict(CONFIG, requireDeclaration=False)
        self.assertEqual(ad.check(ctx(["src/client/x.tsx"], body=""), config=config), [])

    def test_diff_only_skips(self):
        self.assertEqual(
            ad.check(ctx(["src/client/x.tsx"], body="", diff_only=True), config=CONFIG),
            [],
        )

    def test_real_config_loads_and_declares_this_pr(self):
        config = ad.load_config()
        self.assertTrue(config["enabled"])
        self.assertIn("supraops", config["capabilities"])
        self.assertEqual(
            config["controlledValues"]["Category-Priority"],
            ["P0", "P1", "P2", "P3"],
        )
        for field in ("Category-Size", "Category-Type", "Category-Owner", "Category-Status"):
            self.assertIn(field, config["requiredFields"])

    def test_planted_invalid_category_fails_by_name(self):
        body = BODY.replace("Category-Priority: P1", "Category-Priority: urgent")
        failures = ad.check(ctx(["config/ci/pr-scope.json"], body=body), config=CONFIG)
        self.assertTrue(any("Category-Priority" in f and "urgent" in f for f in failures))

    def test_missing_category_owner_fails_by_name(self):
        body = BODY.replace("Category-Owner: ciso-bhdm\n", "")
        failures = ad.check(ctx(["config/ci/pr-scope.json"], body=body), config=CONFIG)
        self.assertTrue(any("Category-Owner (Plan)" in f for f in failures))


class IssueDefinitionValidationTest(unittest.TestCase):
    """Same definition: validated at issue creation, measured in Verify."""

    def setUp(self):
        sys.path.insert(0, str(ROOT / "scripts" / "supraops" / "verify"))
        import validate_issue_definition as validator

        self.validator = validator

    def test_complete_definition_passes(self):
        self.assertEqual(self.validator.validate_body(BODY, config=CONFIG), [])

    def test_missing_build_fields_named_with_phase(self):
        body = BODY.split("Scope-Generated")[0]
        problems = self.validator.validate_body(body, config=CONFIG)
        self.assertIn("Scope-Generated (Build)", problems)
        self.assertIn("Scope-Acceptance (Verify)", problems)

    def test_placeholder_and_unknown_capability_fail(self):
        body = BODY.replace("supraops", "supranope").replace(
            "Scope-Acceptance: planted out-of-scope file fails by name",
            "Scope-Acceptance: TBD",
        )
        problems = self.validator.validate_body(body, config=CONFIG)
        self.assertTrue(any("Scope-Acceptance (Verify)" in p for p in problems))
        self.assertTrue(any("not a known capability" in p for p in problems))

    def test_incomplete_definition_also_fails_verify_check(self):
        body = BODY.split("Scope-Tests")[0]
        failures = ad.check(ctx(["config/ci/pr-scope.json"], body=body), config=CONFIG)
        self.assertTrue(any("Scope-Tests (Build)" in f for f in failures))


if __name__ == "__main__":
    unittest.main()
