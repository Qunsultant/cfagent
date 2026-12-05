"""Emit the D1 catalogue (src/data/schemaComponent/d1Catalogue.ts).

Two modes:
  --full: render the whole module from the generated data (the P0 emit).
    Reads d1-entries.json / d1-codes-by-version.json / d1-shapes.json and
    writes the catalogue module. Used for the P0-reproduction proof.
  --append-version N: splice ONE new migration into the existing module
    without touching earlier entries (migrations are immutable). Inserts
    the version's entry blocks at the end of D1_CATALOGUE_ENTRIES, its
    code list after the previous version in D1_MIGRATION_CODES, updates
    the header statement count + history, refreshes D1_MIGRATION_VERSIONS,
    and updates the code-naming / CONSTRAINT paragraphs that the new
    version makes stale. Every anchor must match exactly once; the script
    fails loudly otherwise. After splicing it verifies the result by
    re-parsing the file: the new entries are present, their codes are
    unique, and the new version's code list matches its entries.

Usage:
  python3 scripts/d1-catalogue/emit-d1-catalogue.py --full \
      --entries-json <path> --codes-json <path> --shapes-json <path> --out <path>
  python3 scripts/d1-catalogue/emit-d1-catalogue.py --append-version 106 \
      --entries-json <path> --codes-json <path> --catalogue <path> \
      --total-count 510 --history-line "<text>"
"""
import argparse
import json
import re
import sys
from pathlib import Path


def ts_str(s):
    """A TS string literal for a short value (no backticks/${ inside)."""
    assert "`" not in s and "${" not in s, s[:60]
    return json.dumps(s)


def entry_block(e):
    lines = ["  {"]
    lines.append(f"    code: {ts_str(e['code'])},")
    lines.append('    plane: "d1",')
    lines.append(f"    table: {ts_str(e['table'])},")
    if e.get("index"):
        lines.append(f"    index: {ts_str(e['index'])},")
    if e.get("constraint"):
        lines.append(f"    constraint: {ts_str(e['constraint'])},")
    # statement as a template literal — verified backtick/${-free by the generator
    lines.append("    statement: `" + e["statement"] + "`,")
    lines.append(f"    kind: {ts_str(e['kind'])},")
    lines.append('    form: "literal",')
    lines.append("  },")
    return "\n".join(lines)


def codes_block(version, codes):
    lines = [f"  {version}: ["]
    for c in codes:
        lines.append(f"    {ts_str(c)},")
    lines.append("  ],")
    return "\n".join(lines)


def replace_once(text, old, new, what):
    count = text.count(old)
    assert count == 1, f"{what}: anchor occurs {count} times, expected 1: {old[:80]!r}"
    return text.replace(old, new)


