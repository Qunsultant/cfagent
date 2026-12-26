"""Policy Gate check (v) — extracted verbatim from policy_gate.py (#8758 slice 3).
Behavior-identical: same verdicts and failure messages; see registry.py for order.
"""
import difflib
import json
import os
import posixpath
import re
import subprocess
from typing import Any, Dict, List, Optional, Set

from ..context import PolicyContext
from .check_u_manual_surface import _contents_at, _has_generated_header

_REGISTER_TOOL_RE = re.compile(r"\.registerTool\s*\(")
_APPROVED_REGISTRAR = "src/supra/supravia/doors/registerDoors.ts"


def _strip_comments_and_strings(content: str) -> str:
    """Blank comments/strings so prose mentions are not call sites."""
    out = []
    i, n = 0, len(content)
    while i < n:
        pair = content[i:i + 2]
        if pair == "//":
            end = content.find("\n", i)
            end = n if end < 0 else end
            out.append(" " * (end - i)); i = end
        elif pair == "/*":
            end = content.find("*/", i + 2)
            end = n if end < 0 else end + 2
            out.append("".join("\n" if c == "\n" else " " for c in content[i:end])); i = end
        elif content[i] in "\"'`":
            quote = content[i]; j = i + 1
            while j < n:
                if content[j] == "\\":
                    j += 2; continue
                if content[j] == quote:
                    j += 1; break
                if quote != "`" and content[j] == "\n":
                    break
                j += 1
            out.append("".join("\n" if c == "\n" else " " for c in content[i:j])); i = j
        else:
            out.append(content[i]); i += 1
    return "".join(out)


def _register_tool_census(ref: str) -> Dict[str, int]:
    """Derived hand registerTool census at a ref (#8333)."""
    listing = subprocess.run(
        ["git", "ls-tree", "-r", "--name-only", ref, "src"],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    ).stdout
    candidates = [
        path for path in listing.splitlines()
        if path.endswith((".ts", ".tsx"))
        and ".test." not in path and ".spec." not in path
        and ".deprecated." not in path
        and path != _APPROVED_REGISTRAR
    ]
    contents = _contents_at(ref, candidates)
    census: Dict[str, int] = {}
    for path in candidates:
        content = contents.get(path, "")
        if _has_generated_header(content):
            continue
        count = len(_REGISTER_TOOL_RE.findall(
            _strip_comments_and_strings(content)))
        if count:
            census[path] = count
    return census


def _register_tool_failures(merge_base: str, head: str) -> List[str]:
    """Check (v): hand registerTool census only shrinks (#8333)."""
    failures: List[str] = []
    base_census = _register_tool_census(merge_base)
    head_census = _register_tool_census(head)
    # Renames carry their base count to the new path (migration
    # rename is not new hand registration; expansion still fails).
    status_text = subprocess.run(
        ["git", "diff", "--name-status", "-M", f"{merge_base}...{head}"],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    ).stdout
    carried: Dict[str, int] = {}
    for line in status_text.splitlines():
        parts = line.split("\t")
        if len(parts) >= 3 and parts[0].startswith("R"):
            carried[parts[2]] = base_census.get(parts[1], 0)
    for path in sorted(head_census):
        allowed = max(base_census.get(path, 0), carried.get(path, 0))
        if head_census[path] > allowed:
            failures.append(
                "(v) registerTool ratchet: hand registerTool in "
                f"{path} {allowed}->{head_census[path]} — declare the "
                "operation once with defineDoor/defineOperation and "
                "register through registerDoors/the generated gateway "
                "(#8333, supravia-SW-11); hand registerTool outside "
                f"{_APPROVED_REGISTRAR} only shrinks, no allowlist"
            )
    base_total, head_total = sum(base_census.values()), sum(head_census.values())
    if head_total > base_total:
        failures.append(
            "(v) registerTool ratchet: hand registerTool census "
            f"increased {base_total}->{head_total} — existing hand "
            "sites migrate to the one registrar, never expand (#8333)"
        )
    return failures




def check(ctx: PolicyContext) -> List[str]:
    base, head, title, body, labels = ctx.base, ctx.head, ctx.title, ctx.body, ctx.labels
    text = full_body = body
    touched_files, is_pure_docs, merge_base = ctx.touched_files, ctx.is_pure_docs, ctx.merge_base
    diff_only, skip_stale_base = ctx.diff_only, ctx.skip_stale_base
    failures: List[str] = []
    if not is_pure_docs:
        try:
            failures.extend(_register_tool_failures(merge_base, head))
        except Exception as e:
            failures.append(f"(v) registerTool ratchet verification error: {e}")
    return failures
