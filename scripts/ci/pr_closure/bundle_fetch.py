"""GitHub fetch helpers for the successor-proof bundle (#8843).

Split from bundle.py (config module-line-bound contract); bundle.py
re-exports these names and binds its module-level gh_api /
gh_api_json / _pr_files / _pr_comments through the injected
callable parameters, so the one patchable seam on pr_closure.bundle
keeps working exactly as before the split. Defaults are the real
gh helpers. Author data must reach the bundle so declaration
author filtering engages proof-side (C1); fetch failures are named
bundle errors, never silently "no comments" / "no renames".
"""
from __future__ import annotations

import json
from typing import Any, Dict, List, Tuple

from pr_closure.bundle_content import Successor
from pr_closure.workflow_common import comment_authority
from shared.config import fetch_timeout_seconds
from shared.gh import gh_api, gh_api_json


def _pr_files(repo: str, pr: int, *, gh_api_fn=gh_api) -> List[str]:
    code, out, err = gh_api_fn(
        f"repos/{repo}/pulls/{pr}/files?per_page=100",
        jq=".[].filename",
        paginate=True,
    )
    if code != 0:
        raise RuntimeError(f"gh api pulls/{pr}/files failed: {err.strip()}")
    # Canonical order (#8843): API page order must not leak into
    # bundle shape or hash.
    return sorted({line for line in out.splitlines() if line != ""})


def _pr_comments(
    repo: str, pr: int, *, gh_api_fn=gh_api
) -> Tuple[List[Dict[str, Any]], str]:
    """Comments with author/association; (comments, fetch error).

    Author data must reach the bundle so declaration author
    filtering engages proof-side (C1); a fetch failure is a named
    bundle error, never silently "no comments".
    """
    code, out, err = gh_api_fn(
        f"repos/{repo}/issues/{pr}/comments?per_page=100",
        jq=".[] | {author: (.user.login // \"\"), "
        "author_association: (.author_association // \"\"), "
        "body: (.body // \"\")}",
        paginate=True,
    )
    if code != 0:
        return [], f"comments fetch for PR #{pr} failed: {err.strip()}"
    comments = []
    for line in out.splitlines():
        if line.strip():
            comments.append(json.loads(line))
    return comments, ""


def _authoritative_comments(
    comments: List[Dict[str, Any]], old_author: str, own_author: str = ""
) -> List[Dict[str, Any]]:
    """Only declarations that count (C1): old author,
    MEMBER/OWNER/COLLABORATOR, or the PR author's own comments.
    Bot/alert comments are candidate-only discovery seeds and never
    enter the proof bundle as declarations."""
    return [
        comment for comment in comments or []
        if isinstance(comment, dict)
        and comment_authority(comment, old_author, own_author)
        == "authoritative"
    ]


def _successor(
    repo: str, pr: int, old_author: str = "", *,
    gh_api_fn=gh_api, gh_api_json_fn=gh_api_json,
    pr_files_fn=_pr_files, pr_comments_fn=_pr_comments,
    authoritative_fn=_authoritative_comments,
) -> Tuple[Successor, bool, str, List[str]]:
    """(successor, merged-with-merge-commit, author, bundle errors).

    Successor text is its own title/body plus authoritative
    comments (successor author, old author, or
    MEMBER/OWNER/COLLABORATOR), so a joint declaration made in a
    successor comment reaches proof declaration judging; bot/alert
    and outsider comments never do (C1).
    """
    errors: List[str] = []
    raw = gh_api_json_fn(f"repos/{repo}/pulls/{pr}", timeout=fetch_timeout_seconds())
    author = str((raw.get("user") or {}).get("login") or "")
    files = pr_files_fn(repo, pr)
    # Rename map: fetch failure fails closed (unknown), never
    # degrades to "no renames".
    code, out, err = gh_api_fn(
        f"repos/{repo}/pulls/{pr}/files?per_page=100",
        jq=".[] | select(.previous_filename) | "
        "{from: .previous_filename, to: .filename}",
        paginate=True,
    )
    renames: List[Dict[str, str]] = []
    renames_unknown = code != 0
    if renames_unknown:
        errors.append(
            f"successor #{pr} rename map fetch failed "
            f"({err.strip()}); renames unknown, failing closed")
    if code == 0:
        for line in out.splitlines():
            if line.strip():
                renames.append(json.loads(line))
    comments, comment_error = pr_comments_fn(repo, pr)
    if comment_error:
        errors.append(comment_error)
    authoritative = authoritative_fn(comments, old_author, author)
    merged = raw.get("merged") is True
    merge_commit = str(raw.get("merge_commit_sha") or "")
    all_merged = merged and bool(merge_commit)
    if not all_merged:
        merge_commit = ""
    text = (raw.get("title") or "") + "\n" + (raw.get("body") or "")
    if authoritative:
        text += "\n" + "\n".join(
            str(c.get("body") or "") for c in authoritative)
    successor = Successor(
        pr=pr,
        merged=merged,
        merge_commit=merge_commit,
        files=files,
        renames=renames,
        renames_unknown=renames_unknown,
        text=text,
    )
    return successor, all_merged, author, errors
