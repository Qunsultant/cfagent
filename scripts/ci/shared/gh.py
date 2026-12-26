"""Shared gh CLI helpers (one-way, #8758).

All GitHub access in the closure path goes through the `gh` CLI so
the workflow token wiring (App token or GITHUB_TOKEN) is unchanged.
JSON/data logic stays in typed Python; gh is process glue only.
"""
from __future__ import annotations

import json
import subprocess
from typing import Any, List, Optional, Tuple


def run_gh(args: List[str], timeout: Optional[int] = None) -> Tuple[int, str, str]:
    """Run gh, returning (returncode, stdout, stderr) without raising."""
    try:
        res = subprocess.run(
            ["gh"] + args,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        return 1, "", str(exc)
    return res.returncode, res.stdout, res.stderr


def gh_api(endpoint: str, jq: Optional[str] = None,
           paginate: bool = False) -> Tuple[int, str, str]:
    """`gh api [--paginate] <endpoint> [--jq <expr>]`."""
    args = ["api"]
    if paginate:
        args.append("--paginate")
    args.append(endpoint)
    if jq is not None:
        args += ["--jq", jq]
    return run_gh(args)


def gh_api_json(endpoint: str, timeout: Optional[int] = None) -> Any:
    """`gh api <endpoint>` parsed as JSON; raises on failure."""
    code, out, err = run_gh(["api", endpoint], timeout=timeout)
    if code != 0:
        raise RuntimeError(f"gh api {endpoint} failed: {err.strip()}")
    return json.loads(out)


def gh_api_lines(endpoint: str, jq: str) -> List[str]:
    """Paginated `gh api --jq` output as non-empty lines; [] on failure
    is the caller's decision, so failures raise here."""
    code, out, err = gh_api(endpoint, jq=jq, paginate=True)
    if code != 0:
        raise RuntimeError(f"gh api {endpoint} failed: {err.strip()}")
    return [line for line in out.splitlines() if line != ""]
