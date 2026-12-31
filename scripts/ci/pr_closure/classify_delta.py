"""Old-delta classification orchestration (#8112/#8758, #8843).

Clauses live in classify_import.py (2a/2) and classify_evolved.py
(3+5). Multiline import/export blocks collapse to one statement
unit for judging; delta-line totals stay physical.

tree_paths (optional, backward compatible): successor tree path
set for relative-specifier resolution (#8843 E3) -- either a flat
iterable of paths applying to every merge text, or per-text
iterables aligned with merge_texts. The bundle slice should pass
each successor's tree paths aligned with its merge text; until
it does, resolution is not judged and behaviour is unchanged.
Bare external specifiers are always allowed config-free.
"""
from collections import Counter

from pr_closure.classify import (
    census_key,
    imported_symbols,
    is_comment,
    is_long_json_entry,
    parse_hunks,
    parse_module_statement,
)
from pr_closure.classify_evolved import evolved_covered
from pr_closure.classify_import import (
    MergeImports,
    import_clause,
    statement_hunks,
)
from pr_closure.parsers import is_sensitive_path


def classify_delta(path, patch, merge_texts, base_text="",
                   added_only=False, old_head_text="", tree_paths=None):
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
    # Multiplicity is per-tree max, never summed across joint trees:
    # one copy in each of two successor trees does not absorb a
    # two-copy added line (#8843 false-PASS guard).
    merge_lines = Counter()
    for text in merge_texts:
        for line, count in Counter(
            line.strip() for line in text.splitlines()
        ).items():
            merge_lines[line] = max(merge_lines[line], count)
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
    # Physical delta lines count fragments; judged units collapse
    # a multiline import/export block to one statement (E2).
    physical_added = [l for h in hunks for l in h["added"]]
    physical_removed = [l for h in hunks for l in h["removed"]]
    lines_total = len(physical_added) + len(physical_removed)
    if lines_total == 0:
        return None
    judged_hunks = statement_hunks(hunks, path)
    all_added = [l for h in judged_hunks for l in h["added"]]
    all_removed = [l for h in judged_hunks for l in h["removed"]]
    if added_only and not physical_added:
        return None
    merge_imports = MergeImports(path, merge_texts, tree_paths)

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
        judged_hunks, all_added, [] if added_only else all_removed,
        imported, merge_text, merge_lines,
        result, absent_symbols,
        merge_imports=merge_imports, base_text=base_text,
    )
    if outcome is False:
        return None
    if outcome is not None:
        return outcome

    # Sensitive (security/money) paths: import-only rewire and
    # exact/token-contained body lines absorb; evolved-away body
    # (census value change, same-site, bare-count site) never does.
    sensitive = is_sensitive_path(path)

    # Clause 4: census/count-only delta, same key, value may differ.
    # A long JSON string added entry (#8964 A2) is never census-only:
    # evolved judging must prove its command superset, so a gen-only
    # changed value cannot pass on the key alone.
    census_keys = []
    census_only = not any(
        is_long_json_entry(line) for line in all_added)
    for line in (all_added if added_only
                 else all_added + all_removed):
        key = census_key(line)
        if not key:
            census_only = False
            break
        census_keys.append(key)
    if census_only and census_keys and not sensitive:
        if all(key in merge_census_keys for key in set(census_keys)):
            return result(
                "census-evolved",
                f"keys {sorted(set(census_keys))} present in successor "
                "merge tree (values may differ)",
            )
        # key absent: fall through to evolved; still FAIL if uncovered

    # Renamed import locals: successor alias for each rewired
    # exported identity, so renamed usage lines can be covered.
    rename_candidates = {}
    for line in all_added:
        statement = parse_module_statement(line)
        if statement is None:
            continue
        _, _, renames = merge_imports.judge(statement)
        for local, successors in renames.items():
            rename_candidates.setdefault(local, set()).update(successors)

    if not evolved_covered(
        judged_hunks, merge_text, merge_lines, base_lines, imported,
        merge_census_keys, absent_symbols,
        added_only=added_only,
        old_head_lines=(
            Counter(
                line.strip()
                for line in (old_head_text or "").splitlines()
            ) if old_head_text else base_lines + Counter(physical_added)
        ),
        merge_texts=merge_texts,
        merge_imports=merge_imports,
        base_text=base_text,
        rename_candidates=rename_candidates,
        sensitive=sensitive,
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
        "comment-stripped, multiplicity-aware per tree, "
        "import-by-exported-identity, census-key, same-site "
        "anchor+site in one text, long-line token containment)",
    )
