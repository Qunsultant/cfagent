"""Shared issue/API helpers for watchdog targets (#8758 slice 2)."""
from __future__ import annotations

import json
from typing import Any, Dict, List

from shared.gh import run_gh


def gh_json(args: List[str]) -> Any:
    code, out, err = run_gh(args)
    if code != 0:
        raise RuntimeError(f"gh {' '.join(args)} failed: {err.strip()}")
    return json.loads(out) if out.strip() else None


def paginate(endpoint: str) -> List[Dict[str, Any]]:
    """`gh api --paginate` list endpoint as one flat list."""
    code, out, err = run_gh(["api", "--paginate", endpoint])
    if code != 0:
        raise RuntimeError(f"gh api {endpoint} failed: {err.strip()}")
    items: List[Dict[str, Any]] = []
    decoder = json.JSONDecoder()
    text = out.strip()
    while text:
        page, index = decoder.raw_decode(text)
        items.extend(page if isinstance(page, list) else [page])
        text = text[index:].strip()
    return items


def open_self_heal_issues(repo: str) -> List[Dict[str, Any]]:
    return paginate(
        f"repos/{repo}/issues?state=open&labels=self-heal&per_page=100")


def create_issue(repo: str, title: str, body: str,
                 labels: List[str]) -> Dict[str, Any]:
    args = ["api", f"repos/{repo}/issues", "-f", f"title={title}",
            "-f", f"body={body}"]
    for label in labels:
        args += ["-f", f"labels[]={label}"]
    return gh_json(args)


def paginate_key(endpoint: str, key: str) -> List[Dict[str, Any]]:
    """Paginated endpoint whose pages wrap the list under `key`."""
    return [item for page in paginate(endpoint)
            for item in (page.get(key, [page])
                         if isinstance(page, dict) else [page])]
