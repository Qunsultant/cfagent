"""Shared gh CLI helpers (one-way, #8758).

All GitHub access in the closure path goes through the `gh` CLI so
the workflow token wiring (App token or GITHUB_TOKEN) is unchanged.
JSON/data logic stays in typed Python; gh is process glue only.

Read calls (`gh api` GET) retry bounded on transient rate-limit /
server errors (#8843): a bundle build under parallel watchdog load
must not fail closed on a secondary rate limit with the reason lost.
Writes (`run_gh` direct: comment/reopen/edit/delete) never retry —
a duplicate comment is worse than a named failure. Retry delays are
policy (config/ci/pr-closure.json), never literals here.
"""
from __future__ import annotations

import json
import re
import subprocess
import time
from typing import Any, List, Optional, Tuple

_TRANSIENT_RE = re.compile(
    r"rate limit|secondary rate|abuse detection|"
    r"HTTP (403|429|500|502|503|504)\b|"
    r"timed out|timeout|connection reset|connection refused|"
    r"temporarily unavailable|EOF|broken pipe",
    re.IGNORECASE,
)
# A plain 403 without rate-limit wording is a permission failure:
# retrying cannot fix it and only delays the named failure.
_RATE_LIMIT_RE = re.compile(
    r"rate limit|secondary rate|abuse detection|HTTP 429\b",
    re.IGNORECASE,
)


def is_transient_gh_error(stderr: str) -> bool:
    """True when a gh read failure is worth a bounded retry."""
    text = stderr or ""
    if "HTTP 403" in text and not _RATE_LIMIT_RE.search(text):
        return False
    return bool(_TRANSIENT_RE.search(text))


def _retry_delays() -> List[float]:
    from shared.config import load_pr_closure_policy

    return list(load_pr_closure_policy()["gh_retry_delays_seconds"])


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


def _run_gh_read(
    args: List[str], timeout: Optional[int] = None
) -> Tuple[int, str, str]:
    """gh read with bounded transient retry; last failure returned."""
    code, out, err = run_gh(args, timeout=timeout)
    for delay in _retry_delays():
        if code == 0 or not is_transient_gh_error(err):
            break
        time.sleep(delay)
        code, out, err = run_gh(args, timeout=timeout)
    return code, out, err


def gh_api(endpoint: str, jq: Optional[str] = None,
           paginate: bool = False) -> Tuple[int, str, str]:
    """`gh api [--paginate] <endpoint> [--jq <expr>]` (read, retried)."""
    args = ["api"]
    if paginate:
        args.append("--paginate")
    args.append(endpoint)
    if jq is not None:
        args += ["--jq", jq]
    return _run_gh_read(args)


def gh_api_json(endpoint: str, timeout: Optional[int] = None) -> Any:
    """`gh api <endpoint>` parsed as JSON; raises on failure."""
    code, out, err = _run_gh_read(["api", endpoint], timeout=timeout)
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
