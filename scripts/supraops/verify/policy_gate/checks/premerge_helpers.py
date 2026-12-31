"""Shared diff helpers for pre-merge checks (ae)-(ak).

Owner directive 2026-12-30: CEO-aimp sole owner of the automatic
pre-merge gate; lanes do not build it. One shared core recomputes
facts from the diff (never PR-body claims) for every (ae)-(ak)
check: name-status, added lines, contents at a ref, and the
externalized `premerge` block of config/ci/policy-gate.json
(the gate's existing config home; thresholds never literals here).
"""
from __future__ import annotations

import json
import re
import subprocess
from typing import Any, Dict, List, Tuple

from ..context import PolicyContext


def cfg(ctx: PolicyContext) -> Dict[str, Any]:
    block = (ctx.policy or {}).get("premerge")
    return block if isinstance(block, dict) else {}


def git(*args: str) -> str:
    proc = subprocess.run(
        ["git", *args], capture_output=True, text=True,
        encoding="utf-8", errors="replace",
    )
    return proc.stdout if proc.returncode == 0 else ""


def name_status(ctx: PolicyContext) -> List[Tuple[str, str, str]]:
    """(status, old_path, new_path) for merge_base...head."""
    out = git("diff", "--name-status", "-M", "-C",
              f"{ctx.merge_base}...{ctx.head}")
    rows: List[Tuple[str, str, str]] = []
    for line in out.splitlines():
        parts = line.split("\t")
        if len(parts) >= 3 and parts[0][:1] in ("R", "C"):
            rows.append((parts[0][:1], parts[1], parts[2]))
        elif len(parts) >= 2:
            rows.append((parts[0][:1], parts[1], parts[1]))
    return rows


def added_lines(ctx: PolicyContext) -> Dict[str, List[str]]:
    """Added lines per new path, recomputed from the diff."""
    out = git("diff", "--unified=0", "-M", f"{ctx.merge_base}...{ctx.head}")
    per_file: Dict[str, List[str]] = {}
    current = None
    for line in out.splitlines():
        if line.startswith("+++ "):
            target = line[4:].strip()
            current = target[2:] if target.startswith("b/") else target
            if current == "/dev/null":
                current = None
            continue
        if current and line.startswith("+") and not line.startswith("+++"):
            per_file.setdefault(current, []).append(line[1:])
    return per_file


def content_at(ref: str, path: str) -> str:
    return git("show", f"{ref}:{path}")


def json_at(ref: str, path: str) -> Dict[str, Any]:
    raw = content_at(ref, path)
    try:
        data = json.loads(raw) if raw else {}
    except Exception:
        return {}
    return data if isinstance(data, dict) else {}


def body_field(body: str, field: str) -> str:
    match = re.search(
        r"(?im)^[^\S\n]*(?:[-*]\s*)?(?:\[[ x]\]\s*)?"
        + re.escape(field) + r"\s*:\s*(.+)$",
        body or "",
    )
    return match.group(1).strip() if match else ""


def require(ctx: PolicyContext, check_id: str, *keys: str):
    """(block, failures): fail closed when a policy key is absent.

    No default policy values in code (owner 2026-12-30 23:32 EST):
    every value is parameterized from the premerge config block.
    """
    block = cfg(ctx)
    missing = [k for k in keys if block.get(k) in (None, "")]
    failures = [
        f"({check_id}) config: premerge.{k} missing in "
        "config/ci/policy-gate.json — fail closed, policy is "
        "externalized, never a code literal"
        for k in missing
    ]
    return block, failures


def exists_at(ref: str, path: str) -> bool:
    return bool(git("ls-tree", "--name-only", ref, "--", path).strip())


def is_archive(path: str, block: Dict[str, Any]) -> bool:
    return (path.startswith(block["archivePrefix"])
            or block["deprecatedMarker"] in path)


def is_exempt(path: str, block: Dict[str, Any]) -> bool:
    """Fixtures/gate policy text name banned things to reject them."""
    return (any(path.startswith(p) for p in block["exemptPathPrefixes"])
            or any(p in path for p in block["exemptPathContains"]))
