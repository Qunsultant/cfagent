"""stale-check target: re-trigger/escalate a stuck CodeQL check.

Behavior-identical extraction of the watchdog.yml Bash step (#6981
class): same marker, PR comment, escalation issue, re-trigger cap.
"""
from __future__ import annotations

import time
from typing import Any, Dict, List, Optional

from shared.gh import run_gh
from shared.logging import log, warn
from watchdog.gate import parse_epoch
from watchdog.targets.common import gh_json, paginate_key

MARKER = "CodeQL stale-check watchdog"


def stale_verdict(check_runs: List[Dict[str, Any]], target: Dict[str, Any],
                  now: Optional[float] = None) -> Optional[int]:
    """Queued seconds when the check is stale, else None (replay)."""
    check = next((r for r in check_runs
                  if r.get("name") == target["check"]), None)
    if not check or check.get("status") != "queued":
        return None
    prereq_done = any(
        r.get("name") == target["prerequisiteCheck"]
        and r.get("status") == "completed"
        and r.get("conclusion") == "success" for r in check_runs)
    if not prereq_done or not check.get("started_at"):
        return None
    queued_for = int((now if now is not None else time.time())
                     - parse_epoch(check["started_at"]))
    return queued_for if queued_for >= target["staleAfterSeconds"] else None


def _escalate(repo: str, pr: Dict[str, Any], target: Dict[str, Any],
              queued_for: int) -> None:
    number, head_sha, branch = pr["number"], pr["headRefOid"], \
        pr["headRefName"]
    check, prereq = target["check"], target["prerequisiteCheck"]
    log(f"PR #{number}: already re-triggered for {head_sha} and still "
        "queued — escalating.")
    run_gh(["pr", "comment", str(number), "--repo", repo, "--body",
            f"## {MARKER}\n\nThe \"{check}\" check is still QUEUED on "
            f"`{head_sha}` after a re-trigger. The code-scanning backend "
            "has not processed this head's SARIF. This is a backend "
            "stall, not a retry problem — it needs a human (or GitHub) "
            "to look at the code-scanning backend, not another "
            f"re-trigger.\n\n- PR: #{number}\n- Head: `{head_sha}`\n"
            f"- {prereq}: success\n- {check}: QUEUED for {queued_for}s"])
    run_gh(["issue", "create", "--repo", repo,
            "--title", f"[watchdog] CodeQL check stuck QUEUED on PR "
                       f"#{number}",
            "--body",
            f"The GitHub code-scanning backend's \"{check}\" check has "
            f"been QUEUED for {queued_for}s on PR #{number} (head "
            f"`{head_sha}`) while \"{prereq}\" completed with success. "
            f"The watchdog already re-triggered "
            f"{target['retriggerWorkflow']} once for this head and the "
            "check is still queued.\n\nThis is the #6981 class of "
            "failure (backend-owned check, no timeout, vetoes the queue "
            "under ALLGREEN). It needs a human to investigate the "
            "code-scanning backend (or GitHub support), not another "
            f"re-trigger.\n\n- PR: #{number}\n- Head: `{head_sha}`\n"
            f"- Branch: `{branch}`"])


def run(repo: str, target: Dict[str, Any]) -> int:
    repo_name = repo.split("/")[-1]
    prs = gh_json(["pr", "list", "--repo", repo, "--state", "open",
                   "--limit", "100", "--json",
                   "number,headRefName,headRepository,headRefOid"])
    log(f"Watchdog: {len(prs)} open PR(s).")
    for pr in prs:
        number, branch = pr["number"], pr["headRefName"]
        head_repo = (pr.get("headRepository") or {}).get("name", "")
        head_sha = pr.get("headRefOid") or ""
        if head_repo != repo_name:
            log(f"PR #{number} is from a fork ({head_repo}) — skipping "
                "(cannot dispatch there).")
            continue
        if not head_sha:
            continue
        try:
            check_runs = paginate_key(
                f"repos/{repo}/commits/{head_sha}/check-runs"
                "?per_page=50", "check_runs")
        except RuntimeError:
            check_runs = []
        queued_for = stale_verdict(check_runs, target)
        if queued_for is None:
            continue
        log(f"PR #{number}: {target['check']} QUEUED for {queued_for}s "
            f"while {target['prerequisiteCheck']} succeeded on "
            f"{head_sha} — stale.")
        comments = gh_json(["api", f"repos/{repo}/issues/{number}"
                            "/comments?per_page=100"])
        prior = sum(1 for c in comments
                    if MARKER in (c.get("body") or "")
                    and head_sha in (c.get("body") or ""))
        if prior >= target["maxRetriggers"]:
            _escalate(repo, pr, target, queued_for)
            continue
        log(f"PR #{number}: re-triggering {target['retriggerWorkflow']} "
            f"on branch '{branch}'.")
        code, _, _ = run_gh(["workflow", "run",
                             target["retriggerWorkflow"],
                             "--repo", repo, "--ref", branch])
        if code == 0:
            run_gh(["pr", "comment", str(number), "--repo", repo,
                    "--body",
                    f"## {MARKER}\n\nThe \"{target['check']}\" check was "
                    f"QUEUED for {queued_for}s on `{head_sha}` while "
                    f"\"{target['prerequisiteCheck']}\" had already "
                    "succeeded — a stale backend check (the #6981 "
                    f"class). I re-triggered "
                    f"{target['retriggerWorkflow']} on `{branch}`. If "
                    "the check is still queued on the next sweep, I "
                    "will escalate with an issue."])
        else:
            warn(f"Could not dispatch {target['retriggerWorkflow']} "
                 f"for PR #{number} on branch '{branch}'.")
    log("Watchdog sweep complete.")
    return 0
