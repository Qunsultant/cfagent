"""Extract the migrationRunner.ts inventory for the D1 catalogue generator.

Reads the CURRENT runner (default: <repo>/src/data/migrationRunner.ts) and
writes a snapshot JSON {version: {const, name, sql}} with the exact sql
strings, plus a human-readable inventory.

Two SQL sources, because the runner delegates to the catalogue:
  - Inline-literal migrations (versions whose const carries `sql: `...``):
    the literal is extracted verbatim, as the P0 extractor did.
  - Catalogue-assembled migrations (versions whose const carries
    `sql: d1MigrationSql(N)`): the sql is reconstructed from the CURRENT
    catalogue (src/data/schemaComponent/d1Catalogue.ts) by assembling the
    version's coded entries with its shape — exactly what d1MigrationSql
    does at runtime. This is how the fresh snapshot covers migrations
    0089-0105, which were hand-added to the catalogue after P0.

Usage:
  python3 scripts/d1-catalogue/extract-runner.py [--repo-root .] [--out-dir <dir>]
Writes <out-dir>/runner-sql.json and <out-dir>/inventory.txt.
"""
import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path


def split_runner(sql):
    return [s.strip() for s in sql.split(";") if s.strip()]


def parse_catalogue_entries(catalogue_text):
    """Return (code -> statement, version -> [codes], default_shape, version -> shape)."""
    # Entries: { code: "...", plane: "d1", table: "...", [index: "...",] [constraint: "...",] statement: `...`, kind: "...", form: "literal", }
    entry_re = re.compile(
        r'\{\s*(?://[^\n]*\n\s*)*code:\s*"([^"]+)",\s*plane:\s*"d1",\s*table:\s*"([^"]+)",\s*'
        r'(?:index:\s*"([^"]+)",\s*)?'
        r'(?:constraint:\s*"([^"]+)",\s*)?'
        r'statement:\s*`((?:[^`\\]|\\.)*)`,\s*kind:\s*"([^"]+)",\s*form:\s*"([^"]+)",\s*\}',
        re.S,
    )
    code_to_statement = {}
    for m in entry_re.finditer(catalogue_text):
        code, statement = m.group(1), m.group(5)
        assert code not in code_to_statement, f"duplicate catalogue code: {code}"
        code_to_statement[code] = statement
    # D1_MIGRATION_CODES: `  <version>: [\n    "code",\n ... \n  ],`
    codes_re = re.compile(
        r"export const D1_MIGRATION_CODES: Record<number, readonly string\[\]> = \{(.*?)\n\};",
        re.S,
    )
    codes_block = codes_re.search(catalogue_text).group(1)
    version_codes = {}
    for vm in re.finditer(r"(\d+): \[([^\]]*)\]", codes_block):
        version = int(vm.group(1))
        codes = re.findall(r'"([^"]+)"', vm.group(2))
        version_codes[version] = codes
    # Shapes: DEFAULT + D1_MIGRATION_SQL_SHAPES entries.
    default_re = re.compile(
        r"export const DEFAULT_D1_MIGRATION_SQL_SHAPE: D1MigrationSqlShape = \{\s*"
        r'prefix: "((?:[^"\\]|\\.)*)",\s*'
        r'separator: "((?:[^"\\]|\\.)*)",\s*'
        r'suffix: "((?:[^"\\]|\\.)*)",\s*\};',
        re.S,
    )
    dm = default_re.search(catalogue_text)
    default_shape = {
        "prefix": json.loads(f'"{dm.group(1)}"'),
        "separator": json.loads(f'"{dm.group(2)}"'),
        "suffix": json.loads(f'"{dm.group(3)}"'),
    }
    shapes_re = re.compile(
        r"export const D1_MIGRATION_SQL_SHAPES: Readonly<Partial<Record<number, D1MigrationSqlShape>>> = \{(.*?)\n\};",
        re.S,
    )
    shapes = {}
    shapes_block = shapes_re.search(catalogue_text)
    if shapes_block:
        for sm in re.finditer(
            r"^\s*(\d+): \{\s*"
            r'prefix: "((?:[^"\\]|\\.)*)",\s*'
            r'separator: "((?:[^"\\]|\\.)*)",\s*'
            r'suffix: "((?:[^"\\]|\\.)*)",\s*\},',
            shapes_block.group(1),
            re.M | re.S,
        ):
            shapes[int(sm.group(1))] = {
                "prefix": json.loads(f'"{sm.group(2)}"'),
                "separator": json.loads(f'"{sm.group(3)}"'),
                "suffix": json.loads(f'"{sm.group(4)}"'),
            }
    return code_to_statement, version_codes, default_shape, shapes


