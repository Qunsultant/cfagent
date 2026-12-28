"""Replay tests for scripts/supraops/verify/policy_gate/ (#8758 slice 3).

Run: python3 -m unittest tests.ci.policy_gate.policy_gate_replay_test
or directly: python3 tests/ci/policy_gate/policy_gate_replay_test.py
Each fixture scenario builds a throwaway git repo and asserts the
failure-prefix sequence recorded from the pre-split monolith.
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT))
from scripts.supraops.verify.policy_gate.registry import evaluate_policy  # noqa: E402

FIXTURES = json.loads(
    (Path(__file__).parent / "fixtures" / "scenarios.json").read_text(encoding="utf-8")
)


def git(cwd, *args):
    subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True, text=True)


class PolicyGateReplayTest(unittest.TestCase):
    def test_scenarios(self):
        with tempfile.TemporaryDirectory() as tmp:
            git(tmp, "init", "-q", "-b", "main")
            git(tmp, "config", "user.email", "t@t")
            git(tmp, "config", "user.name", "t")
            Path(tmp, "docs").mkdir()
            Path(tmp, "CHANGELOG.md").write_text("# C\n\n## [Unreleased]\n\n## [1.0.0]\n")
            Path(tmp, "docs/a.md").write_text("a\n")
            Path(tmp, "keep.ts").write_text("export const x = 1;\n")
            # (t) reads config/root-layout.json from base/head trees.
            Path(tmp, "config").mkdir()
            Path(tmp, "config/root-layout.json").write_text(
                (ROOT / "config/root-layout.json").read_text(encoding="utf-8")
            )
            git(tmp, "add", "-A")
            git(tmp, "commit", "-qm", "base")
            base = subprocess.run(
                ["git", "rev-parse", "HEAD"], cwd=tmp, capture_output=True, text=True
            ).stdout.strip()
            cwd = os.getcwd()
            os.chdir(tmp)
            try:
                for scenario in FIXTURES["scenarios"]:
                    with self.subTest(scenario=scenario["name"]):
                        git(tmp, "checkout", "-q", "-B", "work", base)
                        for path, content in scenario["files"].items():
                            target = Path(tmp, path)
                            target.parent.mkdir(parents=True, exist_ok=True)
                            target.write_text(content)
                        for path in scenario.get("delete", []):
                            Path(tmp, path).unlink()
                        git(tmp, "add", "-A")
                        git(tmp, "commit", "-qm", scenario["name"])
                        head = subprocess.run(
                            ["git", "rev-parse", "HEAD"],
                            cwd=tmp, capture_output=True, text=True,
                        ).stdout.strip()
                        body = scenario["body"]
                        if body == "GOOD":
                            body = FIXTURES["good_body"]
                        failures = evaluate_policy(
                            base=base,
                            head=head,
                            title=scenario.get("title", "feat: x"),
                            body=body,
                            labels=scenario["labels"],
                        )
                        prefixes = [f.split(")")[0] + ")" for f in failures]
                        self.assertEqual(prefixes, scenario["expected_prefixes"], failures)
            finally:
                os.chdir(cwd)


if __name__ == "__main__":
    unittest.main()
