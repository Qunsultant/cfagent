"""Closed-unmerged reconciliation sweep (mode=sweep).

Backstop for the event-driven watchdog: rechecks every PR closed
unmerged inside the policy window with the one shared verdict core
(workflow_watchdog.evaluate_closure) and reopens unproven closures
via the shared remediation. No label bypasses (policy
enforcement.label_bypasses is empty): a `work-harvested` label is a
claim, the disposition/successor/zero-diff verdict decides.
Parameters (window/max/page) come from config/ci/pr-closure.json
enforcement.sweep, overridable per run; cadence is
config/watchdogs.json closed-pr-sweep.cadenceMinutes.
"""
from __future__ import annotations

import datetime
import json
from dataclasses import dataclass

from pr_closure.workflow_common import enforcement
from pr_closure.workflow_watchdog import (
    ClosureVerdict,
    WatchdogArgs,
    evaluate_closure,
    reopen_unproven,
)
from shared.gh import gh_api
from shared.logging import log


@dataclass(frozen=True)
class SweepArgs:
    repo: str
    window_days: int = 0  # 0 = policy enforcement.sweep.window_days
    dry_run: bool = False


def _closed_prs(repo: str, page_size: int, max_prs: int) -> list:
    prs: list = []
    page = 1
    while len(prs) < max_prs:
        code, out, err = gh_api(
            f"repos/{repo}/pulls?state=closed&per_page={page_size}"
            f"&page={page}&sort=updated&direction=desc")
        if code != 0:
            raise RuntimeError(f"list closed PRs failed: {err.strip()}")
        batch = json.loads(out or "[]")
        if not batch:
            break
        prs.extend(batch)
        page += 1
    return prs[:max_prs]


def run_sweep(args: SweepArgs) -> int:
    policy = enforcement()["sweep"]
    window = args.window_days or int(policy["window_days"])
    cutoff = (datetime.datetime.now(datetime.timezone.utc)
              - datetime.timedelta(days=window))
    checked = reopened = 0
    for pr in _closed_prs(args.repo, int(policy["page_size"]),
                          int(policy["max_prs"])):
        if pr.get("merged_at"):
            continue
        closed = datetime.datetime.fromisoformat(
            str(pr["closed_at"]).replace("Z", "+00:00"))
        if closed < cutoff:
            continue
        head = pr.get("head") or {}
        watch = WatchdogArgs(
            repo=args.repo, pr_number=int(pr["number"]),
            head_sha=str(head.get("sha") or ""),
            head_ref=str(head.get("ref") or ""),
            is_fork=str(bool((head.get("repo") or {}).get("fork"))).lower(),
            pr_title=str(pr.get("title") or ""),
            pr_url=str(pr.get("html_url") or ""))
        checked += 1
        try:
            verdict = evaluate_closure(watch, mode="sweep")
        except Exception as exc:  # fail closed, reason named
            verdict = ClosureVerdict(
                False, [],
                [f"sweep verdict raised {type(exc).__name__}: {exc}"],
                "sweep")
        if verdict.safe:
            continue
        reopened += 1
        log(f"PR #{watch.pr_number}: unproven closure "
            f"({len(verdict.changes)} unmerged files) — "
            f"{'would reopen (dry-run)' if args.dry_run else 'reopening'}")
        if not args.dry_run:
            reopen_unproven(watch, verdict)
    print(f"sweep: checked={checked} reopened={reopened} "
          f"window_days={window} dry_run={args.dry_run}")
    return 0
