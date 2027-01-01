"""Reconciliation sweep (mode=sweep): closed-unmerged + declared-open.

Backstop for the event-driven watchdog: rechecks every PR closed
unmerged inside the policy window with the one shared verdict core
(workflow_watchdog.evaluate_closure, which resolves the successor
set through the one shared resolve_successor_resolution used by
close/watchdog/preview/sweep, J1 #8843) and reopens unproven closures
via the shared remediation. No label bypasses (policy
enforcement.label_bypasses is empty): a `work-harvested` label is a
claim, the disposition/successor/zero-diff verdict decides.
Parameters (window/max/page) come from config/ci/pr-closure.json
enforcement.sweep, overridable per run; cadence is
config/ci/watchdog.json closed-pr-sweep.cadenceMinutes.
"""
from __future__ import annotations

import datetime
import json
from dataclasses import dataclass

from pr_closure.workflow_close import strip_superseded_from_successor, superseded_label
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


def _mislabelled_successors(args: SweepArgs) -> list:
    """Open successors wrongly carrying the predecessor-only label."""
    from urllib.parse import quote
    label = quote(superseded_label(), safe="")
    code, out, err = gh_api(
        f"repos/{args.repo}/issues?state=open&labels={label}"
        f"&per_page={int(enforcement()['sweep']['page_size'])}")
    if code != 0:
        raise RuntimeError(f"list labelled PRs failed: {err.strip()}")
    found = []
    for item in json.loads(out or "[]"):
        if "pull_request" not in item:
            continue
        number = int(item["number"])
        body = str(item.get("body") or "")
        if args.dry_run:
            from pr_closure.parsers import (
                parse_joint_successors,
                parse_supersedes,
            )
            if parse_supersedes(body) or parse_joint_successors(body):
                found.append(number)
        elif strip_superseded_from_successor(args.repo, number, body):
            found.append(number)
    if found:
        log(f"Mislabelled successor PRs (superseded label removed/"
            f"reported): {found}")
    return found


def _successor_chains(args: SweepArgs) -> list:
    """Chains >1 open successor: reconform same PR, do not chain.

    A chain is an open PR declaring Supersedes #<old> where <old>
    is itself an open PR declaring Supersedes. One survivor per
    issue; sweep reports every chain by number.
    """
    from pr_closure.parsers import parse_joint_successors, parse_supersedes
    code, out, err = gh_api(
        f"repos/{args.repo}/pulls?state=open"
        f"&per_page={int(enforcement()['sweep']['page_size'])}")
    if code != 0:
        raise RuntimeError(f"list open PRs failed: {err.strip()}")
    declaring = {}
    joint_only = {}
    for pr in json.loads(out or "[]"):
        body = str(pr.get("body") or "")
        declared = parse_supersedes(body)
        if declared:
            declaring[int(pr["number"])] = declared
        elif parse_joint_successors(body):
            # Joint-only successor (J2): still a successor claim.
            joint_only[int(pr["number"])] = parse_joint_successors(body)
    chains = [[n, old] for n, olds in declaring.items()
              for old in olds if old in declaring]
    chains += [[n, member] for n, members in joint_only.items()
               for member in members
               if member in declaring and member != n]
    if chains:
        log(f"Successor chains >1 (reconform same PR, one survivor "
            f"per issue): {chains}")
    return chains


def superseded_open_candidates(args: SweepArgs) -> list:
    """Declared superseded-open PRs the sweep reconciles itself.

    Candidates: open PRs found by declaration search (comment or
    body), carrying the superseded label, or declaring a successor
    set in their body. A PR declaring `Supersedes #<old>` is a
    successor, never a candidate. Terms/cap externalized in
    config/ci/pr-closure.json enforcement.sweep.superseded_open.
    """
    from urllib.parse import quote

    from pr_closure.parsers import (
        parse_joint_successors, parse_successor_refs, parse_supersedes,
    )
    cfg = enforcement()["sweep"]["superseded_open"]
    page_size = int(enforcement()["sweep"]["page_size"])
    code, out, err = gh_api(
        f"repos/{args.repo}/pulls?state=open&per_page={page_size}")
    if code != 0:
        raise RuntimeError(f"list open PRs failed: {err.strip()}")
    open_prs = {int(pr["number"]): pr for pr in json.loads(out or "[]")}
    found = set()
    for term in cfg["search_terms"]:
        query = quote(f'repo:{args.repo} is:pr is:open "{term}"',
                      safe="")
        code, out, err = gh_api(
            f"search/issues?q={query}&per_page={page_size}")
        if code != 0:
            raise RuntimeError(f"declaration search failed: {err.strip()}")
        for item in json.loads(out or "{}").get("items") or []:
            if "pull_request" in item:
                found.add(int(item["number"]))
    label = superseded_label()
    for number, pr in open_prs.items():
        body = str(pr.get("body") or "")
        labels = {str(l.get("name") or "")
                  for l in pr.get("labels") or []}
        if label in labels or parse_joint_successors(body) \
                or parse_successor_refs(body):
            found.add(number)
    candidates = []
    for number in sorted(found):
        pr = open_prs.get(number)
        if pr is None:
            continue
        if parse_supersedes(str(pr.get("body") or "")):
            continue  # successor claim, never proof-close itself
        candidates.append(number)
    return candidates[: int(cfg["max_candidates"])]


def _reconcile_declared_open(args: SweepArgs) -> dict:
    """Scheduled backstop: declared-open PRs prove/close themselves."""
    from pr_closure.workflow_reconcile import (
        ReconcileArgs, run_reconcile_superseded,
    )
    candidates = superseded_open_candidates(args)
    if candidates:
        log(f"Declared superseded-open candidates: {candidates}")
    run_reconcile_superseded(ReconcileArgs(
        repo=args.repo, old_prs=tuple(candidates),
        dry_run=args.dry_run))
    return {"candidates": candidates}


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
    mislabelled = _mislabelled_successors(args)
    chains = _successor_chains(args)
    declared = _reconcile_declared_open(args)
    print(f"sweep: checked={checked} reopened={reopened} "
          f"mislabelled_successors={mislabelled} chains={chains} "
          f"declared_open={declared['candidates']} "
          f"window_days={window} dry_run={args.dry_run}")
    return 0
