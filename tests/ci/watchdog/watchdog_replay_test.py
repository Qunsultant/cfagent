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
from watchdog.targets.closed_pr import sweep_candidates  # noqa: E402
from watchdog.targets.deletion import deletion_issue  # noqa: E402
from watchdog.targets.run_failures import (  # noqa: E402
    already_filed, failed_runs)
from watchdog.targets.security import alert_issue, filed_markers  # noqa: E402
from watchdog.targets.stale import stale_verdict  # noqa: E402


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

    def test_closed_pr_candidates(self):
        now = datetime.datetime(2025, 6, 15,
                                tzinfo=datetime.timezone.utc)
        prs = [
            {"number": 1, "mergedAt": None,
             "closedAt": "2025-06-14T00:00:00Z", "labels": []},
            {"number": 2, "mergedAt": "2025-06-14T00:00:00Z",
             "closedAt": "2025-06-14T00:00:00Z", "labels": []},
            {"number": 3, "mergedAt": None,
             "closedAt": "2025-05-01T00:00:00Z", "labels": []},
            {"number": 4, "mergedAt": None,
             "closedAt": "2025-06-14T00:00:00Z",
             "labels": [{"name": "work-harvested"}]},
        ]
        self.assertEqual(
            [p["number"] for p in sweep_candidates(prs, 14, now)], [1])


if __name__ == "__main__":
    unittest.main()
