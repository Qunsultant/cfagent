"""Replay fixtures for watchdog verdicts (#8758 slice 2).

Run: python3 -m unittest tests.ci.watchdog.watchdog_replay_test
or directly: python3 tests/ci/watchdog/watchdog_replay_test.py
"""
import datetime
import json
import os
import sys
import unittest

ROOT = os.path.join(os.path.dirname(__file__), "..", "..", "..")
sys.path.insert(0, os.path.join(ROOT, "scripts", "ci"))
FIXTURES = os.path.join(os.path.dirname(__file__), "fixtures")

from watchdog.gate import is_due, validate_config  # noqa: E402
from watchdog.targets.audit import audit_issue, existing_issue  # noqa: E402
from watchdog.targets import closed_pr  # noqa: E402
from watchdog.targets.deletion import deletion_issue  # noqa: E402
from watchdog.targets.run_failures import (  # noqa: E402
    already_filed, failed_runs)
from watchdog.targets.security import alert_issue, filed_markers  # noqa: E402
from watchdog.targets.stale import stale_verdict  # noqa: E402
from pr_closure.generated_source import generated_only_changes  # noqa: E402


def fixture(name):
    with open(os.path.join(FIXTURES, name), encoding="utf-8") as handle:
        return json.load(handle)


class GateReplay(unittest.TestCase):
    def test_cadence_verdicts(self):
        for case in fixture("gate.json"):
            self.assertEqual(
                is_due(case["target"], case["event"], case["input"],
                       case["last"], case["now"]), case["due"], case)

    def test_config_validates(self):
        with open(os.path.join(ROOT, "config/ci/watchdog.json"),
                  encoding="utf-8") as handle:
            config = validate_config(json.load(handle))
        self.assertEqual([t["id"] for t in config["targets"]],
                         ["workflow-failures", "codeql-stale",
                          "security-alerts", "dependency-audit",
                          "closed-pr-sweep"])
        sweep = [t for t in config["targets"]
                 if t["id"] == "closed-pr-sweep"][0]
        self.assertEqual(sweep["cadenceMinutes"], 60)


class TargetReplay(unittest.TestCase):
    def test_run_failures(self):
        data = fixture("run-failures.json")
        selected = failed_runs(data["runs"], 20, "Watchdog", "main",
                               now=data["now"])
        self.assertEqual([r["id"] for r in selected], data["expected"])
        issues = [{"body": "run https://x/runs/1 **Run attempt:** 2"}]
        self.assertTrue(already_filed(issues, "https://x/runs/1", 2))
        self.assertFalse(already_filed(issues, "https://x/runs/1", 1))
        legacy = [{"body": "https://x/runs/9"}]
        self.assertTrue(already_filed(legacy, "https://x/runs/9", 1))

    def test_stale(self):
        target = {"check": "CodeQL",
                  "prerequisiteCheck": "Analyze (javascript-typescript)",
                  "staleAfterSeconds": 900}
        runs = [{"name": "CodeQL", "status": "queued",
                 "started_at": "2025-06-15T14:50:00Z"},
                {"name": "Analyze (javascript-typescript)",
                 "status": "completed", "conclusion": "success"}]
        now = datetime.datetime(2025, 6, 15, 15, 6, 40,
                                tzinfo=datetime.timezone.utc).timestamp()
        self.assertEqual(stale_verdict(runs, target, now), 1000)
        runs[1]["conclusion"] = "failure"
        self.assertIsNone(stale_verdict(runs, target, now))

    def test_security(self):
        rendered = alert_issue("code-scanning", {
            "number": 7, "html_url": "https://x/7", "state": "open",
            "rule": {"id": "js/x", "name": "X", "severity": "high"},
            "most_recent_instance": {"location": {
                "path": "src/a.ts", "start_line": 3}}})
        self.assertIn("<!-- secops-alert:code-scanning:7 -->",
                      rendered["body"])
        self.assertEqual(
            rendered["title"],
            "[SecOps self-heal] code-scanning: X in src/a.ts")
        markers = filed_markers([{"number": 9, "body": rendered["body"]}])
        self.assertEqual(markers, {"code-scanning:7": 9})

    def test_audit_and_deletion(self):
        target = {"id": "dependency-audit",
                  "command": "npm audit --audit-level=high"}
        rendered = audit_issue(target, 1, "abcdef123456", "x" * 5000)
        self.assertIn("truncated", rendered["body"])
        self.assertEqual(existing_issue(
            [{"number": 4, "body": rendered["body"]}],
            rendered["marker"]), 4)
        deletion = deletion_issue("abcdef123456", ["a.ts", "b.ts"])
        self.assertEqual(deletion["title"],
                         "[watchdog] File deletion(s) on main: abcdef1")
        self.assertIn("<!-- deletion-watchdog-sha:abcdef123456 -->",
                      deletion["body"])

    def test_generated_only_changes_accepts_diff_dicts(self):
        # check_unmerged_diff returns {"status","path"} dicts; the
        # sweep verdict crashed with AttributeError on dict.startswith
        # and reopened harvest-proven closures (#9026/#8887/#8775/
        # #8771/#8770, 2026-12-29).
        self.assertFalse(generated_only_changes(
            [{"status": "M", "path": "scripts/ci/example.py"}]))
        self.assertFalse(generated_only_changes([]))
        self.assertFalse(generated_only_changes([{"status": "M"}]))

    def test_closed_pr_delegates_to_verdict_core(self):
        # No label bypass / old candidate verdict: the target delegates
        # to pr_closure.workflow_sweep.run_sweep with window + dry_run.
        import pr_closure.workflow_sweep as sweep_module

        seen = {}

        def fake_run_sweep(args):
            seen["args"] = args
            return 7

        original = sweep_module.run_sweep
        sweep_module.run_sweep = fake_run_sweep
        try:
            result = closed_pr.run(
                "Qunsultant/cfagent", {"windowDays": 14}, dry_run=True)
        finally:
            sweep_module.run_sweep = original
        self.assertEqual(result, 7)
        self.assertEqual(seen["args"].repo, "Qunsultant/cfagent")
        self.assertEqual(seen["args"].window_days, 14)
        self.assertTrue(seen["args"].dry_run)

if __name__ == "__main__":
    unittest.main()
