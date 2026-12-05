"""Generate the D1 catalogue data from a runner snapshot.

Reads a snapshot JSON {version: {const, name, sql}} (exact sql strings,
produced by extract-runner.py from the current runner), splits each
migration with the runner's own naive semantics, and emits:
  - d1-entries.json (migration order)
  - d1-codes-by-version.json (per-version code lists)
  - d1-shapes.json (only non-default assembly shapes)

Extensions over the P0 generator (S1, #6115):
  - classify() gains the copy-INSERT form: `INSERT INTO <table> SELECT ...
    FROM <table>_legacy` (the re-create copy step) classifies as kind
    "seed" with action "insert_copy_from_legacy" — the v58 precedent
    (`seed.d1.agent_price_catalogue.insert_from_legacy`) shows the form;
    the copy is a seed-kind entry because the catalogue validator only
    allows DDL verbs on schema-kind entries.
  - The re-create collision rule generalizes to `create_table_m<version>`
    (already the P0 form; kept, not v58-specific).
  - CLI args instead of absolute paths; --expect-count asserts the total
    (the P0 run expects 205; the fresh snapshot expects the live count).
  - --existing-codes-json seeds the collision set with the codes
    already registered in the catalogue. Without it, a single-version
    (append-mode) snapshot never collides: the re-creates of 0109
    were emitted with the plain `create_table` codes, duplicating
    the originals and failing the catalogue register (S1 #6115 —
    caught by tests/d1_fk_enforcement_6115.test.ts). With the
    existing codes seeded, each re-create collides and takes the
    `create_table_m<version>` form, as in the fresh-snapshot run
    (where the earlier create is in the same run). Fresh-snapshot
    runs omit the flag (the run itself is the collision set).

Asserts (fail loudly, do not emit on failure):
  - unique codes, every code matches the P0 format
  - every literal statement names its table (and its index/constraint when set)
  - no backtick / no ${ in any statement (template-literal safe)
  - single separator form per migration
  - the assembly rule reproduces every migration's sql byte-for-byte

Usage:
  python3 scripts/d1-catalogue/gen-d1-catalogue.py --snapshot <path> --out-dir <dir> [--expect-count N]
"""
import argparse
import json
import re
import sys
from pathlib import Path

CODE_RE = re.compile(r"^(schema|seed)\.(d1)\.[a-z0-9_]+\.[a-z0-9_]+$")
WORD_RE = re.compile(r"^[a-z0-9_]+$")

# Hand-assigned seed actions, keyed by (version, distinctive statement head).
SEED_ACTIONS = {
    (15, "INSERT OR IGNORE INTO agent_referral_rules"): "insert_default_rule",
    (44, "INSERT OR IGNORE INTO agent_free_run_allowances"): "insert_default_allowances",
    (49, "UPDATE agent_subscription_plans SET approval_status"): "update_approve_proposed",
    (55, "INSERT OR IGNORE INTO agent_approved_free_quotas "): "insert_default_quotas",
    (55, "INSERT OR IGNORE INTO agent_approved_free_quota_settings"): "insert_default_settings",
    (58, "INSERT OR IGNORE INTO agent_products (id, name, kind, description, created_at_ms, updated_at_ms) VALUES"): "insert_per_run_products",
    (58, "INSERT OR IGNORE INTO agent_products (id, name, kind, description, created_at_ms, updated_at_ms) SELECT"): "insert_subscription_products",
    (58, "UPDATE agent_subscription_plans SET product_id"): "update_assign_product",
    (58, "INSERT INTO agent_price_catalogue"): "insert_from_legacy",
    (62, "UPDATE agent_products SET rank"): "update_free_rank",
    (66, "INSERT OR IGNORE INTO agent_referral_code_rules"): "insert_default_rules",
}

# The re-create copy step: INSERT INTO <table> [(cols)] SELECT ... FROM <table>_legacy.
# The column list is optional (v58 used SELECT *; 0109 uses explicit lists).
# The SELECT may contain a correlated subquery with its own FROM, so the
# _legacy FROM must be the LAST one (greedy .*).
COPY_INSERT_RE = re.compile(
    r"INSERT INTO\s+[`\"]?([A-Za-z0-9_]+)[`\"]?\s+(?:\([^)]*\)\s+)?SELECT\b.*\bFROM\s+[`\"]?\1_legacy[`\"]?",
    re.I | re.S,
)


def copy_insert_action(statement):
    """The copy-INSERT action, or None when the statement is not a copy."""
    if COPY_INSERT_RE.search(statement):
        return "insert_copy_from_legacy"
    return None