def assemble_migration_sql(version, code_to_statement, version_codes, default_shape, shapes):
    codes = version_codes[version]
    shape = shapes.get(version, default_shape)
    statements = [code_to_statement[c] for c in codes]
    return shape["prefix"] + shape["separator"].join(statements) + shape["suffix"]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo-root", default=".")
    parser.add_argument("--out-dir", default=None)
    args = parser.parse_args()
    repo = Path(args.repo_root)
    out_dir = Path(args.out_dir) if args.out_dir else repo / "scripts" / "d1-catalogue" / "snapshot"
    out_dir.mkdir(parents=True, exist_ok=True)

    runner_text = (repo / "src" / "data" / "migrationRunner.ts").read_text()
    catalogue_text = (repo / "src" / "data" / "schemaComponent" / "d1Catalogue.ts").read_text()
    code_to_statement, version_codes, default_shape, shapes = parse_catalogue_entries(catalogue_text)

    # Each migration const: `export const MIGRATION_0001_FOO: DataMigration = {`
    # then `version: N,`, `name: "...",`, then either `sql: `...`` (inline
    # literal) or `sql: d1MigrationSql(N)` (catalogue-assembled).
    const_re = re.compile(
        r"export const (MIGRATION_\d+_[A-Z0-9_]+): DataMigration = \{\s*"
        r"version: (\d+),\s*name: \"([^\"]+)\",\s*sql: ",
        re.M,
    )
    migrations = []
    for m in const_re.finditer(runner_text):
        const_name, version, name = m.group(1), int(m.group(2)), m.group(3)
        rest = runner_text[m.end():]
        if rest.startswith("`"):
            # Inline template literal to the next unescaped backtick.
            i = 1
            while i < len(rest):
                if rest[i] == "\\":
                    i += 2
                    continue
                if rest[i] == "`":
                    break
                i += 1
            sql = rest[1:i]
            source = "inline"
        elif rest.startswith("d1MigrationSql("):
            vm = re.match(r"d1MigrationSql\((\d+)\)", rest)
            assert vm and int(vm.group(1)) == version, f"{const_name}: d1MigrationSql version mismatch"
            sql = assemble_migration_sql(version, code_to_statement, version_codes, default_shape, shapes)
            source = "catalogue"
        else:
            raise AssertionError(f"{const_name}: unhandled sql form: {rest[:60]!r}")
        migrations.append({"const": const_name, "version": version, "name": name, "sql": sql, "source": source})

    print(f"migrations found: {len(migrations)}")
    versions = sorted(mig["version"] for mig in migrations)
    print(f"versions: min {versions[0]} max {versions[-1]} missing: {[v for v in range(1, versions[-1] + 1) if v not in versions]}")
    print(f"unique versions: {len(set(versions)) == len(versions)}")
    print(f"inline: {sum(1 for m in migrations if m['source'] == 'inline')}, catalogue-assembled: {sum(1 for m in migrations if m['source'] == 'catalogue')}")

    verb_counts = Counter()
    per_mig = []
    issues = []
    for mig in migrations:
        stmts = split_runner(mig["sql"])
        rows = []
        for s in stmts:
            first = s.split(None, 1)[0].upper() if s.split(None, 1) else "?"
            second = s.split(None, 2)[1].upper() if len(s.split(None, 2)) > 1 else ""
            verb = f"{first} {second}".strip()
            verb_counts[verb] += 1
            tm = re.search(r"(?:CREATE TABLE IF NOT EXISTS|CREATE TABLE|CREATE UNIQUE INDEX IF NOT EXISTS|CREATE INDEX IF NOT EXISTS|ALTER TABLE|INSERT OR IGNORE INTO|INSERT INTO|UPDATE|DROP TABLE)\s+[`\"]?([A-Za-z0-9_]+)", s, re.I)
            target = tm.group(1) if tm else "?"
            rows.append((verb, target, s))
            if "${" in s:
                issues.append((mig["version"], "INTERPOLATION", s[:100]))
            if "--" in s:
                issues.append((mig["version"], "SQL-COMMENT", s[:100]))
        per_mig.append((mig["version"], mig["name"], mig["source"], rows))
        if not mig["sql"].startswith("\n"):
            issues.append((mig["version"], "NO-LEADING-NEWLINE", repr(mig["sql"][:40])))
        if not mig["sql"].endswith("\n"):
            issues.append((mig["version"], "NO-TRAILING-NEWLINE", repr(mig["sql"][-40:])))

    print("\n=== totals by first two words ===")
    for verb, n in sorted(verb_counts.items()):
        print(f"  {verb}: {n}")
    print(f"TOTAL statements: {sum(verb_counts.values())}")

    print("\n=== issues ===")
    for v, kind, s in issues:
        print(f"  v{v} {kind}: {s}")
    if not issues:
        print("  none")

    with open(out_dir / "inventory.txt", "w") as f:
        for version, name, source, rows in per_mig:
            f.write(f"--- v{version:04d} {name} [{source}]: {len(rows)} statements\n")
            for verb, target, s in rows:
                one = " ".join(s.split())
                f.write(f"    [{verb}] {target}: {one[:160]}\n")
    print("\ninventory.txt written")

    snap = {str(m["version"]): {"const": m["const"], "name": m["name"], "sql": m["sql"]} for m in migrations}
    with open(out_dir / "runner-sql.json", "w") as f:
        json.dump(snap, f, indent=1)
    print("runner-sql.json written")

    # Seed-action map for gen: hand-added (post-P0) seed entries carry their
    # action in the existing catalogue code. Keyed by version, then by the
    # exact flattened statement, so gen can classify the fresh snapshot
    # without guessing descriptive names. (P0 seeds stay in SEED_ACTIONS.)
    seed_actions = {}
    for version, codes in version_codes.items():
        for code in codes:
            if not code.startswith("seed."):
                continue
            action = code.split(".")[-1]
            flat = " ".join(code_to_statement[code].split())
            seed_actions.setdefault(str(version), {})[flat] = action
    with open(out_dir / "seed-actions.json", "w") as f:
        json.dump(seed_actions, f, indent=1)
    print(f"seed-actions.json written ({sum(len(v) for v in seed_actions.values())} post-P0 seed actions)")


if __name__ == "__main__":
    main()
