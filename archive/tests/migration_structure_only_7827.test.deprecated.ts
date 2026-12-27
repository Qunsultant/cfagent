// superseded-by: docs/supra/suprareg.md (#8070 archive absorption, Joint-Successors #8763)
// @vitest-environment node
/**
 * #7827 item 2 — migrations structure-only, transforms in seeding:
 * - the migration gate refuses ALL DML by name;
 * - 0011 structure + seeding transform preserves parent rows
 *   (JSON columns discarded, join tables start empty);
 * - 0012 backfill reproduced in seeding (stock -> equity);
 * - a transformed-key collision refuses by name, legacy retained;
 * - rerun with no legacy tables is a verified no-op.
 */
import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { GENERATED_SQL_MIGRATIONS, splitSqlBreakpoints } from "../src/data/migrations/index.deprecated";
import { assertMigrationsDdlOnly } from "../src/supra/suprapod/core/migrationJob";
import {
  runLegacySeedTransforms,
  type LegacyTransformDb,
} from "../src/supra/suprareg/seeding/legacyTransforms";

function transformDb(db: DatabaseSync): LegacyTransformDb {
  return {
    prepare: (sql: string) => ({
      bind: (...params: unknown[]) => ({
        run: async () => db.prepare(sql).run(...(params as never[])),
        first: async <T>() =>
          (db.prepare(sql).get(...(params as never[])) ?? null) as T | null,
        all: async <T>() => db.prepare(sql).all(...(params as never[])) as T[],
      }),
    }),
  };
}

describe("#7827 item 2: migration gate refuses all DML", () => {
  it("every shipped migration statement is DDL", () => {
    const census = assertMigrationsDdlOnly();
    expect(census.migrations).toBe(GENERATED_SQL_MIGRATIONS.length);
    expect(census.statements).toBeGreaterThan(0);
    for (const migration of GENERATED_SQL_MIGRATIONS) {
      for (const statement of migration.statements) {
        const stripped = statement.replace(/--.*$/gm, "").trim();
        expect(stripped, migration.tag).not.toMatch(
          /^(INSERT|UPDATE|DELETE|REPLACE)\b/i,
        );
      }
    }
  });
});