def classify(statement):
    """Return (kind, table, index, constraint, action_base)."""
    upper = statement.upper()
    if upper.startswith("CREATE TABLE"):
        m = re.match(r"CREATE TABLE (?:IF NOT EXISTS )?[`\"]?([A-Za-z0-9_]+)", statement, re.I)
        assert m, statement[:80]
        table = m.group(1)
        constraint = None
        cm = re.search(r"CONSTRAINT [`\"]?([A-Za-z0-9_]+)", statement, re.I)
        if cm:
            constraint = cm.group(1)
        return ("schema", table, None, constraint, "create_table")
    if upper.startswith("CREATE UNIQUE INDEX"):
        m = re.match(r"CREATE UNIQUE INDEX (?:IF NOT EXISTS )?[`\"]?([A-Za-z0-9_]+)[`\"]?\s+ON\s+[`\"]?([A-Za-z0-9_]+)", statement, re.I)
        assert m, statement[:80]
        return ("schema", m.group(2), m.group(1), None, f"create_unique_index_{m.group(1)}")
    if upper.startswith("CREATE INDEX"):
        m = re.match(r"CREATE INDEX (?:IF NOT EXISTS )?[`\"]?([A-Za-z0-9_]+)[`\"]?\s+ON\s+[`\"]?([A-Za-z0-9_]+)", statement, re.I)
        assert m, statement[:80]
        return ("schema", m.group(2), m.group(1), None, f"create_index_{m.group(1)}")
    if upper.startswith("ALTER TABLE"):
        m = re.match(r"ALTER TABLE [`\"]?([A-Za-z0-9_]+)[`\"]?\s+(.*)$", statement, re.I | re.S)
        assert m, statement[:80]
        table, rest = m.group(1), m.group(2)
        am = re.match(r"ADD COLUMN [`\"]?([A-Za-z0-9_]+)", rest, re.I)
        if am:
            return ("schema", table, None, None, f"alter_table_add_column_{am.group(1)}")
        rm = re.match(r"RENAME TO [`\"]?([A-Za-z0-9_]+)", rest, re.I)
        if rm:
            return ("schema", table, None, None, f"alter_table_rename_to_{rm.group(1)}")
        raise AssertionError(f"unhandled ALTER form: {statement[:100]}")
    if upper.startswith("DROP TABLE"):
        m = re.match(r"DROP TABLE (?:IF EXISTS )?[`\"]?([A-Za-z0-9_]+)", statement, re.I)
        assert m, statement[:80]
        return ("schema", m.group(1), None, None, "drop_table")
    # seed DML
    m = re.match(r"(?:INSERT OR IGNORE INTO|INSERT INTO|UPDATE|DELETE FROM|REPLACE INTO)\s+[`\"]?([A-Za-z0-9_]+)", statement, re.I)
    assert m, statement[:80]
    return ("seed", m.group(1), None, None, None)


def lookup_seed_action(version, statement, catalogue_seed_actions=None):
    """The hand-assigned seed action for a statement, or None.

    Catalogue-derived exact match first (post-P0 hand-added seeds),
    then the P0 SEED_ACTIONS table. Returns None when the statement
    has no hand-assigned action — the caller falls back to the
    copy-INSERT form, which must NOT shadow a hand-assigned action:
    v58's copy is `insert_from_legacy` in the live catalogue, and a
    copy-first lookup renamed it `insert_copy_from_legacy`, breaking
    the P0 reproduction (S1 #6115, caught by the P0 re-check).
    """
    flat = " ".join(statement.split())
    if catalogue_seed_actions:
        action = catalogue_seed_actions.get(str(version), {}).get(flat)
        if action:
            return action
    for (v, head), action in SEED_ACTIONS.items():
        if v == version and flat.startswith(" ".join(head.split())):
            return action
    return None


