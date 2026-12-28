"""Shared git process helper (one-way, #8758)."""
from __future__ import annotations

import subprocess
from typing import List, Tuple


def run_git(args: List[str]) -> Tuple[int, str, str]:
    """Execute a git command and return (returncode, stdout, stderr)."""
    res = subprocess.run(
        ["git"] + args,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    return res.returncode, res.stdout.strip(), res.stderr.strip()


def run_git_bytes(args: List[str]) -> Tuple[int, bytes, str]:
    """Execute a git command returning raw stdout bytes (blob content
    must not be stripped or newline-mangled, #8843)."""
    res = subprocess.run(["git"] + args, capture_output=True)
    return res.returncode, res.stdout, res.stderr.decode(
        "utf-8", "replace"
    ).strip()
