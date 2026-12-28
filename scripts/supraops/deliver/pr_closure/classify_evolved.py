"""Evolved-v2 clauses 3+5 (#8112/#8758 slice 1).

Extracted verbatim from superseded_classify.py classify_delta.
True iff every old-delta hunk is covered; absent_symbols is
mutated with structured absent import symbols (#8475).
"""
import re

from pr_closure.classify import (
    IDENT_RE,
    IMPORT_RE,
    KEYWORDS,
    census_key,
    import_symbols,
    target_of,
)


def evolved_covered(hunks, merge_text, merge_lines, base_lines,
                    imported, merge_census_keys, absent_symbols,
                    added_only=False, old_head_lines=None):
    # Clauses 3+5: evolved v2 per hunk.
    for hunk in hunks:
        for line in hunk["added"]:
            bare_first = re.match(
                r"^\)\.(toBe|toEqual|toHaveLength|toBeGreaterThan|toBeLessThan)\(\s*\d[\d_]*\s*\);?$", line
            )
            if bare_first:
                # Exact-generic bypass closed: a bare closing present in
                # merge may belong to a different assertion. Site-key it.
                items_b = hunk.get("items") or []
                preceding_b = [
                    text for kind_i, text in items_b[: next(
                        (i for i, (k, tx) in enumerate(items_b)
                         if k == "added" and tx == line), len(items_b))]
                    if kind_i == "context"
                ]
                site_b = None
                for ctx in reversed(preceding_b):
                    m_b = re.search(r"expect\(\s*([A-Za-z_$][\w$]*)", ctx)
                    if m_b:
                        site_b = m_b.group(1); break
                if site_b and re.search(
                    rf"expect\(\s*{re.escape(site_b)}\b(?:(?!expect\().){{0,200}}?\.{bare_first.group(1)}\(",
                    merge_text, re.S,
                ):
                    continue
                return False
            if merge_lines[line] > 0 and (
                not added_only or old_head_lines is None
                or merge_lines[line] >= old_head_lines[line]
            ):
                # Added-only exact coverage is multiplicity-aware
                # vs old head: one surviving copy never proves a
                # second added occurrence was absorbed (#8878).
                continue
            if IMPORT_RE.match(line):
                symbols = import_symbols(line)
                if symbols and all(
                    s in imported
                    or not re.search(rf"\b{re.escape(s)}\b", merge_text)
                    for s in symbols
                ):
                    # Structured absent symbols in EVERY clause, so the
                    # sensitive gate cannot be bypassed via evolved.
                    absent_symbols.update(
                        s for s in symbols if s not in imported
                    )
                    continue
                return False
            # Multiline count closing: key by preceding expect(site)
            # context in the hunk; merge must carry same site + matcher.
            bare = re.match(r"^\)\.(toBe|toEqual|toHaveLength)\(\s*\d+\s*\);?$", line)
            if bare:
                items = hunk.get("items") or []
                preceding = [
                    text for kind_i, text in items[: next(
                        (i for i, (k, t) in enumerate(items)
                         if k == "added" and t == line), len(items))]
                    if kind_i == "context"
                ]
                site = None
                for ctx in reversed(preceding):
                    m = re.search(r"expect\(\s*([A-Za-z_$][\w$]*)", ctx)
                    if m:
                        site = m.group(1)
                        break
                if site and re.search(
                    rf"expect\(\s*{re.escape(site)}\b(?:(?!expect\().){{0,200}}?\.{bare.group(1)}\(",
                    merge_text, re.S,
                ):
                    continue
                return False
            # Multiline import open/close lines: symbols are context.
            if re.match(r"^(?:import|export)\s*(?:type\s*)?\{?$", line) or line in ("} from",):
                ctx_symbols = [
                    re.sub(r"^type\s+", "", c.rstrip(","))
                    for c in hunk["context"]
                    if re.match(r"^(?:type\s+)?[A-Za-z_$][\w$]*,$", c)
                ]
                if ctx_symbols and all(
                    sym in imported
                    or not re.search(rf"\b{re.escape(sym)}\b", merge_text)
                    for sym in set(ctx_symbols)
                ):
                    absent_symbols.update(
                        sym for sym in set(ctx_symbols) if sym not in imported
                    )
                    continue
                return False
            key = census_key(line)
            if key and key in merge_census_keys:
                continue
            # Clause 5 same-site: unique anchor + removed absent +
            # shared identifier between added and removed/context.
            items = hunk.get("items") or []
            adjacent = [
                items[i + d][1]
                for i, (kind_i, text_i) in enumerate(items)
                if kind_i == "added" and text_i == line
                for d in (-1, 1)
                if 0 <= i + d < len(items) and items[i + d][0] == "context"
            ]
            anchors = [c for c in adjacent if merge_lines[c] == 1]
            removed_absent = all(
                merge_lines[r] == 0 for r in hunk["removed"]
            )
            shared = (
                set(IDENT_RE.findall(line)) - KEYWORDS
            ) & set(
                IDENT_RE.findall(" ".join(hunk["removed"] + anchors))
            )
            added_target = target_of(line)
            removed_targets = {
                target_of(r) for r in hunk["removed"]
            } - {None}
            if (
                anchors
                and removed_absent
                and shared
                and added_target is not None
                and added_target in removed_targets
            ):
                continue
            return False
        # Added-only (#8878): removed lines are successor/main
        # evolution retained in the merge tree, not judged here.
        # Deletion-only delta never reaches this clause (caller
        # and classify_delta both require an added line).
        for line in ([] if added_only else hunk["removed"]):
            if merge_lines[line] == 0:
                continue
            if IMPORT_RE.match(line):
                symbols = import_symbols(line)
                if symbols and all(s not in imported for s in symbols):
                    continue
                if merge_lines[line] < base_lines[line]:
                    continue
                return False
            if re.match(r"^\)\.(toBe|toEqual|toHaveLength|toBeGreaterThan|toBeLessThan)\(\s*\d[\d_]*\s*\);?$", line):
                # Covered only when the same hunk's added bare closing
                # was site-keyed above; a removed-only bare closing is
                # unproven (could be a deleted different assertion).
                if any(re.match(r"^\)\.(toBe|toEqual|toHaveLength|toBeGreaterThan|toBeLessThan)\(", a) for a in hunk["added"]):
                    continue
                return False
            if re.match(r"^(?:import|export)\s*(?:type\s*)?\{?$", line):
                continue  # import block restructured; added side judged
            # Multiplicity-aware: one occurrence removed vs old base
            # covers a generic line still present elsewhere.
            if base_lines[line] > 0 and merge_lines[line] < base_lines[line]:
                continue
            key = census_key(line)
            if key and key in merge_census_keys:
                continue
            return False
    return True
