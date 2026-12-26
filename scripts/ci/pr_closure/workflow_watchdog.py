"""closure-watchdog job logic (#3437/#3444/#8112/#8758 slice 1).

Ported verbatim in behavior from pr-closed.yml: successor proof
verified by the watchdog itself (no label bypass), then
rejected-work disposition, then the classic zero-diff check;
unproven closures alert and reopen, or file a salvage incident
when the head branch is gone.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import List

from pr_closure.bundle import build_bundle
from pr_closure.diff import check_unmerged_diff
from pr_closure.disposition import verify_closure_disposition
from pr_closure.parsers import parse_joint_successors, parse_successor_refs
from pr_closure.proof import verify_successor_proof
from pr_closure.proof_markdown import proof_markdown
from pr_closure.workflow_common import (
    POLICY,
    comment_pr,
    delete_stale_branch,
    pr_comments,
    pr_json,
    pr_text_and_comments,
    unique_ints,
    write_temp,
)
from shared.gh import run_gh
from shared.git import run_git
from shared.logging import log

_MARKER_RE = re.compile(
    r"superseded-proof: old=(\d+) successor=(\d+) verdict=PASS"
)


@dataclass(frozen=True)
class WatchdogArgs:
    repo: str
    pr_number: int
    head_sha: str
    head_ref: str
    is_fork: str
    pr_title: str
    pr_url: str


def _proof_passes(args: WatchdogArgs, successors: List[int]) -> bool:
    bundle = build_bundle(args.repo, args.pr_number, successors)
    result = verify_successor_proof(bundle)
    log(json.dumps(result, indent=2))
    if not result["safe_to_close"]:
        # Named failure + exact one approval line, never silent reopen.
        write_temp(POLICY["workflow"]["proof_comment_file"], proof_markdown(result))
        comment_pr(args.pr_number, POLICY["workflow"]["proof_comment_file"])
        return False
    write_temp(
        POLICY["workflow"]["proof_comment_file"], proof_markdown(result)
    )
    return True


def _successor_proof(args: WatchdogArgs) -> bool:
    old_text = pr_text_and_comments(args.repo, args.pr_number)
    write_temp(POLICY["workflow"]["old_text_file"], old_text)
    marker = 0
    for match in _MARKER_RE.finditer(old_text):
        if int(match.group(1)) == args.pr_number:
            marker = int(match.group(2))
    candidates = unique_ints(
        ([marker] if marker else []) + parse_successor_refs(old_text)
    )
    joint_set = unique_ints(parse_joint_successors(old_text))
    if joint_set:
        joint_label = ",".join(str(n) for n in joint_set)
        log(f"Declared joint successors for PR #{args.pr_number}: "
            f"{joint_label}")
        try:
            passes = _proof_passes(args, joint_set)
        except Exception:
            passes = False
        if passes:
            log(f"Joint successor proof verified by watchdog: PR "
                f"#{args.pr_number} superseded jointly by {joint_label}.")
            comment_pr(
                args.pr_number, POLICY["workflow"]["proof_comment_file"]
            )
            delete_stale_branch(args.repo, args.head_ref, args.is_fork)
            return True
        log(f"Joint successor proof for {joint_label} did NOT verify "
            "(fail closed); falling through to classic verification.")
    for successor in candidates:
        if successor == args.pr_number:
            continue
        raw = pr_json(args.repo, successor)
        if raw.get("merged") is not True:
            log(f"Named successor PR #{successor} is not merged; superseded closure cannot stand yet.")
            continue
        try:
            passes = _proof_passes(args, [successor])
        except Exception:
            log(f"Could not build successor proof bundle for PR "
                f"#{successor}; falling through.")
            continue
        if passes:
            log(f"Successor proof verified by watchdog: PR "
                f"#{args.pr_number} superseded by merged PR "
                f"#{successor}.")
            if marker != successor:
                comment_pr(
                    args.pr_number,
                    POLICY["workflow"]["proof_comment_file"],
                )
            delete_stale_branch(args.repo, args.head_ref, args.is_fork)
            return True
        log(f"Successor proof for PR #{successor} did NOT verify; "
            "falling through to classic verification.")
    return False


def _disposition(args: WatchdogArgs) -> bool:
    old = pr_json(args.repo, args.pr_number)
    bundle = {
        "old_pr": args.pr_number,
        "old_author": (old.get("user") or {}).get("login") or "",
        "old_comments": pr_comments(args.repo, args.pr_number),
    }
    write_temp(
        POLICY["workflow"]["disposition_bundle_file"],
        json.dumps(bundle),
    )
    result = verify_closure_disposition(bundle)
    log(json.dumps(result, indent=2))
    if result["safe_to_close"]:
        log(f"Rejected-work disposition verified by watchdog: PR "
            f"#{args.pr_number} stays closed.")
        delete_stale_branch(args.repo, args.head_ref, args.is_fork)
        return True
    return False


def run_watchdog(args: WatchdogArgs) -> int:
    if _successor_proof(args) or _disposition(args):
        return 0
    log(f"Evaluating closed PR #{args.pr_number} ({args.head_sha})...")
    code, _, _ = run_gh(["fetch", "origin", args.head_sha]) \
        if False else (1, "", "")
    import subprocess

    fetched = subprocess.run(
        ["git", "fetch", "origin", args.head_sha],
        capture_output=True, text=True,
    )
    if fetched.returncode != 0:
        subprocess.run(
            ["git", "fetch", "origin",
             f"+refs/pull/{args.pr_number}/head:pr-{args.pr_number}"],
            capture_output=True, text=True,
        )
    safe, changes, message = check_unmerged_diff(
        args.head_sha, base="origin/main", ignore_changelog=True
    )
    log(json.dumps(
        {
            "target": args.head_sha, "base": "origin/main",
            "safe_to_close": safe,
            "changed_files_count": len(changes),
            "changed_files": changes, "message": message,
        },
        indent=2,
    ))
    if safe:
        log("PR closure verified: zero unmerged functional diff "
            "relative to origin/main.")
        delete_stale_branch(args.repo, args.head_ref, args.is_fork)
        return 0
    log(f"⚠️ Unmerged functional differences detected in closed PR "
        f"#{args.pr_number}!")
    files_list = "\n".join(
        f"- `{c['status']}` `{c['path']}`" for c in changes
    ) or "See commit diff"
    comment_body = (
        "## ⚠️ Anti-Work-Loss Guardrail Alert "
        "(gitops §11, §24, #3437)\n\n"
        "This pull request was closed without being merged, but "
        "**contains unmerged functional changes relative to "
        "`main`**:\n\n"
        f"{files_list}\n\n"
        "Closing without integrating this delta results in lost "
        "engineering effort.\n\n"
        "### Required action\n"
        "1. **Update and merge**: Update this branch onto latest "
        "main and merge via the queue (method per "
        "config/auto-merge.json mergeMethod) to merge the additive "
        "changes, OR\n"
        "2. **Harvest the delta**: Carve out the unmerged files "
        "into a follow-up issue before closure.\n\n"
        "*Automated check performed by PR Closure Watchdog "
        "(#3444).*\n"
    )
    code, _, _ = run_gh(
        ["pr", "reopen", str(args.pr_number),
         "--comment", comment_body]
    )
    if code == 0:
        log(f"Successfully reopened PR #{args.pr_number}.")
        run_gh(
            ["pr", "edit", str(args.pr_number), "--add-label",
             POLICY["labels"]["unmerged_work_detected"]]
        )
    else:
        log(f"Could not reopen PR #{args.pr_number} (head branch may "
            "have been deleted). Filing an incident issue...")
        issue_body = (
            "## Anti-Work-Loss Watchdog Incident (#3444)\n\n"
            f"Pull request [PR #{args.pr_number}: {args.pr_title}]"
            f"({args.pr_url}) was closed unmerged at commit "
            f"`{args.head_sha}`, and could not be automatically "
            "reopened.\n\n"
            "### Unmerged functional files:\n"
            f"{files_list}\n\n"
            "### Salvage command:\n"
            "```bash\n"
            f"git fetch origin {args.head_sha}\n"
            f"git checkout -b rescue/{args.pr_number} "
            f"{args.head_sha}\n"
            "```\n"
        )
        code, out, _ = run_gh(
            ["api", f"repos/{args.repo}/issues",
             "-f", f"title=[watchdog] PR #{args.pr_number} closed "
             f"with unmerged work: {args.pr_title}",
             "-f", f"body={issue_body}",
             "-f", "labels=anomaly,"
             + POLICY["labels"]["unmerged_work_detected"],
             "--jq", ".html_url"]
        )
        if out.strip():
            log(out.strip())
        return 0 if code == 0 else 1
    return 0
