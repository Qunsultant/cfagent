"""closed-pr-sweep target: reopen unproven closed-unmerged PRs.

Behavior-identical move of scripts/ci/closed_pr_sweep.py (#3437):
same window, work-harvested skip, reopen + label + comment.
Dependency: imports check_unmerged_diff from verify_pr_closure on
main; slice 1 (#8764) moves it to pr_closure.diff — rebase updates
this import, no bridge.
"""
from __future__ import annotations

import datetime
from typing import Any, Dict, List

from shared.gh import run_gh
from shared.git import run_git
from shared.logging import log
from watchdog.targets.common import gh_json


def sweep_candidates(prs: List[Dict[str, Any]], window_days: int,
                     now: datetime.datetime) -> List[Dict[str, Any]]:
    """Pure candidate verdict (replay-fixture tested)."""
    cutoff = now - datetime.timedelta(days=window_days)
    selected = []
    for pr in prs:
        if pr.get("mergedAt"):
            continue
        closed = datetime.datetime.fromisoformat(
            pr["closedAt"].replace("Z", "+00:00"))
        if closed < cutoff:
            continue
        if "work-harvested" in {label["name"]
                                 for label in pr.get("labels") or []}:
            continue
        selected.append(pr)
    return selected


def run(repo: str, target: Dict[str, Any],
        dry_run: bool = False) -> int:
    from verify_pr_closure import check_unmerged_diff

    prs = gh_json(["pr", "list", "--state", "closed", "--limit", "200",
                   "--json", "number,mergedAt,closedAt,labels,title"])
    now = datetime.datetime.now(datetime.timezone.utc)
    reopened = checked = 0
    for pr in sweep_candidates(prs, target["windowDays"], now):
        number = pr["number"]
        checked += 1
        run_git(["fetch", "-q", "origin",
                 f"refs/pull/{number}/head:refs/sweep/{number}"])
        safe, files, _ = check_unmerged_diff(
            f"refs/sweep/{number}", "origin/main", ignore_changelog=True)
        if safe:
            continue
        log(f"PR #{number}: {len(files)} unmerged files vs main — "
            "reopening")
        reopened += 1
        if dry_run:
            continue
        run_gh(["pr", "reopen", str(number)])
        run_gh(["pr", "edit", str(number), "--add-label",
                "unmerged-work-detected"])
        run_gh(["pr", "comment", str(number), "--body",
                "## Anti-work-loss reconciliation sweep\n\nThis PR was "
                f"closed unmerged with {len(files)} file(s) of "
                "unmerged functional diff vs current main, and the "
                "event-driven closure watchdog did not verify it. "
                "Reopened automatically (#3437). Absorb the delta, "
                "harvest it to a follow-up issue and label "
                "`work-harvested`, or merge — do not re-close "
                "unverified."])
    log(f"sweep: checked={checked} reopened={reopened}")
    return 0
