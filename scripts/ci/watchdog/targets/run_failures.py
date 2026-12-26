"""run-failures target: file [QA self-heal] issues for failed runs.

Behavior-identical extraction of the watchdog.yml github-script step
(#7712): same window, dedupe key (run URL + attempt), labels, body,
and best-effort OTEL alert POST (#5083).
"""
from __future__ import annotations

import json
import os
import re
import time
import urllib.request
from typing import Any, Dict, List, Optional

from shared.logging import log
from watchdog.gate import parse_epoch
from watchdog.targets.common import create_issue, paginate_key

ATTEMPT_RE = re.compile(r"\*\*Run attempt:\*\*\s*(\d+)")


def failed_runs(runs: List[Dict[str, Any]], window_minutes: float,
                self_name: str, default_branch: str,
                now: Optional[float] = None) -> List[Dict[str, Any]]:
    """Pure sweep verdict (replay-fixture tested)."""
    cutoff = (now if now is not None else time.time()) \
        - window_minutes * 60
    selected = []
    for run in runs:
        stamp = run.get("updated_at") or run.get("run_started_at") \
            or run.get("created_at")
        if parse_epoch(stamp) <= cutoff or run.get("name") == self_name:
            continue
        if run.get("conclusion") == "startup_failure" or (
                run.get("conclusion") in ("failure", "timed_out")
                and run.get("head_branch") == default_branch):
            selected.append(run)
    return selected


def already_filed(issues: List[Dict[str, Any]], run_url: str,
                  attempt: int) -> bool:
    for issue in issues:
        body = issue.get("body") or ""
        if run_url not in body:
            continue
        match = ATTEMPT_RE.search(body)
        if (int(match.group(1)) if match else 1) == attempt:
            return True
    return False


def _failed_steps(repo: str, run_id: int) -> str:
    try:
        jobs = paginate_key(
            f"repos/{repo}/actions/runs/{run_id}/jobs"
            "?filter=latest&per_page=100", "jobs")
    except RuntimeError as exc:
        log(f"Could not list jobs for run {run_id}: {exc}")
        return ""
    bad = [f"{job['name']} :: {step['name']}"
           for job in jobs for step in job.get("steps") or []
           if step.get("conclusion") == "failure"]
    if not bad:
        return ""
    return "\n**Failed steps:**\n" + "\n".join(f"- {s}" for s in bad) + "\n"


def _otel_alert(repo: str, run: Dict[str, Any], run_url: str,
                issue_number: int) -> None:
    token = os.environ.get("OTEL_INGEST_TOKEN", "")
    if not token:
        log("OTEL_INGEST_TOKEN not set; skipping the CI failure alert.")
        return
    try:
        request = urllib.request.Request(
            "https://agent.openaimp.com/api/otel/v1/alerts",
            data=json.dumps({
                "source": "ci-failure", "workflow": run["name"],
                "runId": str(run["id"]), "runUrl": run_url,
                "conclusion": run["conclusion"],
                "headBranch": run["head_branch"],
            }).encode(),
            headers={"Content-Type": "application/json",
                     "Authorization": f"Bearer {token}"},
            method="POST")
        with urllib.request.urlopen(request) as response:
            log(f"CI failure alert POST: {response.status}")
    except Exception as exc:  # best-effort; the issue is the record
        log(f"CI failure alert POST failed (best-effort, "
            f"issue #{issue_number} stands): {exc}")


def run(repo: str, target: Dict[str, Any]) -> int:
    from watchdog.targets.common import gh_json, open_self_heal_issues

    self_name = os.environ.get("WORKFLOW_NAME", "Watchdog") \
        if target.get("excludeSelf") else ""
    default_branch = gh_json([f"api", f"repos/{repo}"])["default_branch"]
    flat = paginate_key(
        f"repos/{repo}/actions/runs?per_page=50&status=completed",
        "workflow_runs")
    failed = failed_runs(flat, target["windowMinutes"], self_name,
                         default_branch)
    if not failed:
        log("No failed workflow runs in the window.")
        return 0
    open_issues = open_self_heal_issues(repo)
    for run in failed:
        run_url = f"https://github.com/{repo}/actions/runs/{run['id']}"
        attempt = run.get("run_attempt") or 1
        if already_filed(open_issues, run_url, attempt):
            log(f"Already filed for run {run['id']}, attempt {attempt} "
                f"({run['name']})")
            continue
        body = "\n".join([
            "## Workflow Failure Watch", "",
            f"**Workflow:** {run['name']}",
            f"**Commit:** {run['head_sha']}",
            f"**Branch:** {run['head_branch']}",
            f"**Run:** {run_url}",
            f"**Run attempt:** {attempt}",
            f"**Conclusion:** {run['conclusion']}",
            _failed_steps(repo, run["id"]),
            "This issue was auto-filed by the Workflow Failure Watch, "
            "which sweeps",
            "every workflow (CI, Deploy, and any future workflows) — "
            "not just CI.",
            "The Muse fixer poller will claim and fix this if "
            "Copilot doesn't.",
        ])
        issue = create_issue(
            repo, f"[QA self-heal] {run['name']} failure on "
                  f"{run['head_sha'][:8]}", body, target["labels"])
        log(f"Created issue #{issue['number']} for run {run['id']} "
            f"({run['name']})")
        if target.get("otelAlert"):
            _otel_alert(repo, run, run_url, issue["number"])
    return 0