def seed_action(version, statement, catalogue_seed_actions=None):
    action = lookup_seed_action(version, statement, catalogue_seed_actions)
    if action:
        return action
    raise AssertionError(f"v{version}: no seed action for: {statement[:100]}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--snapshot", required=True)
    parser.add_argument("--out-dir", required=True)
    parser.add_argument("--expect-count", type=int, default=None)
    parser.add_argument("--seed-actions-json", default=None)
    parser.add_argument(
        "--existing-codes-json",
        default=None,
        help="JSON array of codes already registered in the catalogue; "
        "seeds the re-create collision set for single-version runs.",
    )
    args = parser.parse_args()
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    snap = json.load(open(args.snapshot))
    catalogue_seed_actions = json.load(open(args.seed_actions_json)) if args.seed_actions_json else None

    entries = []           # list of dicts, migration order
    codes_by_version = {}  # version -> [codes]
    shapes = {}            # version -> {prefix, separator, suffix}
    used_codes = set()
    if args.existing_codes_json:
        used_codes.update(json.load(open(args.existing_codes_json)))
    DEFAULT_SHAPE = {"prefix": "\n", "separator": ";\n", "suffix": ";\n"}

    for v_str, mig in sorted(snap.items(), key=lambda kv: int(kv[0])):
        version = int(v_str)
        sql = mig["sql"]
        pieces = [p.strip() for p in sql.split(";") if p.strip()]
        # --- shape ---
        prefix = "\n" if sql.startswith("\n") else ""
        if sql.endswith(";\n"):
            suffix = ";\n"
        elif sql.endswith(";"):
            suffix = ";"
        else:
            suffix = ""
        seps = set()
        pos = 0
        for piece in pieces[:-1]:
            start = sql.find(piece, pos)
            assert start >= 0
            semi = sql.find(";", start + len(piece))
            assert semi >= 0
            nxt = sql[semi + 1:]
            ws = nxt[:len(nxt) - len(nxt.lstrip())]
            seps.add(";" + ws)
            pos = semi + 1
        assert len(seps) <= 1, f"v{version}: mixed separators {seps}"
        separator = next(iter(seps)) if seps else ";\n"
        shape = {"prefix": prefix, "separator": separator, "suffix": suffix}
        if shape != DEFAULT_SHAPE:
            shapes[version] = shape
        # verify assembly reproduces the sql byte-for-byte
        assembled = prefix + separator.join(pieces) + suffix
        assert assembled == sql, f"v{version}: assembly mismatch\n{assembled[:200]!r}\nvs\n{sql[:200]!r}"
        # --- entries ---
        codes = []
        for piece in pieces:
            kind, table, index, constraint, action_base = classify(piece)
            if kind == "seed":
                # Hand-assigned action first (v58's copy stays
                # insert_from_legacy); the copy-INSERT form is the
                # fallback for unassigned copies (0109's 26).
                action = lookup_seed_action(version, piece, catalogue_seed_actions) or copy_insert_action(piece)
                if action is None:
                    raise AssertionError(f"v{version}: no seed action for: {piece[:100]}")
            else:
                action = action_base
            code = f"{kind}.d1.{table}.{action}"
            if code in used_codes:
                # collision: a re-create of an existing table/index —
                # the version-suffixed action keeps the plain code's
                # meaning. Tables drop the distinguishing part (the
                # table is the code's middle segment); indexes keep
                # their name in the action (two indexes on one table
                # must not collide with each other).
                assert kind == "schema", f"unexpected code collision: {code}"
                if action == "create_table":
                    action = f"create_table_m{version:04d}"
                elif action.startswith("create_unique_index_") or action.startswith("create_index_"):
                    action = f"{action}_m{version:04d}"
                else:
                    raise AssertionError(f"unexpected code collision: {code}")
                code = f"{kind}.d1.{table}.{action}"
            assert code not in used_codes, f"duplicate code after disambiguation: {code}"
            assert CODE_RE.match(code), f"bad code: {code}"
            assert WORD_RE.match(table), f"bad table: {table}"
            assert "`" not in piece and "${" not in piece, f"template-unsafe statement v{version}: {piece[:80]}"
            # literal-names-table / index / constraint (mirrors the P0 validator)
            assert re.search(rf"\b{re.escape(table)}\b", piece, re.I), f"statement does not name its table v{version}: {piece[:80]}"
            if index:
                assert re.search(rf"\b{re.escape(index)}\b", piece, re.I), f"statement does not name its index v{version}: {piece[:80]}"
            if constraint:
                assert re.search(rf"\b{re.escape(constraint)}\b", piece, re.I), f"statement does not name its constraint v{version}: {piece[:80]}"
            used_codes.add(code)
            codes.append(code)
            entries.append({
                "code": code, "table": table, "index": index, "constraint": constraint,
                "statement": piece, "kind": kind, "version": version,
            })
        codes_by_version[version] = codes

    if args.expect_count is not None:
        assert len(entries) == args.expect_count, f"expected {args.expect_count} entries, got {len(entries)}"

    print(f"entries: {len(entries)}")
    print(f"schema: {sum(1 for e in entries if e['kind']=='schema')}, seed: {sum(1 for e in entries if e['kind']=='seed')}")
    print(f"non-default shapes: {len(shapes)} versions: {sorted(shapes)}")
    print(f"codes unique: {len(used_codes)}")
    constraints = [e for e in entries if e['constraint']]
    print(f"entries with a named constraint: {len(constraints)}")
    for e in constraints:
        print(f"  {e['code']} constraint={e['constraint']}")
    json.dump(entries, open(out_dir / "d1-entries.json", "w"), indent=1)
    json.dump(codes_by_version, open(out_dir / "d1-codes-by-version.json", "w"), indent=1)
    json.dump(shapes, open(out_dir / "d1-shapes.json", "w"), indent=1)
    print("wrote d1-entries.json, d1-codes-by-version.json, d1-shapes.json")


if __name__ == "__main__":
    main()
