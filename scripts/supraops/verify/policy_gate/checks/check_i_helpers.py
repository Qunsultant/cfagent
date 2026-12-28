"""Policy Gate check (i) helpers — nested helpers extracted verbatim (#8758 slice 3)."""
import difflib
import json
import os
import posixpath
import re
import subprocess
from typing import Any, Dict, List, Optional, Set

from ..context import PolicyContext

def _is_test_file(path: str) -> bool:
    return path.startswith("tests/") or ".test." in path or ".spec." in path

def _test_names(content: str) -> List[str]:
    return [
        match.group(1).strip()
        for match in re.finditer(
            r"\b(?:it|test|describe)\s*\(\s*[\"'`]([^\"'`]+)[\"'`]",
            content,
        )
    ]

def _show(ref: str, path: str) -> Optional[str]:
    try:
        return subprocess.run(
            ["git", "show", f"{ref}:{path}"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=True,
        ).stdout
    except Exception:
        return None

def _exact_covers(old_names: List[str], new_names: List[str]) -> bool:
    # Every old title appears verbatim (as a multiset subset) in
    # the new file. Adding titles (a new describe wrapper, new
    # tests) does not break exactness — only losing one does.
    remaining = list(new_names)
    for old in old_names:
        if old in remaining:
            remaining.remove(old)
        else:
            return False
    return True

def _covers(old_names: List[str], new_names: List[str], fuzzy_ratio: float) -> bool:
    # Maximum bipartite matching: edge old->new when titles are
    # equal or fuzzy-similar. Passes only if every old title
    # matches a distinct new title.
    if not old_names:
        return False
    adjacency: List[List[int]] = []
    for old in old_names:
        edges = [
            j
            for j, new in enumerate(new_names)
            if old == new
            or difflib.SequenceMatcher(None, old, new).ratio() >= fuzzy_ratio
        ]
        adjacency.append(edges)
    match_to_old: List[int] = [-1] * len(new_names)

    def _augment(i: int, seen: List[bool]) -> bool:
        for j in adjacency[i]:
            if seen[j]:
                continue
            seen[j] = True
            if match_to_old[j] == -1 or _augment(match_to_old[j], seen):
                match_to_old[j] = i
                return True
        return False

    for i in range(len(old_names)):
        if not _augment(i, [False] * len(new_names)):
            return False
    return True


# Batched-rename guard (2026-12-14): per-file delete commits on a
# stale branch fire one workflow run (and failure email) each.
# Paired archive moves (2026-12-16, owner): a delete-only commit
# whose path reappears with identical content at the mirrored
# archive/ path in the same PR is a rename, not a deletion —
# snapshot publishing cannot batch the rename, so the guard
# recognizes the pair. A deprecation header prepended to the
# otherwise-identical copy also pairs (gitops §22 header
# standard; #7847 proved identical-only pairing steals the
# rename pairing from the live successor and trips AOP).
# Body-edited archive copies do not pair.
def _paired_archive_move(deleted: str, merge_base: str, head: str) -> bool:
    _stem, _dot, _ext = deleted.rpartition(".")
    _candidates = {
        f"archive/{deleted}",
        f"archive/{_stem}.deprecated.{_ext}" if _dot else f"archive/{deleted}.deprecated",
        f"{_stem}.deprecated.{_ext}" if _dot else f"{deleted}.deprecated",
    }
    if deleted.startswith("archive/archive/"):
        _candidates.add(deleted[len("archive/"):])
    _old = _show(merge_base, deleted)
    if _old is None:
        return False
    if deleted.startswith("archive/archive/"):
        if _show(head, deleted[len("archive/"):]) is not None:
            return True
    # Not gated on added_all: git rename detection (-M) pairs
    # identical copies itself, so they never appear as adds.
    def _pairs(content):
        if content is None:
            return False
        if content == _old:
            return True
        if not content.endswith(_old):
            return False
        prefix = content[: -len(_old)] if _old else content
        # Header-only: comment lines/block + whitespace, and it
        # must carry the deprecation marker.
        if "@" + "deprecated" not in prefix:
            return False
        stripped = re.sub(r"/\*.*?\*/", "", prefix, flags=re.S)
        stripped = re.sub(r"(?m)^\s*(//|#|<!--|-->).*$", "", stripped)
        return stripped.strip() == ""
    return any(_pairs(_show(head, candidate)) for candidate in _candidates)
