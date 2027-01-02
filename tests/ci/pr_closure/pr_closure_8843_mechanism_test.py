"""Planted mechanism contract tests for pr-closure (#8843).

Honest planted suite (no generator exists for pr-closure
contracts; naming debt for the pre-existing mirrored .generated
suites is tracked under generation programme #8116). Converts the
assertions of the hand-authored mechanism contract and harvests
the retired manual deploy-stamp test (#6216), archived
path-mirrored at
archive/tests/deploy_workflow_stamp_version_6216.test.deprecated.ts.

Run: python3 tests/ci/pr_closure/pr_closure_8843_mechanism_test.py
Wired into CI via config/full-verification.json ci-planted step.
"""
import json
import os
import unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))


def read(path):
    with open(os.path.join(ROOT, path), encoding="utf-8") as handle:
        return handle.read()


def read_json(path):
    return json.loads(read(path))


class PlantedSuitesWiredTest(unittest.TestCase):
    def test_planted_suites_run_in_ci_planted(self):
        cfg = read_json("config/full-verification.json")
        step = [s for s in cfg["steps"] if s["id"] == "ci-planted"]
        self.assertEqual(len(step), 1)
        self.assertTrue(step[0]["required"])
        command = " ".join(step[0]["command"])
        for suite in [
            "pr_closure_generated_test.py",
            "pr_closure_8843_differential_test.py",
            "pr_closure_8843_completion_test.py",
            "pr_closure_8843_discovery_test.py",
            "pr_closure_8843_bundle_test.py",
            "pr_closure_8843_classify_test.py",
            "pr_closure_8843_proof_test.py",
            "pr_closure_8843_mechanism_test.py",
            "pr_closure_8843_acceptance_test.py",
            "watchdog_replay_test.py",
        ]:
            self.assertIn(suite, command)
            exists = (
                os.path.exists(os.path.join(
                    ROOT, "tests/ci/pr_closure", suite))
                or os.path.exists(os.path.join(
                    ROOT, "tests/ci/watchdog", suite)))
            self.assertTrue(exists, suite)


class PolicyConfigTest(unittest.TestCase):
    def test_staged_installation_targets_config_declared(self):
        policy = read_json("config/ci/pr-closure.json")
        self.assertIn("absorbed-by-installation",
                      policy["absorption_kinds"])
        self.assertEqual(
            policy["staged_installations"]["tmp/*docker*.yml"],
            ".github/workflows/ci.yml")
        self.assertEqual(
            policy["staged_installations"]["tmp/*quality-gates*.json"],
            "config/ci/quality-gates.json")
        self.assertIn(r"^\.github/workflows/",
                      policy["sensitive_path_pattern"])
        self.assertEqual(policy["closure"]["approval"], "none")
        self.assertTrue(policy["closure"]["self_close_on_pass"])

    def test_fetch_timeout_and_module_bound_externalized(self):
        policy = read_json("config/ci/pr-closure.json")
        self.assertIsInstance(policy["fetch_timeout_seconds"], int)
        self.assertGreater(policy["fetch_timeout_seconds"], 0)
        self.assertIsInstance(policy["module_line_bound"], int)
        self.assertGreater(policy["module_line_bound"], 0)
        module_dir = os.path.join(ROOT, "scripts/ci/pr_closure")
        for name in os.listdir(module_dir):
            if not name.endswith(".py"):
                continue
            with open(os.path.join(module_dir, name),
                      encoding="utf-8") as handle:
                text = handle.read()
            self.assertNotIn("timeout=120", text, name)
            self.assertLessEqual(
                len(text.splitlines()), policy["module_line_bound"],
                name)


class TemplateAndArchiveTest(unittest.TestCase):
    def test_template_declares_joint_successors(self):
        lines = read(".github/pull_request_template.md").splitlines()
        index = [i for i, line in enumerate(lines)
                 if line.startswith("Supersedes:")]
        self.assertTrue(index)
        self.assertEqual(lines[index[0] + 1], "Joint-Successors:")

    def test_no_fake_generated_mechanism_contract(self):
        fake = os.path.join(
            ROOT, "tests/supra/supraops/component",
            "pr-closure-mechanism.generated.contract.small.i2.test.ts")
        self.assertFalse(os.path.exists(fake))

    def test_retired_manual_test_archived_path_mirrored(self):
        archived = read(
            "archive/tests/"
            "deploy_workflow_stamp_version_6216.test.deprecated.ts")
        self.assertIn("superseded-by:", archived)
        self.assertIn("Harvested:", archived)
        self.assertIn("Residue:", archived)
        self.assertFalse(os.path.exists(os.path.join(
            ROOT, "tests/deploy_workflow_stamp_version_6216.test.ts")))


