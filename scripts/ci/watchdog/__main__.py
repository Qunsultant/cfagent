"""Watchdog entrypoint (#8758 slice 2): gate, then dispatch by kind.

Thin watchdog.yml calls this once per job with typed env/args; no
decision logic lives in YAML. Deletion watch is push-triggered and
not a config/cadence target.
"""
from __future__ import annotations

import argparse
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from watchdog.gate import evaluate_gate  # noqa: E402
from watchdog.targets import audit, closed_pr, deletion  # noqa: E402
from watchdog.targets import run_failures, security, stale  # noqa: E402

RUNNERS = {
    "run-failures": run_failures.run,
    "stale-check": stale.run,
    "security-alerts": security.run,
    "command": audit.run,
    "closed-pr-sweep": closed_pr.run,
}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--target-id", default="")
    parser.add_argument("--job-name", default="")
    parser.add_argument("--before", default="")
    parser.add_argument("--sha", default="")
    args = parser.parse_args()
    repo = os.environ["GITHUB_REPOSITORY"]
    if args.target_id == "deletions":
        return deletion.run(repo, args.before, args.sha)
    gate = evaluate_gate(repo, args.target_id, args.job_name)
    if not gate["due"]:
        return 0
    return RUNNERS[gate["target"]["kind"]](repo, gate["target"])


if __name__ == "__main__":
    sys.exit(main())
