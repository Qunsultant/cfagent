"""Evolved-v2 clauses 3+5 (#8112/#8758, #8843 J5 + rewrap).

True iff every old-delta hunk is covered; absent_symbols is
mutated with structured absent import identities (#8475).
Same-site anchor and evolved site must co-occur in ONE successor
text (J5: never joined across joint trees); exact multiplicity
is per-tree max. Long lines are covered by normalized token
containment in one text (rewrap/superset, changed token fails).
Import statement units are judged by exported identity (E1/E2).
"""
import itertools
import re
from collections import Counter

from pr_closure.classify import (
    IDENT_RE,
    KEYWORDS,
    census_key,
    code_tokens,
    is_long_json_entry,
    json_entry_superset_count,
    parse_binding_spec,
    parse_module_statement,
    target_of,
    token_containment_count,
)
from pr_closure.classify_import import MergeImports

_BARE_COUNT_RE = re.compile(
    r"^\)\.(toBe|toEqual|toHaveLength|toBeGreaterThan|toBeLessThan)"
    r"\(\s*\d[\d_]*\s*\);?$"
)


def _rename_variants(line, rename_candidates):
    """Line variants with old import locals substituted by their
    successor alias (renamed usage, #8843 E1)."""
    locals_present = [
        local for local in (rename_candidates or {})
        if re.search(rf"\b{re.escape(local)}\b", line)
    ]
    if not locals_present:
        return [line]
    variants = []
    choices = [
        sorted(rename_candidates[local]) for local in locals_present
    ]
    for combo in itertools.product(*choices):
        variant = line
        for local, successor in zip(locals_present, combo):
            variant = re.sub(
                rf"\b{re.escape(local)}\b", successor, variant
            )
        variants.append(variant)
        if len(variants) >= 8:
            break
    return variants


