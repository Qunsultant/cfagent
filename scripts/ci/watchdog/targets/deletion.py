"""deletion target: file an issue if a main push deleted files.

Behavior-identical extraction of the watchdog.yml watch-deletions
Bash step (#1894): same range validation, marker, title, body.
"""
from __future__ import annotations

import os
from typing import List, Optional

from shared.git import run_git
from shared.logging import log
from watchdog.targets.common import create_issue, paginate

ZERO_SHA = "0" * 40


def deletion_issue(sha: str, deleted: List[str]) -> dict:
    """Pure title/body verdict (replay-fixture tested)."""
    short = sha[:7]
    marker = f"<!-- deletion-watchdog-sha:{sha} -->"
    listing = "\n".join(f"- {path}" for path in deleted)
    body = (f"Deletion watchdog (issue #1894): push {short} deleted "
            f"{len(deleted)} file(s). Deletions are prohibited by "
            "Policy Gate check (i) — this push bypassed the gate, was "
            "a direct push, or the gate failed. A human repair "
            "decision is required; this workflow never reverts on its "
            f"own.\n\nDeleted files:\n{listing}\n\n{marker}")
    return {"marker": marker,
            "title": f"[watchdog] File deletion(s) on main: {short}",
            "body": body}


def validate_range(before: str, sha: str, event: str,
                   ref: str) -> Optional[str]:
    """Error message, 'skip', or None when the range is comparable."""
    if event == "workflow_dispatch" and ref != "refs/heads/main":
        return "Manual deletion-watchdog runs must target main."
    if event == "push" and before == ZERO_SHA:
        return "skip"
    if not before:
        return "A comparison commit is required."
    if run_git(["cat-file", "-e", f"{before}^{{commit}}"])[0] != 0:
        return f"Comparison commit '{before}' is not available in " \
               "this checkout."
    if run_git(["cat-file", "-e", f"{sha}^{{commit}}"])[0] != 0:
        return f"Target commit '{sha}' is not available in this checkout."
    if run_git(["merge-base", "--is-ancestor", before, sha])[0] != 0:
        return f"Comparison commit '{before}' is not an ancestor of " \
               f"target '{sha}'."
    return None


def run(repo: str, before: str, sha: str) -> int:
    verdict = validate_range(before, sha,
                             os.environ.get("GITHUB_EVENT_NAME", ""),
                             os.environ.get("GITHUB_REF", ""))
    if verdict == "skip":
        log("No parent commit (new branch); nothing to compare. "
            "Skipping.")
        return 0
    if verdict:
        print(f"::error::{verdict}")
        return 1
    code, out, _ = run_git(["diff", "--name-only", "--diff-filter=D",
                            before, sha])
    deleted = [line for line in out.splitlines() if line] \
        if code == 0 else []
    if not deleted:
        log("No file deletions in this comparison range.")
        return 0
    rendered = deletion_issue(sha, deleted)
    existing = [issue["number"] for issue in paginate(
        f"repos/{repo}/issues?state=all&per_page=100")
        if rendered["marker"] in (issue.get("body") or "")]
    if existing:
        log(f"Deletion issue #{existing[0]} already exists for {sha}; "
            "skipping duplicate filing.")
        return 0
    issue = create_issue(repo, rendered["title"], rendered["body"], [])
    log(issue["html_url"])
    return 0