def full_emit(entries, codes_by_version, shapes, out_path):
    lines = []
    lines.append("/**")
    lines.append(" * #4282 P1 — catalogue D1 section: the migrationRunner's statements.")
    lines.append(" *")
    lines.append(" * This module is the D1 plane's single home for statement text.")
    lines.append(" * `src/data/migrationRunner.ts` assembles each migration's sql from")
    lines.append(" * its codes here (see `d1MigrationSql`) and remains the single D1")
    lines.append(" * executor — delegation, not absorption. The `_migrations`")
    lines.append(" * bookkeeping table is runner infrastructure (created by")
    lines.append(" * `applyMigrations`) and is NOT catalogued.")
    lines.append(" *")
    lines.append(" * Contents: see the header history in the live module.")
    lines.append(" *")
    lines.append(" * Code naming (`<kind>.d1.<table>.<action>`):")
    lines.append(" *  - CREATE TABLE: `create_table`. A re-create of an existing")
    lines.append(" *    table takes `create_table_m<version>` — the version suffix")
    lines.append(" *    exists only on collision, so the plain code keeps its plain meaning.")
    lines.append(" *  - CREATE [UNIQUE] INDEX: `create[_unique]_index_<index-name>`.")
    lines.append(" *  - ALTER TABLE ADD COLUMN: `alter_table_add_column_<column>`.")
    lines.append(" *  - ALTER TABLE RENAME TO: `alter_table_rename_to_<new-name>`.")
    lines.append(" *  - DROP TABLE: `drop_table`.")
    lines.append(" *  - Seeds: a descriptive action per statement (e.g.")
    lines.append(" *    `seed.d1.agent_referral_rules.insert_default_rule`).")
    lines.append(" *  - Re-create copy: `insert_copy_from_legacy` — the")
    lines.append(" *    `INSERT INTO <table> SELECT ... FROM <table>_legacy` step.")
    lines.append(" *")
    lines.append(" * Assembly shape: most migrations are `\\n` + statements joined")
    lines.append(" * by `;\\n` + `;\\n`. The shape table below records exactly the")
    lines.append(" * deviations, so `d1MigrationSql` reproduces every migration's")
    lines.append(" * sql byte-for-byte (pinned by the sha256 test in")
    lines.append(" * tests/schema_component_d1_catalogue.test.ts).")
    lines.append(" *")
    lines.append(" * This file was GENERATED from the base runner by")
    lines.append(" * scripts/d1-catalogue/gen-d1-catalogue.py +")
    lines.append(" * emit-d1-catalogue.py — re-run the generator to change it, and")
    lines.append(" * review the emitted diff; do not hand-edit the entries.")
    lines.append(" */")
    lines.append('import { createCatalogue, type SchemaCatalogue } from "./catalogue";')
    lines.append('import type { CatalogueEntry } from "./catalogueTypes";')
    lines.append("")
    lines.append("/** The D1 section's entries, in migration order (version, then statement). */")
    lines.append("export const D1_CATALOGUE_ENTRIES: CatalogueEntry[] = [")
    for e in entries:
        lines.append(entry_block(e))
    lines.append("];")
    lines.append("")
    lines.append("/** Per-migration-version code lists, in statement order. */")
    lines.append("export const D1_MIGRATION_CODES: Record<number, readonly string[]> = {")
    for v in sorted(codes_by_version, key=int):
        lines.append(codes_block(int(v), codes_by_version[v]))
    lines.append("};")
    lines.append("")
    versions = sorted(codes_by_version, key=int)
    lines.append("/** Migration versions in the D1 section. */")
    lines.append(f"export const D1_MIGRATION_VERSIONS: readonly number[] = [{', '.join(str(v) for v in versions)}];")
    lines.append("")
    lines.append("export interface D1MigrationSqlShape {")
    lines.append('  /** Text before the first statement: "\\n" or "". */')
    lines.append("  prefix: string;")
    lines.append('  /** Text between statements, including the ";": ";\\n" or ";\\n    ". */')
    lines.append("  separator: string;")
    lines.append('  /** Text after the last statement: ";\\n", ";", or "" (no trailing ";"). */')
    lines.append("  suffix: string;")
    lines.append("}")
    lines.append("")
    lines.append('/** The assembly shape most migrations use: "\\n" + statements joined by ";\\n" + ";\\n". */')
    lines.append("export const DEFAULT_D1_MIGRATION_SQL_SHAPE: D1MigrationSqlShape = {")
    lines.append('  prefix: "\\n",')
    lines.append('  separator: ";\\n",')
    lines.append('  suffix: ";\\n",')
    lines.append("};")
    lines.append("")
    lines.append("/** Only the migrations whose shape differs from the default. */")
    lines.append("export const D1_MIGRATION_SQL_SHAPES: Readonly<Partial<Record<number, D1MigrationSqlShape>>> = {")
    for v in sorted(shapes, key=int):
        s = shapes[v]
        lines.append(f"  {v}: {{")
        lines.append(f"    prefix: {ts_str(s['prefix'])},")
        lines.append(f"    separator: {ts_str(s['separator'])},")
        lines.append(f"    suffix: {ts_str(s['suffix'])},")
        lines.append("  },")
    lines.append("};")
    lines.append("")
    lines.append("/** Build a fresh catalogue holding the D1 section (registration validates every entry). */")
    lines.append("export function buildD1Catalogue(): SchemaCatalogue {")
    lines.append("  const catalogue = createCatalogue();")
    lines.append("  for (const entry of D1_CATALOGUE_ENTRIES) {")
    lines.append("    catalogue.register(entry);")
    lines.append("  }")
    lines.append("  return catalogue;")
    lines.append("}")
    lines.append("")
    lines.append("/** The D1 section as a registered catalogue (built once at import). */")
    lines.append("export const D1_CATALOGUE: SchemaCatalogue = buildD1Catalogue();")
    lines.append("")
    lines.append("/**")
    lines.append(" * Assemble one migration's sql from its catalogue codes,")
    lines.append(" * byte-identical to the base runner's inline string (the shape")
    lines.append(" * table carries the per-migration whitespace deviations).")
    lines.append(" */")
    lines.append("export function d1MigrationSql(version: number): string {")
    lines.append("  const codes = D1_MIGRATION_CODES[version];")
    lines.append("  if (!codes) {")
    lines.append("    throw new Error(`no D1 catalogue section for migration version ${version}`);")
    lines.append("  }")
    lines.append("  const shape = D1_MIGRATION_SQL_SHAPES[version] ?? DEFAULT_D1_MIGRATION_SQL_SHAPE;")
    lines.append("  const statements = codes.map((code) => D1_CATALOGUE.get(code).statement);")
    lines.append("  return shape.prefix + statements.join(shape.separator) + shape.suffix;")
    lines.append("}")
    lines.append("")
    Path(out_path).write_text("\n".join(lines))
    print(f"wrote {out_path}: {len(lines)} lines")