def evolved_covered(hunks, merge_text, merge_lines, base_lines,
                    imported, merge_census_keys, absent_symbols,
                    added_only=False, old_head_lines=None,
                    merge_texts=None, merge_imports=None, base_text="",
                    rename_candidates=None, added_statement_keys=None,
                    sensitive=False):
    texts = list(merge_texts) if merge_texts else [merge_text]
    if merge_imports is None:
        merge_imports = MergeImports("", texts)
    per_text_lines = [
        Counter(line.strip() for line in text.splitlines())
        for text in texts
    ]
    per_text_tokens = [code_tokens(text) for text in texts]

    def token_count(line, contiguous=False):
        # Per-text max, never joined/summed across joint trees.
        return max(
            (
                token_containment_count(tokens, line, contiguous)
                for tokens in per_text_tokens
            ),
            default=0,
        )

    def bare_count_covered(hunk, line):
        bare = _BARE_COUNT_RE.match(line)
        if not bare:
            return None
        items = hunk.get("items") or []
        preceding = [
            text for kind_i, text in items[: next(
                (i for i, (k, tx) in enumerate(items)
                 if k == "added" and tx == line), len(items))]
            if kind_i == "context"
        ]
        site = None
        for ctx in reversed(preceding):
            match = re.search(r"expect\(\s*([A-Za-z_$][\w$]*)", ctx)
            if match:
                site = match.group(1)
                break
        if site and any(
            re.search(
                rf"expect\(\s*{re.escape(site)}\b"
                rf"(?:(?!expect\().){{0,200}}?\.{bare.group(1)}\(",
                text, re.S,
            )
            for text in texts  # site+matcher in ONE text (J5)
        ):
            return True
        return False

    for hunk in hunks:
        for line in hunk["added"]:
            bare = None if sensitive else bare_count_covered(hunk, line)
            if bare is not None:
                # Exact-generic bypass closed: a bare closing present
                # in merge may belong to a different assertion.
                if bare:
                    continue
                return False
            # Statement units judge by exported identity first: an
            # exact surviving import with an unresolved relative
            # specifier is dangling, never exact-covered (E3).
            statement = parse_module_statement(line)
            if statement is not None:
                verdict, absent, _ = merge_imports.judge(statement)
                if verdict == "dangling":
                    return False
                absent_symbols.update(absent)
                continue
            variants = _rename_variants(line, rename_candidates)
            required = (
                old_head_lines[line] if old_head_lines is not None else 1
            )
            if any(
                merge_lines[variant] > 0
                and (
                    old_head_lines is None
                    or merge_lines[variant] >= required
                )
                for variant in variants
            ):
                # Exact coverage is multiplicity-aware vs old head
                # and per-tree max: one surviving copy never proves
                # a second added occurrence was absorbed (#8878).
                continue
            # Multiline import open/close fragment fallback (blocks
            # normally collapse to one statement unit upstream):
            # context binding specs, trailing comma optional.
            if re.match(
                r"^(?:import|export)\s*(?:type\s*)?\{?$", line
            ) or line in ("} from",):
                bindings = [
                    binding for ctx in hunk["context"]
                    if (binding := parse_binding_spec(ctx)) is not None
                ]
                if bindings:
                    verdict, absent, _ = merge_imports.judge({
                        "kind": "import",
                        "specifier": None,
                        "bindings": bindings,
                    })
                    if verdict != "dangling":
                        absent_symbols.update(absent)
                        continue
                return False
            # Long-line rewrap/superset by normalized token
            # containment in one text; changed token never matches.
            if any(
                token_count(variant) >= max(required, 1)
                for variant in variants
            ):
                continue
            # Long JSON string entry (#8964 A2): covered only by a
            # same-key command superset in one text; never by the
            # census key alone (key excludes ':', quoted script is
            # one token) or same-site. Removed lines unchanged.
            if is_long_json_entry(line):
                if json_entry_superset_count(
                    texts, line
                ) >= max(required, 1):
                    continue
                return False
            key = census_key(line)
            if key and key in merge_census_keys and not sensitive:
                continue
            # Clause 5 same-site: unique anchor + evolved site in
            # ONE text (J5) + removed absent + shared identifier
            # between added and removed/context + same target.
            items = hunk.get("items") or []
            # Anchors are context lines ADJACENT to the delta block
            # (immediately before the first removed/added line or
            # immediately after the last): an anchor elsewhere in
            # the hunk does not prove the same site (#8112 CAIO
            # negative: anchor separated by another context line).
            delta_idx = [
                i for i, (kind_i, _) in enumerate(items)
                if kind_i in ("added", "removed")
            ]
            adjacent = []
            if delta_idx:
                for i in (delta_idx[0] - 1, delta_idx[-1] + 1):
                    if 0 <= i < len(items) and items[i][0] == "context":
                        adjacent.append(items[i][1])
            if not adjacent:
                adjacent = [
                    text_i for kind_i, text_i in items
                    if kind_i == "context"
                ] if not items else []
            added_target = target_of(line)
            removed_targets = {
                target_of(r) for r in hunk["removed"]
            } - {None}
            shared = (
                set(IDENT_RE.findall(line)) - KEYWORDS
            ) & set(
                IDENT_RE.findall(" ".join(hunk["removed"] + adjacent))
            )
            removed_absent_global = all(
                merge_lines[r] == 0 for r in hunk["removed"]
            )
            same_site = False
            if (
                added_target is not None
                and added_target in removed_targets
                and shared
                and removed_absent_global
            ):
                for text, text_lines, tokens in zip(
                    texts, per_text_lines, per_text_tokens
                ):
                    anchors = [
                        ctx for ctx in adjacent if text_lines[ctx] == 1
                    ]
                    if not anchors:
                        continue
                    if any(
                        token_containment_count(tokens, r, contiguous=True)
                        for r in hunk["removed"]
                    ):
                        continue
                    site_present = any(
                        target_of(candidate.strip()) == added_target
                        for candidate in text.splitlines()
                    )
                    if site_present:
                        same_site = True
                        break
            if same_site and not sensitive:
                continue
            return False
        # Added-only (#8878): removed lines are successor/main
        # evolution retained in the merge tree, not judged here.
        for line in ([] if added_only else hunk["removed"]):
            statement = parse_module_statement(line)
            if statement is not None:
                if merge_imports.removed_covered(statement, base_text):
                    continue
                return False
            if merge_lines[line] == 0 and token_count(
                line, contiguous=True
            ) == 0:
                continue
            if _BARE_COUNT_RE.match(line):
                # Covered only when the same hunk's added bare
                # closing was site-keyed above; a removed-only bare
                # closing is unproven.
                if any(_BARE_COUNT_RE.match(a) for a in hunk["added"]):
                    continue
                return False
            if re.match(r"^(?:import|export)\s*(?:type\s*)?\{?$", line):
                continue  # import block restructured; added side judged
            key = census_key(line)
            if key and key in merge_census_keys and not sensitive:
                continue
            # A removed long line still present rewrapped (exact
            # token sequence) in a successor text is not removed,
            # unless its multiplicity fell vs the old base.
            present = max(merge_lines[line], token_count(
                line, contiguous=True
            ))
            if base_lines[line] > 0 and present < base_lines[line]:
                continue
            if present == 0:
                continue
            return False
    return True
