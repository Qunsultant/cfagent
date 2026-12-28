"""Policy Gate check (aa) — duplicate implementation home census, ported verbatim from current main policy_gate.py (#8758 slice 3 reconform)."""
import hashlib
import json
import os
import posixpath
import re
import subprocess
from typing import Any, Dict, List, Optional, Set

from ..context import PolicyContext
from .check_u_helpers import _contents_at


def _duplicate_home_failures(merge_base: str, head: str) -> List[str]:
    """Check (aa): duplicate implementation home census never rises
    (#8116/#8163). Exact-content duplicate src code files (>=200
    bytes, config/ci/conformance-census.json duplicateMinBytes);
    same metric as archive-census duplicateHome baseline."""
    def census(ref: str):
        listing = subprocess.run(
            ["git", "ls-tree", "-r", "--name-only", ref, "src"],
            capture_output=True, text=True, encoding="utf-8", errors="replace",
        ).stdout.splitlines()
        paths = [p for p in listing if p.endswith((".ts", ".tsx"))
                 and ".deprecated." not in p]
        contents = _contents_at(ref, paths)
        by_hash: Dict[str, List[str]] = {}
        for path in paths:
            body = contents.get(path, "")
            if len(body.encode("utf-8", "ignore")) >= 200:
                digest = hashlib.sha256(body.encode("utf-8", "ignore")).hexdigest()
                by_hash.setdefault(digest, []).append(path)
        groups = [sorted(v) for v in by_hash.values() if len(v) > 1]
        return sum(len(g) - 1 for g in groups), groups
    base_count, _ = census(merge_base)
    head_count, groups = census(head)
    if head_count > base_count:
        return [
            "(aa) duplicate implementation: duplicate-home census "
            f"increased {base_count}->{head_count} {groups} — one "
            "implementation, one home; consume the survivor, archive "
            "the duplicate with superseded-by proof (#8116)"
        ]
    return []


def check(ctx: PolicyContext) -> List[str]:
    failures: List[str] = []
    if not ctx.is_pure_docs:
        try:
            failures.extend(_duplicate_home_failures(ctx.merge_base, ctx.head))
        except Exception as e:
            failures.append(f"(aa) duplicate implementation verification error: {e}")
    return failures