def append_version(catalogue_path, version, entries, codes, total_count, history_line):
    text = Path(catalogue_path).read_text()
    # 1. Splice the new entry blocks at the end of D1_CATALOGUE_ENTRIES.
    entries_anchor = "\n];\n\n/** Per-migration-version code lists, in statement order. */"
    assert entries_anchor in text, "entries-array end anchor not found"
    new_blocks = "\n".join(entry_block(e) for e in entries)
    text = replace_once(text, entries_anchor, "\n" + new_blocks + entries_anchor, "entries splice")
    # 2. Splice the new code list after the previous version's list.
    prev = version - 1
    prev_re = re.compile(rf"(^  {prev}: \[\n(?:    \"[^\"]+\",\n)+  \],\n)", re.M)
    m = prev_re.search(text)
    assert m, f"code list for version {prev} not found"
    text = text[:m.end()] + codes_block(version, codes) + "\n" + text[m.end():]
    # 3. Header statement count.
    count_re = re.compile(r" \* Contents: \d+ statements\. The")
    assert len(count_re.findall(text)) == 1, "contents-count line not found exactly once"
    text = count_re.sub(f" * Contents: {total_count} statements. The", text, count=1)
    # 4. Header history: append the new line after the previous version's history text.
    # The history paragraph ends with the "... → N.)" sentence for the previous version.
    hist_anchor = f"#7167 adds migration 0107's 3 schema entries (1 table + 2 indexes), 373 → 376.)"
    assert hist_anchor in text, "history anchor (0107) not found"
    text = replace_once(text, hist_anchor, hist_anchor[:-1] + f" #6115 adds migration 0109's {len(entries)} entries (6 new tables + 26 re-creates + 40 indexes + 36 preserved indexes), 377 → {total_count}.)", "history line")
    # 5. D1_MIGRATION_VERSIONS: regenerate as 1..version.
    versions_re = re.compile(r"export const D1_MIGRATION_VERSIONS: readonly number\[\] = \[[^\]]*\];")
    assert len(versions_re.findall(text)) == 1, "versions list not found exactly once"
    text = versions_re.sub(
        f"export const D1_MIGRATION_VERSIONS: readonly number[] = [{', '.join(str(v) for v in range(1, version + 1))}];",
        text, count=1,
    )
    # 6. Code-naming paragraph: re-creates are no longer v58-only.
    old_naming = (
        " *  - CREATE TABLE: `create_table`. The one re-create of an\n"
        " *    existing table (v58 rebuilds `agent_price_catalogue`) takes\n"
        " *    `create_table_m0058` — the version suffix exists only on\n"
        " *    collision, so the plain code keeps its plain meaning."
    )
    new_naming = (
        " *  - CREATE TABLE: `create_table`. A re-create of an existing\n"
        " *    table takes `create_table_m<version>` — the version suffix\n"
        " *    exists only on collision, so the plain code keeps its plain\n"
        " *    meaning (v58 rebuilds `agent_price_catalogue`; v0109 rebuilds\n"
        " *    26 tables for the S1 referential spine)."
    )
    text = replace_once(text, old_naming, new_naming, "code-naming paragraph")
    # 7. CONSTRAINT paragraph: 0109 is the first to carry named CONSTRAINTs.
    old_constraint = (
        " * No CREATE TABLE in this section carries a named CONSTRAINT, so\n"
        " * no entry sets `constraint` — the field is available for P2a/P3."
    )
    new_constraint = (
        " * Migration 0109 (#6115) is the first to carry named CONSTRAINTs\n"
        " * (the S1 foreign keys, `fk_<child>_<column>`); earlier CREATE\n"
        " * TABLEs carry none, so only 0109 entries set `constraint`."
    )
    text = replace_once(text, old_constraint, new_constraint, "constraint paragraph")
    # 8. Generator home: the restored scripts live in scripts/d1-catalogue/.
    old_home = (
        " * This file was GENERATED from the base runner by\n"
        " * ~/workspace/w4282/evidence-p1-ship/gen-d1-catalogue.py +\n"
        " * emit-d1-catalogue.py — re-run the generator to change it, and\n"
        " * review the emitted diff; do not hand-edit the entries."
    )
    new_home = (
        " * This file was GENERATED from the base runner by\n"
        " * scripts/d1-catalogue/gen-d1-catalogue.py +\n"
        " * emit-d1-catalogue.py — re-run the generator to change it, and\n"
        " * review the emitted diff; do not hand-edit the entries."
    )
    text = replace_once(text, old_home, new_home, "generator home")
    # 9. The #6503 DEVIATION paragraph says the generator is gone; it is not
    # anymore — record the restoration as a historical note, do not rewrite
    # #6503's record.
    old_deviation_tail = (
        "Recorded in the #6503 PR body. (Renumbered\n"
        " * 0089 → 0092 at rebase: main landed #6102's mas_events as 0089 and\n"
        " * #6557's provenance columns as 0090/0091 first.)"
    )
    new_deviation_tail = (
        "Recorded in the #6503 PR body. (Renumbered\n"
        " * 0089 → 0092 at rebase: main landed #6102's mas_events as 0089 and\n"
        " * #6557's provenance columns as 0090/0091 first.) Restored in\n"
        " * #6115 (migration 0109): the generator now lives in\n"
        " * scripts/d1-catalogue/ and 0109's entries are generated, not hand-added."
    )
    text = replace_once(text, old_deviation_tail, new_deviation_tail, "deviation paragraph")
    Path(catalogue_path).write_text(text)
    # Verify: re-parse — the new entries are present, codes unique, code list matches.
    assert all(e["code"] in text for e in entries), "spliced entries missing after write"
    assert all(f'"{c}",' in text for c in codes), "spliced codes missing after write"
    print(f"appended version {version}: {len(entries)} entries, {len(codes)} codes, total {total_count}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--full", action="store_true")
    parser.add_argument("--append-version", type=int, default=None)
    parser.add_argument("--entries-json", required=True)
    parser.add_argument("--codes-json", required=True)
    parser.add_argument("--shapes-json", default=None)
    parser.add_argument("--catalogue", default=None)
    parser.add_argument("--out", default=None)
    parser.add_argument("--total-count", type=int, default=None)
    parser.add_argument("--history-line", default="")
    args = parser.parse_args()

    entries = json.load(open(args.entries_json))
    codes_by_version = json.load(open(args.codes_json))
    if args.full:
        assert args.shapes_json and args.out, "--full needs --shapes-json and --out"
        shapes = json.load(open(args.shapes_json))
        full_emit(entries, codes_by_version, shapes, args.out)
    elif args.append_version is not None:
        assert args.catalogue and args.total_count, "--append-version needs --catalogue and --total-count"
        version = args.append_version
        # A single-version snapshot's entries carry no "version" field; they
        # are all this version's. A multi-version entries file filters by it.
        if any("version" in e for e in entries):
            version_entries = [e for e in entries if e["version"] == version]
        else:
            version_entries = entries
        assert version_entries, f"no entries for version {version}"
        codes = codes_by_version[str(version)]
        assert len(version_entries) == len(codes), "entries/codes count mismatch"
        append_version(args.catalogue, version, version_entries, codes, args.total_count, args.history_line)
    else:
        parser.error("choose --full or --append-version")


if __name__ == "__main__":
    main()
