"""Hunk-level import statement collapse, clause 2a/2 (#8843 E1/E2).

Split out of classify_import.py (config module-line-bound contract);
classify_import re-exports every name here. A multiline
import/export block is one statement; physical delta-line counts
stay with the caller.
"""
import re

from pr_closure.classify import (
    canonical_specifier,
    module_statements,
    parse_binding_spec,
    render_statement,
)


_OPENER_RE = re.compile(
    r"^(import|export)\s+(?:type\s+)?(?:[A-Za-z_$][\w$]*\s*,\s*)?\{\s*$"
)
_SPECIFIER_LINE_RE = re.compile(
    r"^\}?\s*from\s+(['\"])([^'\"]+)\1\s*;?$"
)


def _extract_statements(lines):
    """Module statements in one hunk sequence (context+added or
    context+removed lines), complete blocks plus edge fragments:
    symbol lines before a specifier line, an opener whose
    specifier is outside the hunk, trailing commas optional.
    Returns [{statement, start, end}] with line spans."""
    text = "\n".join(lines)
    offsets, position = [], 0
    for line in lines:
        offsets.append(position)
        position += len(line) + 1

    def line_at(offset):
        index = 0
        for i, start in enumerate(offsets):
            if start <= offset:
                index = i
        return index

    found, occupied = [], set()
    for statement in module_statements(text):
        start, end = line_at(statement["start"]), line_at(statement["end"])
        found.append({"statement": statement, "start": start, "end": end})
        occupied.update(range(start, end + 1))

    i = 0
    while i < len(lines):
        if i in occupied:
            i += 1
            continue
        opener = _OPENER_RE.match(lines[i])
        if opener:
            bindings, j = [], i + 1
            while j < len(lines) and j not in occupied:
                binding = parse_binding_spec(lines[j])
                if binding is None:
                    break
                bindings.append(binding)
                j += 1
            if bindings:
                found.append({
                    "statement": {
                        "kind": (
                            "export-from" if opener.group(1) == "export"
                            else "import"
                        ),
                        "specifier": None,
                        "bindings": bindings,
                    },
                    "start": i,
                    "end": j - 1,
                })
                occupied.update(range(i, j))
                i = j
                continue
        specifier = _SPECIFIER_LINE_RE.match(lines[i])
        if specifier:
            bindings, start = [], i
            while start - 1 >= 0 and start - 1 not in occupied:
                binding = parse_binding_spec(lines[start - 1])
                if binding is None:
                    break
                bindings.insert(0, binding)
                start -= 1
            if bindings:
                found.append({
                    "statement": {
                        "kind": "import",
                        "specifier": specifier.group(2),
                        "bindings": bindings,
                    },
                    "start": start,
                    "end": i,
                })
                occupied.update(range(start, i + 1))
        i += 1
    return sorted(found, key=lambda entry: entry["start"])


def _statement_key(statement, path=""):
    return (
        statement["kind"],
        canonical_specifier(path, statement.get("specifier")),
        tuple(sorted(
            (b["exported"], b["local"])
            for b in statement.get("bindings") or []
        )),
    )


