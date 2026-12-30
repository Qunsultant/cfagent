"""Unit tests for Policy Gate check (ab) owner reviews (#9007).

Run: python3 -m unittest tests.ci.policy_gate.check_ab_owner_reviews_test
or directly: python3 tests/ci/policy_gate/check_ab_owner_reviews_test.py
"""
import os
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT))
from scripts.supraops.verify.policy_gate.checks import check_ab_owner_reviews as ab  # noqa: E402
from scripts.supraops.verify.policy_gate.context import PolicyContext  # noqa: E402

HEAD = "a" * 40
STALE = "b" * 40

REGISTRY = {
    "manualApprovalEnabled": True,
    "dutyRoster": {
        "anchorDate": "2026-12-14",
        "sequence": ["CLO-arsi", "CTO-mbshr", "CEO-aimp", "CDO-mha7",
                     "CBO-mlops", "CAIO-quns", "CIO-prot", "COO-spr9",
                     "CFO-qunso", "CPO-dhmp", "CISO-bhdm"],
    },
    "domains": [
        {"domain": "security", "lane": "CISO-bhdm", "account": "bdhmrs73",
         "sharedAccount": False, "paths": ["src/supra/suprasec/**"],
         "sensitivePaths": ["src/supra/suprasec/**"]},
        {"domain": "investment", "lane": "CIO-prot", "account": "bashree-sys",
         "sharedAccount": False, "paths": ["src/supra/suprares/**"],
         "sensitivePaths": []},
        {"domain": "experience", "lane": "CPO-dhmp", "account": None,
         "sharedAccount": False, "paths": ["src/supra/supraexp/**"],
         "sensitivePaths": ["src/supra/supraexp/**"]},
        {"domain": "operations", "lane": "COO-spr9", "account": "OpenAIMP",
         "sharedAccount": True, "paths": ["scripts/supraops/**"],
         "sensitivePaths": ["scripts/supraops/**"]},
        {"domain": "org", "lane": "CEO-aimp", "account": "OpenAIMP",
         "sharedAccount": True, "paths": ["docs/supra/**"],
         "sensitivePaths": ["docs/supra/**"]},
        {"domain": "business", "lane": "CBO-mlops",
         "account": "mlops4openaimp-star", "sharedAccount": False,
         "paths": ["src/supra/suprasoc/**"], "sensitivePaths": []},
        {"domain": "ai", "lane": "CAIO-quns",
         "account": "qunsultant-dotcom", "sharedAccount": False,
         "paths": ["src/supra/suprasyn/**"], "sensitivePaths": []},
    ],
}


EVIDENCE = "\n".join([
    "Review domain: security",
    "Review domain: investment",
    "Review domain: operations",
    "Review domain: org",
    "Conforming: pass — capability home, Gateway-only, standards checked",
    "Converging: pass — one mechanism, duplicate removed, census down",
    "Optimizing: pass — reuses existing pipeline, no new custom code",
    "Mission: pass — composable capability consumed through the Gateway API",
    "Values: pass — fail-closed, no exception hidden, evidence recorded",
])


def review(login, state="APPROVED", commit=HEAD, body=EVIDENCE):
    return {"user": {"login": login}, "state": state,
            "commit_id": commit, "body": body}


def ctx(touched, pr_number=9007, pr_author="someone-else"):
    return PolicyContext(
        base="origin/main", head=HEAD, title="", labels=[],
        body="Owning capability: suprasec suprares supraexp\nOwner consultation: #9007 2026-12-28",
        diff_only=False, skip_stale_base=False, touched_files=touched,
        pr_number=pr_number, pr_author=pr_author,
    )


