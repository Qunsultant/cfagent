"""Old-delta classification orchestration (#8112/#8758 slice 1).

Clause order and verdicts are behavior-identical to
superseded_classify.py classify_delta; clauses live in
classify_import.py (2a/2) and classify_evolved.py (3+5).
"""
import re
from collections import Counter

from pr_closure.classify import (
    census_key,
    imported_symbols,
    is_comment,
    parse_hunks,
)
from pr_closure.classify_evolved import evolved_covered
from pr_closure.classify_import import import_clause


def classify_delta(path, patch, merge_texts, base_text="",
                   added_only=False, old_head_text=""):
    # Added-only (#8878): every old added line covered in the
    # successor merge tree; removed lines not judged (composed
    # delta retained successor/main evolution). Deletion-only
    # delta is never covered by this mode.
    hunks = parse_hunks(patch)
    if not merge_texts:
        return None
    if not hunks:
        delta = [
            raw[1:].strip()
            for raw in (patch or "").splitlines()
            if raw[:1] in "+-" and not raw.startswith(("+++", "---"))
            and raw[1:].strip()
        ]
        if delta and all(is_comment(line) for line in delta):
            return {
                "kind": "successor-evolved",
                "evidence": "successor-evolved: comment-only old-delta "
                "hunk(s) (1 hunk, 1 delta line) stripped",
                "hunks_total": 1,
                "hunks_covered": 1,
                "delta_lines_total": 1,
                "delta_lines_covered": 1,
            }
        return None
    merge_text = "\n".join(merge_texts)
    merge_lines = Counter(
        line.strip() for text in merge_texts for line in text.splitlines()
    )
    base_lines = Counter(
        line.strip() for line in (base_text or "").splitlines()
    )
    imported = imported_symbols(merge_text)
    merge_census_keys = {
        key
        for text in merge_texts
        for line in text.splitlines()
        if (key := census_key(line.strip())) is not None
    }
    all_added = [l for h in hunks for l in h["added"]]
    all_removed = [l for h in hunks for l in h["removed"]]
    lines_total = len(all_added) + len(all_removed)
    if lines_total == 0:
        return None
    if added_only and not all_added:
        return None

    absent_symbols = set()

    def result(kind, detail):
        return {
            "absent_symbols": sorted(absent_symbols),
            "kind": kind,
            "evidence": (
                f"{kind}: all {len(hunks)} old-delta hunk(s) "
                f"({lines_total} substantive delta lines) {detail}"
                + (
                    "; added-lines only, removed lines retained "
                    "by successor/main evolution not judged"
                    if added_only else ""
                )
            ),
            "hunks_total": len(hunks),
            "hunks_covered": len(hunks),
            "delta_lines_total": lines_total,
            "delta_lines_covered": lines_total,
        }

    outcome = import_clause(
        hunks, all_added, [] if added_only else all_removed,
        imported, merge_text, merge_lines,
        result, absent_symbols,
    )
    if outcome is False:
        return None
    if outcome is not None:
        return outcome

    # Clause 4: census/count-only delta, same key, value may differ.
    census_keys = []
    census_only = True
    for line in (all_added if added_only
                 else all_added + all_removed):
        key = census_key(line)
        if not key:
            census_only = False
            break
        census_keys.append(key)
    if census_only and census_keys:
        if all(key in merge_census_keys for key in set(census_keys)):
            return result(
                "census-evolved",
                f"keys {sorted(set(census_keys))} present in successor "
                "merge tree (values may differ)",
            )
        # key absent: fall through to evolved; still FAIL if uncovered

    if not evolved_covered(
        hunks, merge_text, merge_lines, base_lines, imported,
        merge_census_keys, absent_symbols,
        added_only=added_only,
        old_head_lines=(
            Counter(
                line.strip()
                for line in (old_head_text or "").splitlines()
            ) if added_only else None
        ),
    ):
        return None
    return result(
        "successor-evolved",
        (
            f"absent symbols {sorted(absent_symbols)}; "
            if absent_symbols
            else ""
        )
        + "covered in successor merge tree union (evolved v2: "
        "comment-stripped, multiplicity-aware, import-by-symbol, "
        "census-key, same-site anchor)",
    )