class DeployStampHarvestedTest(unittest.TestCase):
    """Harvested #6216 assertions, preserved from the retired test."""

    @classmethod
    def setUpClass(cls):
        cls.workflow = read(".github/workflows/deploy.yml")
        cls.wrangler = read("wrangler.jsonc")
        cls.worker = read("scripts/ci/deploy/worker.mjs")
        cls.policy = read_json("config/ci/deploy.json")

    def test_stamp_step_present(self):
        self.assertIn("Stamp deploy version into wrangler.jsonc",
                      self.workflow)

    def test_stamps_validated_sha(self):
        self.assertIn(
            "DEPLOY_SHA: ${{ needs.load-environment.outputs.deploy_sha }}",
            self.workflow)
        self.assertIn("node scripts/ci/deploy/worker.mjs stamp",
                      self.workflow)

    def test_placeholder_replaced_with_sha(self):
        self.assertEqual(
            self.policy["worker"]["deployVersionPlaceholder"],
            "<DEPLOY_VERSION>")
        self.assertIn("stampDeployVersion", self.worker)

    def test_fails_closed_when_stamp_does_not_land(self):
        self.assertIn("Failed to resolve the deployed commit SHA",
                      self.worker)
        self.assertIn(
            "CF_DEPLOY_VERSION was not stamped into wrangler.jsonc",
            self.worker)
        self.assertGreaterEqual(self.worker.count("return 1"), 2)

    def test_stamp_before_upload(self):
        stamp_at = self.workflow.index(
            "Stamp deploy version into wrangler.jsonc")
        deploy_at = self.workflow.index("- name: Deploy Worker")
        self.assertLess(stamp_at, deploy_at)

    def test_wrangler_placeholder(self):
        self.assertIn('"CF_DEPLOY_VERSION": "<DEPLOY_VERSION>"',
                      self.wrangler)



class DeploySecretHarvestedTest(unittest.TestCase):
    """Harvested #590 secret-sync assertions from retired manual test."""

    @classmethod
    def setUpClass(cls):
        cls.workflow = read(".github/workflows/deploy.yml")
        cls.helper = read("scripts/ci/deploy/secrets.mjs")
        cls.policy = read_json("config/ci/deploy.json")

    def test_no_inline_wrapper_steps_call_shared_module(self):
        self.assertNotIn("put_secret", self.workflow)
        self.assertNotIn("require_secret", self.workflow)
        self.assertEqual(self.workflow.count("secrets.mjs --group"), 7)

    def test_secret_job_non_blocking_after_deploy(self):
        self.assertIn("continue-on-error: true", self.workflow)
        self.assertIn("needs: [load-environment, deploy]", self.workflow)

    def test_retry_and_empty_refusal(self):
        self.assertIn('"wrangler", "secret", "put", name', self.helper)
        self.assertIn("attempt * backoffSecondsPerAttempt", self.helper)
        self.assertIn("refusing to push an empty secret", self.helper)
        self.assertIn("not configured (skipped)", self.helper)

    def test_policy_groups_present(self):
        groups = self.policy["secrets"]["groups"]
        self.assertIn("threads", groups)
        self.assertIn("alpaca", groups)
        self.assertTrue(all(e["required"] for e in groups["alpaca"]))


class AutomaticTriggerTest(unittest.TestCase):
    """No manual dispatch: declaration + merge + sweep trigger."""

    def test_pr_closed_triggers_are_automatic_only(self):
        yml = read(".github/workflows/pr-closed.yml")
        self.assertIn("issue_comment:", yml)
        self.assertIn("reconcile-superseded", yml)
        self.assertNotIn("workflow_dispatch", yml)
        self.assertIn("closed", yml)
        self.assertIn("merged == true", yml)

    def test_sweep_superseded_open_config_externalized(self):
        policy = read_json("config/ci/pr-closure.json")
        sweep = policy["enforcement"]["sweep"]["superseded_open"]
        self.assertIn("Joint-Successors", sweep["search_terms"])
        self.assertGreater(sweep["max_candidates"], 0)
        self.assertEqual(policy["closure"]["approval"], "none")
        self.assertTrue(policy["closure"]["self_close_on_pass"])


if __name__ == "__main__":
    unittest.main()
