"""Policy Gate check (z) — archive convergence, ported verbatim from current main policy_gate.py (#8758 slice 3 reconform)."""
import hashlib
import json
import os
import posixpath
import re
import subprocess
from typing import Any, Dict, List, Optional, Set

from ..context import PolicyContext
from .check_u_helpers import _contents_at

_ARCHIVE_MARKER_RE = re.compile(
    r'superseded-by"?\s*[:=]\s*"?([^\s"\'`)\],;]+)'
)


def _archive_census(ref: str) -> Dict[str, Any]:
    """Derived archive census at a ref (#8290 census, gate-enforced).

    Same definitions as scripts/ci/archive-census.mjs (canonical
    superseded-by marker, successor exists, successor not deprecated),
    plus doubleArchive (archive/archive/** copies). Counts derive from
    the tree at the ref — no stored baseline a PR can raise to pass.
    """
    listing = subprocess.run(
        ["git", "ls-tree", "-r", "--name-only", ref, "archive"],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    ).stdout
    entries = [p for p in listing.splitlines() if p.startswith("archive/")]
    all_files = set(
        subprocess.run(
            ["git", "ls-tree", "-r", "--name-only", ref],
            capture_output=True, text=True, encoding="utf-8", errors="replace",
        ).stdout.splitlines()
    )
    markers: Dict[str, str] = {}
    grep = subprocess.run(
        ["git", "grep", "-I", "-E",
         r'superseded-by"?[[:space:]]*[:=]', ref, "--", "archive"],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    )
    lines = []
    for raw in grep.stdout.splitlines():
        rest = raw[len(ref) + 1:] if raw.startswith(ref + ":") else raw
        path, sep, line = rest.partition(":")
        if sep and path.startswith("archive/"):
            lines.append(f"{path}\t{line}")
    for raw in lines:
        path, _, line = raw.partition("\t")
        if path in markers or path not in entries:
            continue
        match = _ARCHIVE_MARKER_RE.search(line)
        if match:
            markers[path] = match.group(1).rstrip(".:")
    successors = sorted({s for s in markers.values() if s in all_files})
    successor_heads = _contents_at(ref, successors)
    per_entry: Dict[str, Optional[str]] = {}
    unmarked = missing = deprecated_successor = 0
    for path in entries:
        successor = markers.get(path)
        if not successor:
            unmarked += 1
            per_entry[path] = "unmarked"
        elif successor not in all_files:
            missing += 1
            per_entry[path] = f"missing successor {successor}"
        elif (
            successor.startswith("archive/")
            or ".deprecated." in successor
            or re.search(
                # Canonical self-declaration only: prose mentioning
                # superseded-by in a live home is not a deprecation.
                r"@deprecated[^\n]*superseded-by\s*[:=]",
                successor_heads.get(successor, "")[:4096],
            )
        ):
            deprecated_successor += 1
            per_entry[path] = f"deprecated successor {successor}"
        else:
            per_entry[path] = None
    return {
        "entries": len(entries),
        "unmarked": unmarked,
        "missingSuccessor": missing,
        "successorLess": unmarked + missing,
        "deprecatedSuccessor": deprecated_successor,
        "doubleArchive": sum(
            1 for p in entries if p.startswith("archive/archive/")
        ),
        "perEntry": per_entry,
    }


def _archive_convergence_failures(merge_base: str, head: str) -> List[str]:
    """Check (z): archive convergence (owner 2026-12-27, SupraOne).

    Archive/deprecate is proof, not a label: every archive entry a PR
    adds, renames to, or modifies must carry the canonical
    superseded-by marker naming a successor that exists on head and
    is itself live (not archived/deprecated), and may never be a
    double-archive copy. The derived census (successorLess,
    deprecatedSuccessor, doubleArchive) never increases base->head,
    so archived-without-successor debt only shrinks toward zero and
    no stored baseline can be raised in the same PR to pass.
    """
    failures: List[str] = []
    base_census = _archive_census(merge_base)
    head_census = _archive_census(head)
    for metric in ("successorLess", "deprecatedSuccessor", "doubleArchive"):
        if head_census[metric] > base_census[metric]:
            failures.append(
                f"(z) archive convergence: {metric} increased "
                f"{base_census[metric]}->{head_census[metric]} — "
                "archived entries name a live successor with the "
                "canonical superseded-by marker, double-archive "
                "copies are deleted not added, and successor-less "
                "debt only shrinks toward zero (SupraOne, #8287)"
            )
    status = subprocess.run(
        ["git", "diff", "--name-status", "-M", f"{merge_base}...{head}"],
        capture_output=True, text=True, encoding="utf-8",
        errors="replace", check=True,
    ).stdout.splitlines()
    touched_archive: List[str] = []
    for line in status:
        parts = line.split("\t")
        if parts[0].startswith("R") and len(parts) == 3:
            target = parts[2]
        elif parts[0] in ("A", "M") and len(parts) == 2:
            target = parts[1]
        else:
            continue
        if target.startswith("archive/"):
            touched_archive.append(target)
    for path in sorted(set(touched_archive)):
        if path.startswith("archive/archive/"):
            failures.append(
                f"(z) archive convergence: {path} is a double-archive "
                "copy — already-archived paths stay at their single "
                "archive/ home, marker updated in place, never "
                "path-mirrored under archive/archive/ (SupraOne, #8287)"
            )
            continue
        problem = head_census["perEntry"].get(path, "unmarked")
        if problem:
            failures.append(
                f"(z) archive convergence: {path} is {problem} — "
                "archive only on proof: canonical superseded-by: "
                "<live successor path> naming a successor that exists "
                "and is not itself deprecated/archived (SupraOne, #8287)"
            )
    return failures


def check(ctx: PolicyContext) -> List[str]:
    failures: List[str] = []
    # Runs whenever the archive tree is touched, pure-docs or not:
    # an archive/docs markdown entry still owes successor proof.
    if not ctx.is_pure_docs or any(
        f.startswith("archive/") for f in ctx.touched_files
    ):
        try:
            failures.extend(_archive_convergence_failures(ctx.merge_base, ctx.head))
        except Exception as e:
            failures.append(f"(z) archive convergence verification error: {e}")
    return failures
