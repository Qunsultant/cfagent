"""Watchdog config + cadence gate (#8758 slice 2).

Extracted behavior-identically from the gate step repeated in every
watchdog.yml job: config is read from the default branch (trusted
config; a PR cannot widen its own watch eligibility), with the
bootstrap fallback to the run's own ref. Cadence is timestamp-based:
due when the target's job last completed at least cadenceMinutes ago.
"""
from __future__ import annotations

import base64
import json
import os
import time
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from shared.gh import gh_api, run_gh
from shared.logging import log, warn

CONFIG_PATH = "config/ci/watchdog.json"
TICK_MINUTES = 15


def validate_config(config: Dict[str, Any]) -> Dict[str, Any]:
    """Schema-validate the watchdog config; fail closed on bad shape."""
    if not isinstance(config, dict) or config.get("version") != 1:
        raise ValueError(f"{CONFIG_PATH}: version must be 1")
    targets = config.get("targets")
    if not isinstance(targets, list) or not targets:
        raise ValueError(f"{CONFIG_PATH}: targets must be a non-empty list")
    for target in targets:
        for field in ("id", "kind"):
            if not isinstance(target.get(field), str) or not target[field]:
                raise ValueError(f"{CONFIG_PATH}: target.{field} required")
        if not isinstance(target.get("cadenceMinutes"), (int, float)):
            raise ValueError(f"{CONFIG_PATH}: target.cadenceMinutes required")
    return config


def _fetch_config(repo: str, ref: Optional[str] = None) -> Optional[str]:
    endpoint = f"repos/{repo}/contents/{CONFIG_PATH}"
    if ref:
        endpoint += f"?ref={ref}"
    code, out, _ = gh_api(endpoint, jq=".content")
    if code != 0 or not out.strip():
        return None
    return base64.b64decode(out).decode("utf-8")


def load_trusted_config(repo: str, sha: str) -> Dict[str, Any]:
    """Default branch first; bootstrap exception reads the run's ref."""
    raw = _fetch_config(repo)
    if raw is None:
        warn(f"{CONFIG_PATH} is not on the default branch yet; "
             f"reading {sha} (bootstrap only).")
        raw = _fetch_config(repo, ref=sha)
        if raw is None:
            raise RuntimeError(f"{CONFIG_PATH} unreadable from {repo}")
    return validate_config(json.loads(raw))


def find_target(config: Dict[str, Any], target_id: str) -> Dict[str, Any]:
    for target in config["targets"]:
        if target["id"] == target_id:
            return target
    raise ValueError(f"Target '{target_id}' not found in {CONFIG_PATH}")


def parse_epoch(stamp: str) -> float:
    return datetime.strptime(stamp, "%Y-%m-%dT%H:%M:%SZ").replace(
        tzinfo=timezone.utc).timestamp()


def last_completed_epoch(repo: str, job_name: str,
                         current_run_id: str) -> Optional[float]:
    """Completed_at of the job's last success/failure run, or None."""
    code, out, _ = gh_api(
        f"repos/{repo}/actions/workflows/watchdog.yml/runs"
        "?per_page=30&status=completed",
        jq=f".workflow_runs[] | select(.id != {current_run_id}) | .id")
    if code != 0:
        return None
    for run_id in out.split():
        code, out, _ = gh_api(
            f"repos/{repo}/actions/runs/{run_id}/jobs?per_page=30",
            jq=(f'.jobs[] | select(.name == "{job_name}" and '
                '(.conclusion == "success" or .conclusion == "failure"))'
                " | .completed_at"))
        lines = [line for line in out.splitlines() if line.strip()]
        if code == 0 and lines:
            return parse_epoch(lines[0].strip())
    return None


def is_due(target: Dict[str, Any], event: str, target_input: str,
           last_epoch: Optional[float], now: Optional[float] = None) -> bool:
    """Pure cadence verdict (replay-fixture tested)."""
    if event == "workflow_dispatch":
        return not target_input or target_input == target["id"]
    if event == "workflow_run":
        return bool(target.get("runOnWorkflowRun", False))
    if event == "schedule":
        cadence = target["cadenceMinutes"]
        if cadence <= TICK_MINUTES or last_epoch is None:
            return True
        return (now if now is not None else time.time()) - last_epoch \
            >= cadence * 60
    return False


def evaluate_gate(repo: str, target_id: str, job_name: str) -> Dict[str, Any]:
    """Load trusted config, evaluate cadence, emit step outputs."""
    config = load_trusted_config(repo, os.environ.get("GITHUB_SHA", ""))
    target = find_target(config, target_id)
    event = os.environ.get("EVENT_NAME", "")
    last = None
    if event == "schedule" and target["cadenceMinutes"] > TICK_MINUTES:
        last = last_completed_epoch(
            repo, job_name, os.environ.get("GITHUB_RUN_ID", "0"))
    due = is_due(target, event, os.environ.get("TARGET_INPUT", ""), last)
    log(f"Watchdog target '{target_id}' "
        f"(cadence {target['cadenceMinutes']}m, event {event}): "
        f"due={'true' if due else 'false'}")
    output = os.environ.get("GITHUB_OUTPUT")
    if output:
        with open(output, "a", encoding="utf-8") as handle:
            handle.write(f"target={json.dumps(target)}\n")
            handle.write(f"due={'true' if due else 'false'}\n")
    return {"target": target, "due": due}
