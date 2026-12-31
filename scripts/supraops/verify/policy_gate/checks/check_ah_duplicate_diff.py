"""Policy Gate check (ah) — near-duplicate diff vs recently merged work.

Pre-merge gate (owner 2026-12-30, CEO-aimp sole owner). Two
byte-identical 76-file PRs merged the same day because nothing
compared a PR against other work. Here the PR's added-line set is
compared (Jaccard, thresholds externalized) against each of the
last N first-parent commits on the base; a near-duplicate fails
naming the merged commit. Git-only: no API, deterministic offline.
"""
from __future__ import annotations

from typing import List, Set

from ..context import PolicyContext
from .premerge_helpers import added_lines, git, require


def _normalized(lines: List[str], min_chars: int) -> Set[str]:
    return {
        " ".join(line.split())
        for line in lines
        if len(" ".join(line.split())) >= min_chars
    }


def check(ctx: PolicyContext) -> List[str]:
    if ctx.diff_only:
        return []
    block, failures = require(
        ctx, "ah", "duplicateLookbackCommits",
        "duplicateSimilarityThreshold", "duplicateMinSharedLines",
        "duplicateMinLineChars")
    if failures:
        return failures
    lookback = int(block["duplicateLookbackCommits"])
    threshold = float(block["duplicateSimilarityThreshold"])
    min_shared = int(block["duplicateMinSharedLines"])
    min_chars = int(block["duplicateMinLineChars"])
    mine: Set[str] = set()
    for lines in added_lines(ctx).values():
        mine |= _normalized(lines, min_chars)
    if len(mine) < min_shared:
        return []
    commits = git("rev-list", "--first-parent", f"-{lookback}",
                  ctx.merge_base).splitlines()
    for sha in commits:
        theirs = _normalized(
            [l[1:] for l in git("show", "--unified=0", "--format=",
                                 sha).splitlines()
             if l.startswith("+") and not l.startswith("+++")],
            min_chars,
        )
        if len(theirs) < min_shared:
            continue
        shared = len(mine & theirs)
        union = len(mine | theirs)
        similarity = shared / union if union else 0.0
        if shared >= min_shared and similarity >= threshold:
            subject = git("log", "-1", "--format=%s", sha).strip()
            failures.append(
                f"(ah) duplicate diff: {shared} added lines "
                f"({similarity:.0%} similar) duplicate recently "
                f"merged {sha[:9]} '{subject}' — one "
                "implementation, one home; consume the merged "
                "work or name the distinct residue"
            )
            break
    return failures
