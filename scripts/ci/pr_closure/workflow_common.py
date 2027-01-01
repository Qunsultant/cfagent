"""Shared pr-closed.yml job helpers (#8112/#8758 slice 1).

The YAML is thin (trigger + permissions + env + one entrypoint
call); decision logic lives here and in workflow_watchdog.py /
workflow_close.py. Labels and temp paths are policy
(config/ci/pr-closure.json), never literals in YAML.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from pr_closure.workflow_discovery import (
    SuccessorResolution, _MARKER_RE, _MARKER_TOKEN_RE,
    discover_trigger_old_prs, parse_proof_markers,
    resolve_successor_resolution, resolve_successor_set,
    stale_marker_reasons,
)
from shared.config import load_pr_closure_policy
from shared.gh import gh_api, run_gh

POLICY = load_pr_closure_policy()


def delete_stale_branch(repo: str, head_ref: str, is_fork: str) -> None:
    if is_fork != "true" and head_ref and head_ref != "main":
        run_gh(
            ["api", "-X", "DELETE",
             f"repos/{repo}/git/refs/heads/{head_ref}"]
        )


def ensure_superseded_label(repo: str) -> None:
    label = POLICY["labels"]["superseded"]
    run_gh(
        ["api", "-X", "POST", f"repos/{repo}/labels",
         "-f", f"name={label['name']}", "-f", f"color={label['color']}",
         "-f", f"description={label['description']}"]
    )


def pr_json(repo: str, pr: int) -> Dict[str, Any]:
    code, out, _ = gh_api(f"repos/{repo}/pulls/{pr}")
    if code != 0:
        return {}
    try:
        return json.loads(out)
    except ValueError:
        return {}


def pr_text_and_comments(repo: str, pr: int) -> str:
    """Title + body + comment bodies (old-PR successor references)."""
    raw = pr_json(repo, pr)
    text = (raw.get("title") or "") + "\n" + (raw.get("body") or "")
    code, out, _ = gh_api(
        f"repos/{repo}/issues/{pr}/comments?per_page=100",
        jq=".[].body",
        paginate=True,
    )
    if code == 0 and out:
        text += "\n" + out
    return text


def pr_comments(repo: str, pr: int) -> List[Dict[str, Any]]:
    code, out, _ = gh_api(
        f"repos/{repo}/issues/{pr}/comments?per_page=100",
        jq=".[] | {author: (.user.login // \"\"), "
        "author_association: (.author_association // \"\"), "
        "body: (.body // \"\")}",
        paginate=True,
    )
    if code != 0:
        return []
    return [
        json.loads(line) for line in out.splitlines() if line.strip()
    ]


def comment_pr(pr: int, body_file: str) -> Tuple[int, str, str]:
    return run_gh(["pr", "comment", str(pr), "--body-file", body_file])


def write_temp(path: str, content: str) -> str:
    Path(path).write_text(content, encoding="utf-8")
    return path


def unique_ints(values: List[int]) -> List[int]:
    seen: List[int] = []
    for value in values:
        if value not in seen:
            seen.append(value)
    return seen


def enforcement() -> Dict[str, Any]:
    """Externalized enforcement policy (config/ci/pr-closure.json)."""
    return POLICY["enforcement"]


def marker_comment(old_pr: int, head_sha: str, mode: str) -> str:
    """Idempotency marker, format from policy, values parameterized."""
    return (f"<!-- {enforcement()['alert_marker']}: old={old_pr} "
            f"head={head_sha} mode={mode} -->")


def upsert_marker_comment(repo: str, pr: int, marker: str,
                          body: str) -> Tuple[int, str, str]:
    """One alert comment per (PR, head): update in place, never spam."""
    code, out, _ = gh_api(
        f"repos/{repo}/issues/{pr}/comments?per_page=100",
        jq=".[] | {id, body}", paginate=True)
    if code == 0:
        for line in out.splitlines():
            try:
                record = json.loads(line)
            except ValueError:
                continue
            if marker in str(record.get("body") or ""):
                return run_gh([
                    "api", "-X", "PATCH",
                    f"repos/{repo}/issues/comments/{record['id']}",
                    "-f", f"body={body}"])
    return run_gh(["pr", "comment", str(pr), "--body", body])


# --- Declaration authority (C1, #8843) ---------------------------------
# A successor/joint declaration counts as authoritative only from the
# old PR author, a MEMBER/OWNER/COLLABORATOR, or the successor PR's
# own text (its title/body and its author's comments). Bot/alert
# comments (watchdog alerts, recorded proof markers) are
# candidate-only: they may seed a candidate successor to re-verify,
# never define the joint set. Every other commenter is ignored for
# declaration purposes; the successor proof itself still gates any
# seeded candidate, so seeding can never close anything alone.
TRUSTED_ASSOCIATIONS = ("MEMBER", "OWNER", "COLLABORATOR")
_BOT_LOGINS = ("github-actions", "dependabot", "renovate")
_ALERT_MARKERS = (
    "closure-enforcement:",
    "Anti-Work-Loss Guardrail Alert",
    "Superseded auto-close held",
    "superseded-proof:",
    "closure-proof-bound:",
)
# Bound fixed-point expansion so a pathological joint chain cannot
# fan out into unbounded API reads; hitting the cap is a named
# resolution error, never a silent truncation.
MAX_SUCCESSOR_SET = 50


def comment_authority(
    comment: Dict[str, Any], old_author: str, own_author: str = ""
) -> str:
    """'authoritative' | 'candidate' | 'ignored' for one comment."""
    author = str(comment.get("author") or "")
    association = str(comment.get("author_association") or "").upper()
    body = str(comment.get("body") or "")
    if (
        author.endswith("[bot]")
        or author in _BOT_LOGINS
        or any(marker in body for marker in _ALERT_MARKERS)
    ):
        return "candidate"
    if author and (
        author == old_author
        or author == own_author
        or association in TRUSTED_ASSOCIATIONS
    ):
        return "authoritative"
    return "ignored"


def split_comment_texts(
    comments: List[Dict[str, Any]], old_author: str, own_author: str = ""
) -> Tuple[str, str]:
    """(authoritative text, candidate-only text) from comments."""
    authoritative: List[str] = []
    candidate: List[str] = []
    for comment in comments or []:
        if not isinstance(comment, dict):
            continue
        authority = comment_authority(comment, old_author, own_author)
        if authority == "authoritative":
            authoritative.append(str(comment.get("body") or ""))
        elif authority == "candidate":
            candidate.append(str(comment.get("body") or ""))
    return "\n".join(authoritative), "\n".join(candidate)


def _login(raw: Dict[str, Any]) -> str:
    return str((raw.get("user") or {}).get("login") or "")


def declaration_texts(
    repo: str,
    pr: int,
    old_author: str = "",
    raw: Optional[Dict[str, Any]] = None,
) -> Tuple[Dict[str, Any], str, str]:
    """(raw PR json, authoritative text, candidate-only text).

    Authoritative text is the PR's own title/body plus comments
    passing comment_authority; candidate-only text is bot/alert
    comment bodies. Outsider comments appear in neither.
    """
    if raw is None:
        raw = pr_json(repo, pr)
    own_author = _login(raw)
    authoritative_comments, candidate = split_comment_texts(
        pr_comments(repo, pr), old_author, own_author
    )
    authoritative = "\n".join(
        part
        for part in (
            str(raw.get("title") or ""),
            str(raw.get("body") or ""),
            authoritative_comments,
        )
        if part
    )
    return raw, authoritative, candidate
