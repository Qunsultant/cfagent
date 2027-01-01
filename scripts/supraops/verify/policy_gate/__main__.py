#!/usr/bin/env python3
"""Policy Gate entrypoint (#8758 slice 3).

Checks live one per module under checks/ (a-aa; (g) superseded by (i); (y) in check_p module);
registry.py preserves the original evaluation order and messages.
Run: python3 -m scripts.supraops.verify.policy_gate --base origin/main --head HEAD
(from the repo root), or python3 scripts/supraops/verify/policy_gate/__main__.py.
The trusted-base workflow extracts this package plus config/ci from
origin/main so a PR cannot alter its own gate (#2556).
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List

if __package__ in (None, ""):  # direct script execution
    sys.path.insert(0, str(Path(__file__).resolve().parents[4]))
    from scripts.supraops.verify.policy_gate.registry import evaluate_policy
else:
    from .registry import evaluate_policy


def resolve_merge_group_prs(base: str, head: str) -> List[Dict[str, Any]]:
    """Resolve the individual PRs in a merge_group for per-PR policy evaluation (#2499).

    Supports MERGE_GROUP_PRS_JSON for deterministic offline unit tests in
    tests/policy_gate_guards.test.ts, and queries the GitHub API in CI using
    both the gh-readonly-queue ref name and commits/<sha>/pulls for every
    commit in base..head.
    """
    override_json = os.environ.get("MERGE_GROUP_PRS_JSON")
    if override_json:
        return json.loads(override_json)

    repo = os.environ.get("GITHUB_REPOSITORY") or ""
    ref_name = os.environ.get("GITHUB_REF_NAME") or ""
    pr_numbers: List[int] = []

    ref_match = re.match(r"^gh-readonly-queue/[^/]+/pr-(\d+)-", ref_name)
    if ref_match:
        pr_numbers.append(int(ref_match.group(1)))

    if repo:
        try:
            commits = subprocess.run(
                ["git", "rev-list", f"{base}..{head}"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                check=True,
            ).stdout.splitlines()
            for sha in commits:
                sha = sha.strip()
                if not sha:
                    continue
                res = subprocess.run(
                    [
                        "gh",
                        "api",
                        f"repos/{repo}/commits/{sha}/pulls",
                        "--jq",
                        ".[].number",
                    ],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                )
                if res.returncode == 0:
                    for line in res.stdout.splitlines():
                        line = line.strip()
                        if line.isdigit():
                            num = int(line)
                            if num not in pr_numbers:
                                pr_numbers.append(num)
        except Exception:
            pass

    prs: List[Dict[str, Any]] = []
    for num in pr_numbers:
        if not repo:
            continue
        res = subprocess.run(
            ["gh", "api", f"repos/{repo}/pulls/{num}"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        if res.returncode != 0:
            continue
        try:
            pr_data = json.loads(res.stdout)
        except Exception:
            continue
        pr_head_sha = (pr_data.get("head") or {}).get("sha") or ""
        if pr_head_sha:
            subprocess.run(
                ["git", "fetch", "--no-tags", "origin", f"pull/{num}/head"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
            )
        labels = [
            lbl.get("name", "")
            for lbl in (pr_data.get("labels") or [])
            if isinstance(lbl, dict) and lbl.get("name")
        ]
        prs.append(
            {
                "number": num,
                "title": pr_data.get("title") or "",
                "body": pr_data.get("body") or "",
                "labels": labels,
                "head": pr_head_sha or head,
                "author": (pr_data.get("user") or {}).get("login") or "",
                "created_at": pr_data.get("created_at") or "",
            }
        )
    return prs


def main() -> int:
    parser = argparse.ArgumentParser(description="Evaluate cfagent Policy Gate.")
    parser.add_argument("--base", default="origin/main", help="Base git ref to compare against")
    parser.add_argument("--head", default="HEAD", help="Head git ref to check")
    parser.add_argument(
        "--diff-only",
        action="store_true",
        help="Run only git diff checks (changelog, docs scope, stale base, test deletion)",
    )
    args = parser.parse_args()

    body = os.environ.get("PR_BODY") or ""
    title = os.environ.get("PR_TITLE") or ""
    labels = (os.environ.get("PR_LABELS") or "").split()
    is_merge_group = os.environ.get("GITHUB_EVENT_NAME") == "merge_group"

    failures: List[str] = []
    if is_merge_group and not args.diff_only:
        queued_prs = resolve_merge_group_prs(args.base, args.head)
        if not queued_prs and os.environ.get("GITHUB_REPOSITORY"):
            failures.append(
                "(merge_group) could not resolve queued PR metadata from GitHub API "
                "for per-PR policy evaluation"
            )
        for pr in queued_prs:
            pr_head = pr.get("head") or args.head
            # Compute the merge-base between origin/main and the PR's authored
            # head so that per-PR checks only see the PR's own authored diff,
            # not new commits that landed on main after the PR was cut.
            # Without this, git-diff(origin/main, pr.head) treats every file
            # added to main since branching as "deleted by this PR", producing
            # spurious (f)/(i) failures whenever main advances while a PR waits
            # in the queue (issue #2519 root cause).  The aggregate check below
            # (diff_only=True, head=args.head) validates the combined merged
            # tree for real deletions, so narrowing the per-PR base cannot
            # mask true deletions.
            try:
                pr_base = subprocess.run(
                    ["git", "merge-base", args.base, pr_head],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    check=True,
                ).stdout.strip() or args.base
            except Exception:
                pr_base = args.base
            pr_failures = evaluate_policy(
                base=pr_base,
                head=pr_head,
                title=pr.get("title") or "",
                body=pr.get("body") or "",
                labels=pr.get("labels") or [],
                diff_only=False,
                skip_stale_base=True,
                pr_number=pr.get("number"),
                pr_author=pr.get("author") or "",
                pr_created_at=pr.get("created_at") or "",
            )
            for pf in pr_failures:
                failures.append(f"[PR #{pr.get('number')}] {pf}")
        # Also evaluate the aggregate queue tree so combined tree invariants hold
        agg_failures = evaluate_policy(
            base=args.base,
            head=args.head,
            title="",
            body="",
            labels=[],
            diff_only=True,
        )
        for af in agg_failures:
            failures.append(f"[merge_group aggregate] {af}")
    else:
        pr_number_env = os.environ.get("PR_NUMBER") or ""
        failures = evaluate_policy(
            base=args.base,
            head=args.head,
            title=title,
            body=body,
            labels=labels,
            diff_only=args.diff_only,
            pr_number=int(pr_number_env) if pr_number_env.isdigit() else None,
            pr_author=os.environ.get("PR_AUTHOR") or "",
            pr_created_at=os.environ.get("PR_CREATED_AT") or "",
            pr_reopened=(os.environ.get("PR_EVENT_ACTION") or "") == "reopened",
        )

    if failures:
        print("Policy gate FAILED:")
        for failure in failures:
            print("  - " + failure)
        return 1

    print(
        "Policy gate passed: linked issue, lane label, agent hashtag, "
        "CHANGELOG [Unreleased] entry or changelog.d fragment, docs scope, "
        "non-regression guards, no uncovered deletions, deprecation completeness, "
        "pin discipline, and process documentation line verified."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
