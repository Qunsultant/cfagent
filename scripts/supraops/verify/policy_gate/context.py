"""Policy Gate evaluation context (#8758 slice 3).

One typed context carries everything the check modules read, built
exactly as evaluate_policy built its locals before the split: merge-
commit head resolution, touched-file census, pure-docs detection, and
the merge base. Check (e) refreshes ctx.touched_files, as before.
"""
from __future__ import annotations

import os
import subprocess
from pathlib import Path
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

from .policy_config import load_policy_gate_policy


def repo_root() -> Path:
    # Trusted-base extraction (#2556) runs this package from /tmp,
    # where the package parents do not hold the checkout; fall back
    # to the checkout cwd (#8843).
    parents = Path(__file__).resolve().parents
    if len(parents) > 4 and (parents[4] / "CHANGELOG.md").exists():
        return parents[4]
    return Path.cwd()


def resolve_effective_head(head: str, base: str = "origin/main") -> str:
    """Resolve the tree the gate must evaluate.

    In CI, actions/checkout on pull_request events checks out the MERGE
    commit (the workflow passes no ref), and the gate runs with HEAD set
    to it. Evaluating the merge tree makes check (f) vacuous: the merge
    base of main and a merge commit is main itself, so no file ever
    counts as added-to-main-since-branching. A merge commit's second
    parent is the PR branch head in GitHub-synthesized merge commits (where
    parent 0 is main). When main has been merged into a PR branch, parent 0
    is the PR branch and parent 1 is main. The gate dynamically selects the
    parent that is NOT an ancestor of base so it always inspects the branch
    tree, falling back to parent 1 or head. A single-parent head resolves to
    itself. Unresolvable heads fall back to the given ref rather than
    crashing the gate.
    """
    try:
        sha = subprocess.run(
            ["git", "rev-parse", "--verify", f"{head}^{{commit}}"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=True,
        ).stdout.strip()
    except Exception:
        return head
    try:
        out = subprocess.run(
            ["git", "cat-file", "-p", sha],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=True,
        ).stdout
        parents = [line.split()[1] for line in out.splitlines() if line.startswith("parent ")]
    except Exception:
        return head
    if len(parents) >= 2:
        try:
            r0 = subprocess.run(
                ["git", "merge-base", "--is-ancestor", parents[0], base],
                capture_output=True,
            ).returncode
            r1 = subprocess.run(
                ["git", "merge-base", "--is-ancestor", parents[1], base],
                capture_output=True,
            ).returncode
            if r0 == 0 and r1 != 0:
                return parents[1]
            if r1 == 0 and r0 != 0:
                # Parent 1 is an ancestor of base (e.g. main was merged into the PR branch).
                # The tree at head already integrates base. Returning parents[0] would strip
                # away the merge of base and evaluate an outdated tree lacking files added to base.
                return head
        except Exception:
            pass
        return parents[1]
    return head




@dataclass
class PolicyContext:
    base: str
    head: str
    title: str
    body: str
    labels: List[str]
    diff_only: bool
    skip_stale_base: bool
    touched_files: List[str] = field(default_factory=list)
    is_pure_docs: bool = False
    merge_base: str = ""
    policy: Dict[str, Any] = field(default_factory=dict)
    # PR identity for check (ab) owner reviews; None = no PR context
    # (local/replay), where (ab) skips.
    pr_number: Optional[int] = None
    pr_author: str = ""
    # Categorization grandfathering (CLO 2026-12-31): PR creation time
    # + reopened flag; empty/False = unknown, grandfathering fails closed.
    pr_created_at: str = ""
    pr_reopened: bool = False


def build_context(
    base: str = "origin/main",
    head: str = "HEAD",
    title: str = "",
    body: str = "",
    labels: List[str] | None = None,
    diff_only: bool = False,
    skip_stale_base: bool = False,
    pr_number: Optional[int] = None,
    pr_author: str = "",
    pr_created_at: str = "",
    pr_reopened: bool = False,
) -> PolicyContext:
    """Build the context evaluate_policy built inline before the split."""
    # Evaluate the branch tree, not a merge-commit tree (see
    # resolve_effective_head), except when evaluating the aggregate
    # merge_group tree where HEAD is already the queue-constructed target tree.
    if os.environ.get("GITHUB_EVENT_NAME") != "merge_group":
        head = resolve_effective_head(head, base=base)
    # Detect pure documentation PRs (#2555): changes strictly confined to docs/
    # or markdown files outside code, tests, scripts, and workflows.
    touched_files: List[str] = []
    try:
        touched_files = [
            f.strip()
            for f in subprocess.run(
                ["git", "diff", "--name-only", f"{base}...{head}"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                check=True,
            ).stdout.splitlines()
            if f.strip()
        ]
    except Exception:
        pass
    is_pure_docs = (
        len(touched_files) > 0
        and all(
            (f.startswith("docs/") or f.endswith(".md"))
            and not f.startswith("changelog.d/")
            and not f.startswith("src/")
            and not f.startswith("tests/")
            and not f.startswith("scripts/")
            and not f.startswith(".github/")
            for f in touched_files
        )
    )
    try:
        merge_base = subprocess.run(
            ["git", "merge-base", base, head],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=True,
        ).stdout.strip()
    except Exception:
        merge_base = base
    return PolicyContext(
        base=base,
        head=head,
        title=title,
        body=body,
        labels=labels or [],
        diff_only=diff_only,
        skip_stale_base=skip_stale_base,
        touched_files=touched_files,
        is_pure_docs=is_pure_docs,
        merge_base=merge_base,
        policy=load_policy_gate_policy(),
        pr_number=pr_number,
        pr_author=pr_author,
        pr_created_at=pr_created_at,
        pr_reopened=pr_reopened,
    )
