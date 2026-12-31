"""Import-only delta clauses 2a/2 (#8112/#8758, #8843 E1/E2/E3).

A multiline import/export block is one statement (statement_hunks
collapses hunk fragments, physical delta-line counts stay with the
caller). Identity is the exported name: a rewire may rename the
local alias only when the old local usage is absent/renamed, and a
same-local/different-exported binding is dangling, never rewired.
Side-effect and export-star statements are judged by specifier.
A surviving relative specifier must resolve in the successor tree
path set when supplied; bare externals are allowed config-free.

import_clause returns an outcome dict, False (fail closed), or
None (not an import-only delta; caller continues).
"""
from collections import Counter

from pr_closure.classify import (
    SPECIFIER_RE,
    parse_binding_spec,
    parse_module_statement,
)
from pr_closure.classify_import_hunks import (
    _extract_statements, _statement_key, statement_hunks,
)
from pr_closure.classify_import_merge import (
    MergeImports, _normalize_tree_paths,
)


def import_clause(hunks, all_added, all_removed, imported, merge_text,
                  merge_lines, result, absent_symbols,
                  merge_imports=None, base_text=""):
    if merge_imports is None:
        merge_imports = MergeImports("", [merge_text])

    # Clause 2a fallback: specifier-only lines whose context
    # symbols statement_hunks could not complete. Context binding
    # specs keep exported/local identity, trailing comma optional.
    if (all_added or all_removed) and all(
        SPECIFIER_RE.match(line) for line in all_added + all_removed
    ):
        context_bindings = [
            binding
            for hunk in hunks
            for line in hunk["context"]
            if (binding := parse_binding_spec(line)) is not None
        ]
        if context_bindings:
            statement = {
                "kind": "import",
                "specifier": None,
                "bindings": context_bindings,
            }
            verdict, absent, _ = merge_imports.judge(statement)
            if verdict == "dangling":
                return False
            absent_symbols.update(absent)
            kind = "obsolete-import" if absent else "import-rewire"
            return result(
                kind,
                "multiline import specifier only; context exported "
                f"identities {sorted(b['exported'] for b in context_bindings)} "
                "absent or imported in successor merge tree",
            )
        return None

    # Clause 2: import/export statement-only delta, judged by
    # exported identity (E1), statement as one unit (E2).
    added_statements = [parse_module_statement(l) for l in all_added]
    removed_statements = [parse_module_statement(l) for l in all_removed]
    if not (all_added or all_removed):
        return None
    if any(s is None for s in added_statements + removed_statements):
        return None
    # Net identical added+removed statements (moved import).
    removed_keys = Counter(
        _statement_key(s, merge_imports.path) for s in removed_statements
    )
    net_added = []
    for statement in added_statements:
        key = _statement_key(statement, merge_imports.path)
        if removed_keys[key] > 0:
            removed_keys[key] -= 1
        else:
            net_added.append(statement)
    net_removed = []
    added_keys = Counter(
        _statement_key(s, merge_imports.path) for s in added_statements
    )
    for statement in removed_statements:
        key = _statement_key(statement, merge_imports.path)
        if added_keys[key] > 0:
            added_keys[key] -= 1
        else:
            net_removed.append(statement)

    absent, rewired_names = [], []
    for statement in net_added:
        verdict, names, _ = merge_imports.judge(statement)
        if verdict == "dangling":
            return False
        absent.extend(names)
        rewired_names.extend(
            b["exported"] for b in statement.get("bindings") or []
            if b["exported"] not in names
        )
        if not statement.get("bindings") and verdict == "rewired":
            rewired_names.append(statement.get("specifier"))
    for statement in net_removed:
        if not merge_imports.removed_covered(statement, base_text):
            return False
    absent_symbols.update(absent)
    if absent:
        return result(
            "obsolete-import",
            f"exported identities/specifiers {sorted(set(absent))} "
            "absent/unused in successor merge tree"
            + (
                f"; rewired {sorted(set(rewired_names))}"
                if rewired_names else ""
            ),
        )
    if net_added:
        return result(
            "import-rewire",
            f"exported identities {sorted(set(rewired_names))} "
            "imported in successor merge tree (any alias/specifier, "
            "old local usage absent or renamed)",
        )
    # Removed-only delta whose binding local is still used in the
    # successor text is not obsolete: multiplicity/evolved judging
    # owns it (removed generic line, surviving usage). Obsolete
    # requires the local usage gone too; sensitive discard of an
    # unused import stays obsolete-import fail-closed.
    import re as _re

    kept, in_block = [], False
    for line in merge_text.splitlines():
        if _re.match(r"^\s*(import|export)\b.*\{\s*$", line):
            in_block = True
            continue
        if in_block:
            if _re.match(r"^\s*\}\s*from\b", line):
                in_block = False
            continue
        if parse_module_statement(line.strip()) is None and not _re.match(
            r"^\s*(import|export)\b", line
        ):
            kept.append(line)
    non_import = "\n".join(kept)
    if any(
        _re.search(rf"\b{_re.escape(binding['local'])}\b", non_import)
        for statement in net_removed
        for binding in statement.get("bindings") or []
    ):
        return None
    return result(
        "obsolete-import",
        "removed import/export statement stays absent in successor "
        "merge tree",
    )