class CheckAbOwnerReviewsTest(unittest.TestCase):
    def run_check(self, touched, reviews, **kw):
        return ab.check(ctx(touched, **kw), registry=REGISTRY, reviews=reviews)

    def test_consultation_missing_fails_same_check(self):
        c = ctx(["src/supra/suprasec/x.ts"]); c.body = ""
        failures = ab.check(c, registry=REGISTRY, reviews=[review("bdhmrs73")])
        self.assertTrue(any("owner consultation" in f for f in failures))

    def test_multi_domain_all_approved_passes(self):
        failures = self.run_check(
            ["src/supra/suprasec/x.ts", "src/supra/suprares/y.ts"],
            [review("bdhmrs73"), review("bashree-sys")],
        )
        self.assertEqual(failures, [])

    def test_non_sensitive_domain_automatic_no_manual_approval(self):
        # Owner 2026-12-29: automatic verification default; only
        # sensitive surface waits for a human approval.
        failures = self.run_check(
            ["src/supra/suprares/y.ts"], []
        )
        self.assertEqual(failures, [])
        failures = self.run_check(
            ["src/supra/suprasec/x.ts", "src/supra/suprares/y.ts"],
            [review("bdhmrs73")],
        )
        self.assertEqual(failures, [])

    def test_sensitive_roster_approval_counts(self):
        # 2026-12-29 roster: lead CBO, co-lead1 CAIO, co-lead2 CIO.
        from datetime import date
        failures = ab.evaluate_owner_reviews(
            REGISTRY["domains"], [review("mlops4openaimp-star")],
            "someone-else", HEAD,
            touched_files=["src/supra/suprasec/x.ts"],
            duty_roster=REGISTRY["dutyRoster"], today=date(2026, 12, 29),
        )
        self.assertEqual(failures, [])

    def test_sensitive_author_excluded_from_roster(self):
        from datetime import date
        failures = ab.evaluate_owner_reviews(
            REGISTRY["domains"], [review("mlops4openaimp-star")],
            "mlops4openaimp-star", HEAD,
            touched_files=["src/supra/suprasec/x.ts"],
            duty_roster=REGISTRY["dutyRoster"], today=date(2026, 12, 29),
        )
        self.assertEqual(len(failures), 1)
        self.assertIn("security", failures[0])

    def test_stale_commit_approval_fails(self):
        failures = self.run_check(
            ["src/supra/suprasec/x.ts"], [review("bdhmrs73", commit=STALE)]
        )
        self.assertEqual(len(failures), 1)
        self.assertIn("stale", failures[0])

    def test_self_approval_excluded(self):
        failures = self.run_check(
            ["src/supra/suprasec/x.ts"], [review("bdhmrs73")],
            pr_author="bdhmrs73",
        )
        self.assertEqual(len(failures), 1)
        self.assertIn("security", failures[0])

    def test_changes_requested_latest_fails(self):
        failures = self.run_check(
            ["src/supra/suprasec/x.ts"],
            [review("bdhmrs73"), review("bdhmrs73", state="CHANGES_REQUESTED")],
        )
        self.assertEqual(len(failures), 1)
        self.assertIn("CHANGES_REQUESTED", failures[0])

    def test_dismissed_is_not_approved(self):
        failures = self.run_check(
            ["src/supra/suprasec/x.ts"],
            [review("bdhmrs73"), review("bdhmrs73", state="DISMISSED")],
        )
        self.assertEqual(len(failures), 1)

    def test_unregistered_domain_fails_naming_lane(self):
        failures = self.run_check(
            ["src/supra/supraexp/panel.tsx"],
            [review("bdhmrs73"), review("bashree-sys")],
        )
        self.assertEqual(len(failures), 1)
        self.assertIn("experience", failures[0])

    def test_shared_account_needs_lane_hashtag(self):
        failures = self.run_check(
            ["scripts/supraops/verify/x.py"], [review("OpenAIMP")]
        )
        self.assertEqual(len(failures), 1)
        self.assertIn("#COO-spr9", failures[0])

    def test_shared_account_with_hashtag_passes(self):
        failures = self.run_check(
            ["scripts/supraops/verify/x.py", "docs/supra/supraops.md"],
            [review("OpenAIMP", body=EVIDENCE + "\n#COO-spr9 #CEO-aimp")],
        )
        self.assertEqual(failures, [])

    def test_shared_account_self_approval_excluded(self):
        failures = self.run_check(
            ["scripts/supraops/verify/x.py"],
            [review("OpenAIMP", body="#COO-spr9")],
            pr_author="OpenAIMP",
        )
        self.assertEqual(len(failures), 1)

    def test_click_only_approval_fails_substance(self):
        failures = self.run_check(
            ["src/supra/suprasec/x.ts"], [review("bdhmrs73", body="")]
        )
        self.assertTrue(any("Review domain: security" in f for f in failures))
        for dimension in ab.SUBSTANCE_DIMENSIONS:
            self.assertTrue(
                any(f"'{dimension}: pass" in f for f in failures), dimension
            )

    def test_placeholder_evidence_fails(self):
        body = EVIDENCE.replace(
            "Converging: pass — one mechanism, duplicate removed, census down",
            "Converging: pass — ok",
        )
        failures = self.run_check(
            ["src/supra/suprasec/x.ts"], [review("bdhmrs73", body=body)]
        )
        self.assertEqual(len(failures), 1)
        self.assertIn("placeholder", failures[0])

    def test_fail_verdict_line_is_not_an_approval(self):
        body = EVIDENCE.replace(
            "Optimizing: pass — reuses existing pipeline, no new custom code",
            "Optimizing: fail — adds a parallel custom mechanism",
        )
        failures = self.run_check(
            ["src/supra/suprasec/x.ts"], [review("bdhmrs73", body=body)]
        )
        self.assertEqual(len(failures), 1)
        self.assertIn("CHANGES_REQUESTED", failures[0])

    def test_wrong_domain_verdict_fails(self):
        body = EVIDENCE.replace("Review domain: security\n", "")
        failures = self.run_check(
            ["src/supra/suprasec/x.ts"], [review("bdhmrs73", body=body)]
        )
        self.assertEqual(len(failures), 1)
        self.assertIn("Review domain: security", failures[0])

    def test_gate_off_by_default_no_manual_approval(self):
        # Owner 2026-12-29: built but OFF; paths/roster/evidence
        # all disabled until config switch turned on.
        registry = dict(REGISTRY, manualApprovalEnabled=False)
        failures = ab.check(
            ctx(["src/supra/suprasec/x.ts"]), registry=registry, reviews=[]
        )
        self.assertEqual(failures, [])

    def test_destructive_schema_extra_sensitive_needs_approval(self):
        failures = ab.evaluate_owner_reviews(
            REGISTRY["domains"], [], "someone-else", HEAD,
            touched_files=["src/supra/suprares/schema.ts"],
            extra_sensitive={"investment": ["src/supra/suprares/schema.ts"]},
        )
        self.assertEqual(len(failures), 1)
        self.assertIn("sensitive domain investment", failures[0])

    def test_no_pr_context_skips(self):
        failures = ab.check(
            ctx(["src/supra/supraexp/panel.tsx"], pr_number=None),
            registry=REGISTRY, reviews=[],
        )
        self.assertEqual(failures, [])

    def test_merge_group_skips_reviews_leg(self):
        os.environ["GITHUB_EVENT_NAME"] = "merge_group"
        try:
            failures = ab.check(
                ctx(["docs/agentic-org/platforms.md"]),
                registry=REGISTRY, reviews=[],
            )
        finally:
            del os.environ["GITHUB_EVENT_NAME"]
        self.assertEqual(failures, [])

    def test_fetch_failure_fails_closed(self):
        os.environ["PR_REVIEWS_JSON"] = "not json"
        try:
            failures = ab.check(
                ctx(["src/supra/suprasec/x.ts"]), registry=REGISTRY
            )
        finally:
            del os.environ["PR_REVIEWS_JSON"]
        self.assertEqual(len(failures), 1)
        self.assertIn("fail closed", failures[0])

    def test_env_override_reviews(self):
        import json
        os.environ["PR_REVIEWS_JSON"] = json.dumps([review("bdhmrs73")])
        try:
            failures = ab.check(
                ctx(["src/supra/suprasec/x.ts"]), registry=REGISTRY
            )
        finally:
            del os.environ["PR_REVIEWS_JSON"]
        self.assertEqual(failures, [])


if __name__ == "__main__":
    unittest.main()
