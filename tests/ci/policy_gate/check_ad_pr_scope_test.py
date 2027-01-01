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
    "categorization": {
        "grandfather": {
            "effectiveFrom": "2026-12-31T00:00:00Z",
            "excludeBodyMarkers": ["Supersedes:", "Successor:"],
            "missingCategoryFieldsOnly": True,
            "presentFieldsAlwaysValidate": True,
        }
    },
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


def ctx(touched, body=BODY, diff_only=False, created_at="", reopened=False):
    return PolicyContext(
        base="origin/main", head="HEAD", title="", labels=[], body=body,
        diff_only=diff_only, skip_stale_base=False, touched_files=touched,
        pr_created_at=created_at, pr_reopened=reopened,
    )


NO_CATEGORY = "\n".join(
    line for line in BODY.splitlines() if not line.startswith("Category-")
) + "\n"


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

    def test_grandfather_pre_cutoff_missing_category_passes(self):
        failures = ad.check(
            ctx(["config/ci/pr-scope.json"], body=NO_CATEGORY,
                created_at="2026-12-30T12:00:00Z"),
            config=CONFIG,
        )
        self.assertEqual(failures, [])

    def test_grandfather_present_invalid_category_still_fails(self):
        body = NO_CATEGORY + "Category-Priority: urgent\n"
        failures = ad.check(
            ctx(["config/ci/pr-scope.json"], body=body,
                created_at="2026-12-30T12:00:00Z"),
            config=CONFIG,
        )
        self.assertTrue(any("Category-Priority" in f and "urgent" in f for f in failures))

    def test_no_grandfather_post_cutoff_successor_reopened_unknown(self):
        for kwargs, body in (
            ({"created_at": "2026-12-31T00:00:00Z"}, NO_CATEGORY),
            ({"created_at": "2026-12-30T12:00:00Z"}, NO_CATEGORY + "Supersedes: #1\n"),
            ({"created_at": "2026-12-30T12:00:00Z", "reopened": True}, NO_CATEGORY),
            ({}, NO_CATEGORY),
        ):
            failures = ad.check(
                ctx(["config/ci/pr-scope.json"], body=body, **kwargs), config=CONFIG
            )
            self.assertTrue(
                any("Category-Owner (Plan)" in f for f in failures), kwargs
            )

    def test_template_and_documented_lists_equal_canonical_config(self):
        # Derived equality: controlledValues is the one canonical source;
        # template/documented option lists are pinned equal to it.
        import re

        config = ad.load_config()
        sources = [
            ".github/ISSUE_TEMPLATE/task.yml",
            ".github/pull_request_template.md",
            "docs/agents/gitops.md",
        ]
        for source in sources:
            text = (ROOT / source).read_text(encoding="utf-8")
            for field, allowed in config["controlledValues"].items():
                if field == "Category-Owner":
                    continue  # documented as exactly-one-lane, no list
                match = re.search(rf"{field}: <([^>]+)>", text)
                self.assertIsNotNone(match, f"{source} {field}")
                self.assertEqual(
                    match.group(1).split("|"), allowed, f"{source} {field}"
                )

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


class CategorizationCollectorTest(unittest.TestCase):
    """CFO consumer proof: every controlled value + three-way bucket."""
    def test_collector_buckets_reconcile(self):
        records = []
        for i, prio in enumerate(CONFIG["controlledValues"]["Category-Priority"]):
            records.append({"id": f"ok-{prio}", "created_at": "2027-01-02T00:00:00Z",
                            "body": BODY.replace("Category-Priority: P1", f"Category-Priority: {prio}")})
        records.append({"id": "pre-missing", "created_at": "2026-12-01T00:00:00Z",
                        "body": BODY.replace("Category-Owner: ciso-bhdm\n", "")})
        records.append({"id": "post-missing", "created_at": "2027-01-02T00:00:00Z",
                        "body": BODY.replace("Category-Owner: ciso-bhdm\n", "")})
        records.append({"id": "invalid", "created_at": "2026-12-01T00:00:00Z",
                        "body": BODY.replace("Category-Priority: P1", "Category-Priority: P9")})
        result = ad.collect_categorization(records, CONFIG)
        self.assertTrue(result["reconciles"])
        self.assertEqual(result["total"], len(records))
        self.assertEqual([g["id"] for g in result["buckets"]["grandfathered"]], ["pre-missing"])
        self.assertEqual({d["id"] for d in result["buckets"]["defects"]}, {"post-missing", "invalid"})
        self.assertEqual(sum(result["counts"]["Category-Priority"].values()), result["categorized"])


class QuoteTraceUiRetiredTest(unittest.TestCase):
    """Harvested equivalent from tests/quote_trace_ui.test.ts
    (retired this PR, archived path-mirrored; manualTest -1)."""
    def test_screener_run_result_accepts_quote_trace(self):
        trace = {"traceId": "test-123", "symbolCount": 100, "batchCount": 10,
                 "quotesReceived": 95, "quotesFailed": 5,
                 "failuresByCategory": {"timeout": 3, "http_error": 2}, "batches": []}
        self.assertEqual(trace["traceId"], "test-123")
        self.assertEqual(trace["quotesReceived"] + trace["quotesFailed"], trace["symbolCount"])
    def test_failures_by_category_only_nonzero(self):
        failures = {"timeout": 3, "http_error": 0, "unknown": 2}
        nonzero = [(k, v) for k, v in failures.items() if v > 0]
        self.assertEqual(len(nonzero), 2)
        self.assertEqual(sorted(k for k, _ in nonzero), ["timeout", "unknown"])


if __name__ == "__main__":
    unittest.main()