describe("#7827 item 2: seeding reproduces 0011 + 0012 transforms", () => {
  it("0011 parents preserved, JSON discarded, join tables empty, legacy dropped", async () => {
    const db = new DatabaseSync(":memory:");
    db.exec(`
      CREATE TABLE agent_products (id TEXT PRIMARY KEY);
      CREATE TABLE product_versions (id TEXT PRIMARY KEY);
      CREATE TABLE agent_thesis_realizations (tenant_id TEXT, outcome_id TEXT, PRIMARY KEY (tenant_id, outcome_id));
      CREATE TABLE agent_product_bundles (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, price_usd REAL NOT NULL,
        period_days INTEGER NOT NULL, included_runs_per_member INTEGER NOT NULL,
        approval_status TEXT NOT NULL DEFAULT 'proposed', approved_by TEXT,
        approved_at_ms INTEGER, active INTEGER NOT NULL,
        created_at_ms INTEGER NOT NULL, updated_at_ms INTEGER NOT NULL,
        member_product_ids TEXT
      );
      CREATE TABLE agent_calibration_decisions (
        id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, actor_key TEXT NOT NULL,
        prompt_key TEXT NOT NULL, dimension TEXT NOT NULL, slice_key TEXT NOT NULL,
        snapshot_json TEXT NOT NULL, calibration_note TEXT NOT NULL,
        proposed_by TEXT NOT NULL, proposed_at_ms INTEGER NOT NULL,
        status TEXT NOT NULL, decided_by TEXT, decided_at_ms INTEGER,
        applied_by TEXT, applied_at_ms INTEGER, prior_note TEXT,
        superseded_by TEXT, expired_by TEXT, expired_at_ms INTEGER,
        created_at_ms INTEGER NOT NULL, updated_at_ms INTEGER NOT NULL,
        falsifying_outcome_ids_json TEXT
      );
      CREATE TABLE agent_bulk_moves (
        id TEXT PRIMARY KEY, product_id TEXT NOT NULL, segment_scope TEXT,
        moved_by TEXT NOT NULL, reason TEXT, status TEXT NOT NULL,
        moved_count INTEGER NOT NULL, skipped_count INTEGER NOT NULL,
        failed_count INTEGER NOT NULL, started_at_ms INTEGER NOT NULL,
        finished_at_ms INTEGER, target_version_ids_json TEXT
      );
      CREATE TABLE strategies (id TEXT PRIMARY KEY, kind TEXT NOT NULL);
      INSERT INTO agent_products VALUES ('prod-1');
      INSERT INTO agent_product_bundles VALUES ('b1','Bundle',9.5,30,10,'approved','op',1,1,1,2,'["prod-1"]');
      INSERT INTO agent_calibration_decisions VALUES ('d1','t1','a','p','dim','s','{}','note','op',1,'proposed',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,1,2,'["o1"]');
      INSERT INTO agent_bulk_moves VALUES ('m1','prod-1',NULL,'op',NULL,'done',3,0,0,1,2,'{"a":"v1"}');
      INSERT INTO strategies VALUES ('s1','stock'), ('s2','equity'), ('s3','stock');
    `);
    const migration = GENERATED_SQL_MIGRATIONS.find(
      (entry) => entry.tag === "0011_join_tables_6118",
    )!;
    for (const statement of splitSqlBreakpoints(migration.sql)) db.exec(statement);
    // Structure only: parents empty, legacy retained with the rows.
    expect(db.prepare("SELECT COUNT(*) AS n FROM agent_product_bundles").get()).toEqual({ n: 0 });
    expect(db.prepare("SELECT COUNT(*) AS n FROM agent_product_bundles_6118_legacy").get()).toEqual({ n: 1 });

    const counts = await runLegacySeedTransforms(transformDb(db));
    expect(counts.transforms.map((t) => [t.table, t.expected, t.actual, t.dropped])).toEqual([
      ["agent_product_bundles", 1, 1, true],
      ["agent_calibration_decisions", 1, 1, true],
      ["agent_bulk_moves", 1, 1, true],
    ]);
    expect(counts.strategiesKindUpdated).toBe(2);
    expect(db.prepare("SELECT id, name FROM agent_product_bundles").get()).toEqual({ id: "b1", name: "Bundle" });
    expect(db.prepare("SELECT COUNT(*) AS n FROM agent_bundle_members").get()).toEqual({ n: 0 });
    expect(db.prepare("SELECT kind FROM strategies ORDER BY id").all()).toEqual([
      { kind: "equity" }, { kind: "equity" }, { kind: "equity" },
    ]);
    expect(
      db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%_legacy'").all(),
    ).toEqual([]);

    // Rerun: verified no-op.
    const again = await runLegacySeedTransforms(transformDb(db));
    expect(again).toEqual({ transforms: [], strategiesKindUpdated: 0 });
  });

  it("transformed-key collision refuses by name and retains legacy", async () => {
    const db = new DatabaseSync(":memory:");
    db.exec(`
      CREATE TABLE mas_delivery_claims (run_id TEXT NOT NULL, destination TEXT NOT NULL, claimed_at TEXT NOT NULL, PRIMARY KEY (run_id, destination));
      CREATE TABLE mas_delivery_claims_6117_legacy (key TEXT PRIMARY KEY, claimed_at TEXT NOT NULL);
      INSERT INTO mas_delivery_claims_6117_legacy VALUES ('run-1::slack', 't1'), (' run-1 :: slack ', 't2');
    `);
    await expect(runLegacySeedTransforms(transformDb(db))).rejects.toThrow(
      /LEGACY_TRANSFORM_KEY_COLLISION.*mas_delivery_claims/,
    );
    expect(db.prepare("SELECT COUNT(*) AS n FROM mas_delivery_claims_6117_legacy").get()).toEqual({ n: 2 });
  });
});
