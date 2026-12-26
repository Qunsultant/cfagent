"""Shared pr-closed.yml job helpers (#8112/#8758 slice 1).

The YAML is thin (trigger + permissions + env + one entrypoint
call); decision logic lives here and in workflow_watchdog.py /
workflow_close.py. Labels and temp paths are policy
(config/ci/pr-closure.json), never literals in YAML.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Tuple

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
