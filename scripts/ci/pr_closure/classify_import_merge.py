"""Successor merge-tree import index, clause 2a/2 (#8843 E1/E3).

Split out of classify_import.py (config module-line-bound contract);
classify_import re-exports every name here. Identity is the
exported name; a surviving relative specifier must resolve in
the successor tree path set when one is supplied.
"""
import re

from pr_closure.classify import (
    blank_comments,
    canonical_specifier,
    deprecated_archive_mirror,
    module_statements,
    specifier_resolves,
)
from pr_closure.classify_import_hunks import _statement_key


def _normalize_tree_paths(tree_paths, text_count):
    """None, one flat path set for every text, or per-text path
    sets aligned with merge_texts (bundle interface, #8843 E3)."""
    if tree_paths is None:
        return [None] * text_count
    entries = list(tree_paths)
    if entries and all(isinstance(entry, str) for entry in entries):
        return [set(entries)] * text_count
    per_text = [
        set(entry) if entry is not None else None for entry in entries
    ]
    if len(per_text) < text_count:
        per_text.extend([None] * (text_count - len(per_text)))
    return per_text[:text_count]


class MergeImports:
    """Successor module statements + usage text, for identity
    judging. tree_paths: None (resolution not judged), a flat
    iterable of successor tree paths, or per-text iterables
    aligned with merge_texts."""

    def __init__(self, path, merge_texts, tree_paths=None):
        self.path = path or ""
        self.texts = list(merge_texts)
        self.tree_paths = _normalize_tree_paths(tree_paths, len(self.texts))
        self.statements = []  # (text index, statement)
        usage_parts = []
        for index, text in enumerate(self.texts):
            statements = module_statements(text)
            self.statements.extend(
                (index, statement) for statement in statements
            )
            usage = blank_comments(text)
            for statement in sorted(
                statements, key=lambda s: s["start"], reverse=True
            ):
                usage = usage[:statement["start"]] + usage[statement["end"]:]
            usage_parts.append(usage)
        self.usage_text = "\n".join(usage_parts)
        self.bound_locals = {
            binding["local"]
            for _, statement in self.statements
            for binding in statement.get("bindings") or []
        }

    def _resolves(self, text_index, specifier):
        # Archive mirror (#8964 A1): resolve from the
        # original location; target must exist in successor tree.
        return specifier_resolves(
            deprecated_archive_mirror(self.path), specifier,
            self.tree_paths[text_index],
        ) is not False

    def _used(self, local):
        return bool(re.search(rf"\b{re.escape(local)}\b", self.usage_text))

    def _specifier_statement(self, kind, specifier):
        """(present, qualifying) for a specifier-identity statement.
        A side-effect import is present when any statement loads
        the same module; export-star only by an export-star."""
        canonical = canonical_specifier(self.path, specifier)
        present = qualifying = False
        for index, statement in self.statements:
            if kind == "export-star" and statement["kind"] != kind:
                continue
            if kind == "side-effect" and statement["kind"] not in (
                "side-effect", "import", "export-from", "export-star",
                "require",
            ):
                continue
            if canonical_specifier(
                self.path, statement.get("specifier")
            ) != canonical:
                continue
            present = True
            if self._resolves(index, statement.get("specifier")):
                qualifying = True
        return present, qualifying

    def judge(self, statement):
        """Judge one added statement: (verdict, absent, renames).

        verdict rewired/obsolete/dangling; absent names the
        exported identities (or specifier) that are gone; renames
        maps old local -> successor locals for renamed usage."""
        kind = statement["kind"]
        specifier = statement.get("specifier")
        bindings = statement.get("bindings") or []
        if kind in ("side-effect", "export-star"):
            present, qualifying = self._specifier_statement(kind, specifier)
            if present and not qualifying:
                return "dangling", [], {}  # unresolved relative (E3)
            if not present:
                return "obsolete", [specifier], {}
            if kind == "export-star" and bindings:
                old_local = bindings[0]["local"]
                successor_locals = {
                    b["local"]
                    for _, stmt in self.statements
                    if stmt["kind"] == "export-star"
                    and canonical_specifier(
                        self.path, stmt.get("specifier")
                    ) == canonical_specifier(self.path, specifier)
                    for b in stmt.get("bindings") or []
                }
                if old_local not in successor_locals and self._used(old_local):
                    return "dangling", [], {}
                renames = (
                    {old_local: successor_locals}
                    if successor_locals - {old_local} else {}
                )
                return "rewired", [], renames
            return "rewired", [], {}

        absent, renames, rewired = [], {}, False
        for binding in bindings:
            exported, local = binding["exported"], binding["local"]
            if kind == "export-list":
                exported_names = {
                    b["exported"]
                    for _, stmt in self.statements
                    if stmt["kind"] == "export-list"
                    for b in stmt.get("bindings") or []
                } | {
                    b["local"]
                    for _, stmt in self.statements
                    if stmt["kind"] == "export-from"
                    for b in stmt.get("bindings") or []
                }
                if exported in exported_names:
                    rewired = True
                else:
                    absent.append(exported)
                continue
            # Match pool is kind-compatible: an import identity is
            # rewired only by a local binding, an export-from only
            # by a re-export (or import + export-list two-step).
            pool = (
                ("export-from",) if kind == "export-from"
                else ("import", "require")
            )
            matches = []
            for index, stmt in self.statements:
                if stmt["kind"] not in pool:
                    continue
                for candidate in stmt.get("bindings") or []:
                    if candidate["exported"] != exported:
                        continue
                    if (
                        exported in ("default", "*")
                        and kind in ("import", "require")
                        and canonical_specifier(
                            self.path, stmt.get("specifier")
                        ) != canonical_specifier(self.path, specifier)
                    ):
                        continue
                    matches.append((index, stmt, candidate))
            if kind == "export-from" and not matches:
                imported = [
                    (index, stmt, candidate)
                    for index, stmt in self.statements
                    if stmt["kind"] in ("import", "require")
                    for candidate in stmt.get("bindings") or []
                    if candidate["exported"] == exported
                    and self._resolves(index, stmt.get("specifier"))
                ]
                out_names = {
                    b["exported"]
                    for _, stmt in self.statements
                    if stmt["kind"] == "export-list"
                    for b in stmt.get("bindings") or []
                }
                if imported and out_names:
                    if local in out_names:
                        rewired = True
                        continue
                    if not self._used(local):
                        rewired = True
                        renames[local] = out_names
                        continue
            qualifying = [
                match for match in matches
                if self._resolves(match[0], match[1].get("specifier"))
            ]
            if matches and not qualifying:
                return "dangling", [], {}  # unresolved relative (E3)
            if qualifying:
                successor_locals = {m[2]["local"] for m in qualifying}
                if local in successor_locals:
                    rewired = True
                elif self._used(local) or local in self.bound_locals:
                    # Alias renamed in the import but old usage (or a
                    # different binding of the old local) remains.
                    return "dangling", [], {}
                else:
                    rewired = True
                    renames[local] = successor_locals
            elif self._used(local) or local in self.bound_locals:
                # Exported identity absent but the old local is used
                # or bound to something else: dangling, never absent.
                return "dangling", [], {}
            else:
                absent.append(
                    local if exported in ("default", "*") else exported
                )
        if absent and not rewired:
            return "obsolete", absent, renames
        if absent:
            return "mixed", absent, renames
        return "rewired", [], renames

    def removed_covered(self, statement, base_text=""):
        """A removed statement is covered iff it is gone from the
        successor, or its multiplicity fell vs the old base."""
        key = _statement_key(statement, self.path)
        successor_count = sum(
            1 for _, stmt in self.statements
            if _statement_key(stmt, self.path) == key
        )
        if successor_count == 0:
            return True
        base_count = sum(
            1 for stmt in module_statements(base_text or "")
            if _statement_key(stmt, self.path) == key
        )
        return successor_count < base_count