def statement_hunks(hunks, path=""):
    """Collapse multiline import/export fragments in each hunk to
    one statement unit per added/removed statement (#8843 E2).

    Context symbols/specifiers complete a fragment statement; only
    the bindings that actually changed become units when the
    specifier is unchanged. Identical added+removed statements
    net out (a moved import). Physical lines are the caller's
    count; judged units replace fragment lines here."""
    judged = []
    for hunk in hunks:
        items = hunk.get("items") or []
        sequences = {}
        for side, kinds in (
            ("new", ("context", "added")),
            ("old", ("context", "removed")),
        ):
            seq = [
                (index, kind, text)
                for index, (kind, text) in enumerate(items)
                if kind in kinds
            ]
            sequences[side] = (seq, _extract_statements(
                [text for _, _, text in seq]
            ))
        new_seq, new_found = sequences["new"]
        old_seq, old_found = sequences["old"]

        units = {}  # item index -> [unit texts in order]
        consumed = set()

        def consume(found, seq, kind):
            indexes = [
                seq[pos][0]
                for pos in range(found["start"], found["end"] + 1)
            ]
            consumed.update(indexes)
            return [index for index in indexes if items[index][0] == kind]

        def emit(indexes, statement):
            if indexes and statement is not None:
                units.setdefault(indexes[0], []).append(
                    render_statement(statement)
                )

        def sub_statement(statement, bindings):
            if not bindings:
                return None
            return {**statement, "bindings": bindings}

        remaining_old = list(old_found)
        pairs = []
        for new_entry in new_found:
            match = next(
                (
                    old_entry for old_entry in remaining_old
                    if _statement_key(old_entry["statement"], path)
                    == _statement_key(new_entry["statement"], path)
                ),
                None,
            )
            if match is not None:
                remaining_old.remove(match)
                pairs.append((match, new_entry, True))
        paired_new = {id(new) for _, new, _ in pairs}
        for new_entry in new_found:
            if id(new_entry) in paired_new:
                continue
            new_stmt = new_entry["statement"]
            match = next(
                (
                    old_entry for old_entry in remaining_old
                    if old_entry["statement"]["kind"] == new_stmt["kind"]
                    and (
                        canonical_specifier(
                            path, old_entry["statement"].get("specifier")
                        ) == canonical_specifier(
                            path, new_stmt.get("specifier")
                        )
                        or {
                            b["exported"]
                            for b in old_entry["statement"]["bindings"]
                        } & {b["exported"] for b in new_stmt["bindings"]}
                        or not old_entry["statement"].get("specifier")
                        or not new_stmt.get("specifier")
                    )
                ),
                None,
            )
            if match is not None:
                remaining_old.remove(match)
                pairs.append((match, new_entry, False))
                paired_new.add(id(new_entry))

        for old_entry, new_entry, identical in pairs:
            added_indexes = consume(new_entry, new_seq, "added")
            removed_indexes = consume(old_entry, old_seq, "removed")
            if identical:
                continue  # unchanged or moved statement: net zero
            old_stmt, new_stmt = old_entry["statement"], new_entry["statement"]
            same_specifier = canonical_specifier(
                path, old_stmt.get("specifier")
            ) == canonical_specifier(path, new_stmt.get("specifier"))
            if same_specifier and old_stmt["kind"] == new_stmt["kind"]:
                old_bindings = {
                    (b["exported"], b["local"]) for b in old_stmt["bindings"]
                }
                new_bindings = {
                    (b["exported"], b["local"]) for b in new_stmt["bindings"]
                }
                emit(added_indexes, sub_statement(new_stmt, [
                    b for b in new_stmt["bindings"]
                    if (b["exported"], b["local"]) not in old_bindings
                ]))
                emit(removed_indexes, sub_statement(old_stmt, [
                    b for b in old_stmt["bindings"]
                    if (b["exported"], b["local"]) not in new_bindings
                ]))
            else:
                emit(added_indexes, new_stmt)
                emit(removed_indexes, old_stmt)
        for new_entry in new_found:
            if id(new_entry) not in paired_new:
                emit(
                    consume(new_entry, new_seq, "added"),
                    new_entry["statement"],
                )
        for old_entry in remaining_old:
            emit(
                consume(old_entry, old_seq, "removed"),
                old_entry["statement"],
            )

        judged_items, added, removed = [], [], []
        for index, (kind, text) in enumerate(items):
            if index in units:
                for unit in units[index]:
                    judged_items.append((kind, unit))
                    (added if kind == "added" else removed).append(unit)
            elif index in consumed:
                continue
            else:
                judged_items.append((kind, text))
                if kind == "added":
                    added.append(text)
                elif kind == "removed":
                    removed.append(text)
        judged.append({
            "added": added,
            "removed": removed,
            "context": hunk["context"],
            "items": judged_items,
        })
    return judged
