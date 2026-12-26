"""Import-only delta clauses 2a/2 (#8112/#8758 slice 1).

Extracted verbatim from superseded_classify.py classify_delta.
Returns an outcome dict, False (fail closed), or None (not an
import-only delta; caller continues with census/evolved clauses).
"""
import re

from pr_closure.classify import IMPORT_RE, SPECIFIER_RE, import_symbols


def import_clause(hunks, all_added, all_removed, imported, merge_text,
                  merge_lines, result, absent_symbols):
    # Clause 2a: specifier-only line of a multiline import; symbols
    # are the hunk context identifiers.
    if all(SPECIFIER_RE.match(l) for l in all_added + all_removed):
        context_symbols = [
            re.sub(r"^type\s+", "", line.rstrip(","))
            for h in hunks
            for line in h["context"]
            if re.match(r"^(?:type\s+)?[A-Za-z_$][\w$]*,$", line)
        ]
        if context_symbols and all(
            s in imported
            or not re.search(rf"\b{re.escape(s)}\b", merge_text)
            for s in set(context_symbols)
        ):
            # Mixed obsolete+rewire is obsolete-import, never
            # import-rewire: any absent symbol must trip the
            # sensitive-path claim gate in the verifier.
            absent_symbols.update(
                s for s in set(context_symbols) if s not in imported
            )
            kind = "obsolete-import" if absent_symbols else "import-rewire"
            return result(
                kind,
                f"multiline import specifier only; context symbols "
                f"{sorted(set(context_symbols))} absent or imported in "
                "successor merge tree",
            )
        return None

    # Clause 2: import/export-from-only delta, judged by symbol.
    if all(IMPORT_RE.match(l) for l in all_added + all_removed):
        added_symbols = [s for l in all_added for s in import_symbols(l)]
        if not added_symbols:
            # Side-effect / removal-only import delta: covered iff the
            # added specifiers are gone or the removed ones stay gone.
            if all(merge_lines[l] > 0 for l in all_added) and all_added:
                return result(
                    "import-rewire",
                    "added import/export specifiers present in "
                    "successor merge tree",
                )
            if all(merge_lines[l] == 0 for l in all_removed):
                if all_added and all(merge_lines[l] == 0 for l in all_added):
                    absent_symbols.update(all_added)
                    return result(
                        "obsolete-import",
                        "side-effect import absent in successor merge tree",
                    )
                if not all_added:
                    return result(
                        "obsolete-import",
                        "removed import stays absent in successor merge tree",
                    )
            return False
        absent, rewired, dangling = [], [], []
        for symbol in added_symbols:
            if symbol in imported:
                rewired.append(symbol)
            elif not re.search(rf"\b{re.escape(symbol)}\b", merge_text):
                absent.append(symbol)
            else:
                dangling.append(symbol)  # used but not imported: FAIL
        if dangling:
            return False
        absent_symbols.update(absent)
        if rewired and not absent:
            return result(
                "import-rewire",
                f"symbols {sorted(set(rewired))} imported in successor "
                "merge tree (any specifier)",
            )
        if absent and not rewired:
            return result(
                "obsolete-import",
                f"symbols {sorted(set(absent))} absent/unused in "
                "successor merge tree",
            )
        return result(
            "obsolete-import",
            f"symbols rewired {sorted(set(rewired))}, obsolete "
            f"{sorted(set(absent))} in successor merge tree",
        )

    return None
