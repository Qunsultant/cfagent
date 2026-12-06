// @vitest-environment node
/**
 * #7245 — the D1 referential-spine reconciler (migration 0109, #6115)
 * and the atomic batch in applyMigrations.
 *
 * The production failure: 0109's re-create statements are not
 * idempotent (bare RENAME / CREATE TABLE / plain INSERT SELECT /
 * DROP TABLE), and applyMigrations ran them one-by-one with the
 * `_migrations` marker last — so a mid-migration failure left a
 * half-migrated DB whose retry fails at the first statement whose
 * precondition no longer holds (live: ALTER TABLE
 * agent_bundle_purchases RENAME failing because the rename already
 * ran). Every lazy ensure then failed its read, and the
 * job_run_records identity index (re-created only in 0109's late
 * index section) was missing, so every ledger insert failed.
 *
 * These tests simulate partial 0109 states by running a prefix (or a
 * subset) of the migration's own catalogue statements — the faithful
 * shape of a mid-migration crash — then call applyMigrations and
 * assert convergence: the marker, the 0109 table shapes, the identity
 * index, no legacy tables, and the data-dependent copies falling back
 * to the default tenant/platform instead of failing.
 *
 * Dates are dynamic (Date.now()); no fixed calendar literal appears.
 */
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { sql, type SQL } from "drizzle-orm";
import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core";
import {
  ALL_MIGRATIONS,
  applyMigrations,
  MIGRATION_0109_D1_REFERENTIAL_SPINE,
  MIGRATION_0110_REPORT_CONFIRMATIONS,
  type DataMigration,
  type MigrationDb,
} from "../src/data/migrationRunner";
import {
  isReferentialSpineComplete,
  reconcileReferentialSpine,
} from "../src/data/migrationReconciler";
import { createDrizzleD1Db } from "../src/data/d1QueryLogger";
import { createD1QuotaPort } from "../src/data/d1QuotaAdapter";
import { MockD1Database } from "./mock-d1";
import { D1_CATALOGUE, D1_MIGRATION_CODES } from "../src/data/schemaComponent/d1Catalogue";

const dialect = new SQLiteSyncDialect();

/**
 * MigrationDb over node:sqlite, with a batch-capable raw client
 * ($client) mirroring MockD1Database: prepare/bind/run + a batch that
 * wraps its statements in one transaction (BEGIN/COMMIT, ROLLBACK on
 * failure). A second constructor flag drops the $client, exercising
 * the statement-loop fallback instead.
 */
class TestMigrationDb implements MigrationDb {
  readonly sqlite = new DatabaseSync(":memory:");
  readonly $client: {
    prepare(sqlText: string): {
      bind(...params: unknown[]): { run(): Promise<unknown>; all(): Promise<unknown> };
    };
    batch(statements: Array<{ run(): Promise<unknown> }>): Promise<unknown[]>;
  } | undefined;

  constructor(withBatchClient = true) {
    if (!withBatchClient) {
      this.$client = undefined;
      return;
    }
    const sqlite = this.sqlite;
    this.$client = {
      prepare(sqlText: string) {
        return {
          bind(...params: unknown[]) {
            return {
              async run() {
                return sqlite.prepare(sqlText).run(...(params as any[]));
              },
              async all() {
                return { results: sqlite.prepare(sqlText).all(...(params as any[])) };
              },
            };
          },
        };
      },
      async batch(statements: Array<{ run(): Promise<unknown> }>) {
        const results: unknown[] = [];
        sqlite.exec("BEGIN");
        try {
          for (const stmt of statements) results.push(await stmt.run());
          sqlite.exec("COMMIT");
        } catch (error) {
          sqlite.exec("ROLLBACK");
          throw error;
        }
        return results;
      },
    };
  }

  async all<T>(query: SQL): Promise<T[]> {
    const built = dialect.sqlToQuery(query);
    return this.sqlite.prepare(built.sql).all(...(built.params as any[])) as T[];
  }

  async run(query: SQL): Promise<unknown> {
    const built = dialect.sqlToQuery(query);
    return this.sqlite.prepare(built.sql).run(...(built.params as any[]));
  }

  async execRaw(text: string): Promise<void> {
    await this.run(sql.raw(text));
  }

  tableSql(name: string): string | undefined {
    const row = this.sqlite
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(name) as { sql?: string } | undefined;
    return row?.sql;
  }

  tableExists(name: string): boolean {
    return this.tableSql(name) !== undefined;
  }

  indexExists(name: string): boolean {
    const row = this.sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = ?")
      .get(name) as { name?: string } | undefined;
    return row !== undefined;
  }

  markerVersion(version: number): { version: number; name: string } | undefined {
    return this.sqlite
      .prepare("SELECT version, name FROM _migrations WHERE version = ?")
      .get(version) as { version: number; name: string } | undefined;
  }
}

function splitStatements(sqlText: string): string[] {
  return sqlText
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

const MIGRATION_0109_STATEMENTS = splitStatements(MIGRATION_0109_D1_REFERENTIAL_SPINE.sql);
const CODES_0109 = D1_MIGRATION_CODES[109] as readonly string[];

async function applyBefore0109(db: TestMigrationDb): Promise<void> {
  await applyMigrations(
    db,
    ALL_MIGRATIONS.filter((m) => m.version < 109),
    Date.now(),
  );
}

/** Run the first `count` statements of the 0109 migration (a mid-migration crash). */
async function run0109Prefix(db: TestMigrationDb, count: number): Promise<void> {
  for (const statement of MIGRATION_0109_STATEMENTS.slice(0, count)) {
    await db.execRaw(statement);
  }
}

describe("d1 referential-spine reconciler (#7245)", () => {
  it("fresh DB: applyMigrations converges 0109, records the marker, and is a no-op on re-run", async () => {
    const db = new TestMigrationDb();
    const applied = await applyMigrations(
      db,
      ALL_MIGRATIONS.filter((m) => m.version <= 109),
      Date.now(),
    );
    expect(applied).toContain(109);
    expect(db.markerVersion(109)?.name).toBe("0109_d1_referential_spine");
    expect(db.indexExists("job_run_records_identity_idx")).toBe(true);
    expect(await isReferentialSpineComplete(db)).toBe(true);
    // The reconciler is idempotent on a complete spine: nothing runs.
    const summary = await reconcileReferentialSpine(db);
    expect(summary.mastersCreated).toBe(0);
    expect(summary.tablesRecreated).toBe(0);
    expect(summary.copiesRun).toBe(0);
    expect(summary.legacyDropped).toBe(0);
    expect(summary.indexesCreated).toBe(0);
    expect(summary.alreadyComplete).toBe(CODES_0109.length);
    // A second ensure applies nothing.
    expect(await applyMigrations(db, ALL_MIGRATIONS.filter((m) => m.version <= 109), Date.now())).toEqual([]);
  });

  it("partial 0109 after the first table's rename converges (the live RENAME failure)", async () => {
    const db = new TestMigrationDb();
    await applyBefore0109(db);
    // 6 master creates + the agent_bundle_purchases rename: the exact
    // state a crash after 7 statements leaves. A plain retry would
    // fail the RENAME (the table is already _legacy).
    await run0109Prefix(db, 7);
    expect(db.tableExists("agent_bundle_purchases")).toBe(false);
    expect(db.tableExists("agent_bundle_purchases_legacy")).toBe(true);
    await expect(
      applyMigrations(db, [MIGRATION_0109_D1_REFERENTIAL_SPINE], Date.now()),
    ).resolves.toContain(109);
    expect(db.markerVersion(109)?.name).toBe("0109_d1_referential_spine");
    expect(db.tableExists("agent_bundle_purchases")).toBe(true);
    expect(db.tableExists("agent_bundle_purchases_legacy")).toBe(false);
    expect(db.tableSql("agent_bundle_purchases")).toContain("fk_agent_bundle_purchases_bundle_id");
    expect(db.indexExists("job_run_records_identity_idx")).toBe(true);
    expect(await isReferentialSpineComplete(db)).toBe(true);
  });

  it("partial 0109 after rename + create converges (live new/empty, legacy present)", async () => {
    const db = new TestMigrationDb();
    await applyBefore0109(db);
    await run0109Prefix(db, 8);
    expect(db.tableExists("agent_bundle_purchases")).toBe(true);
    expect(db.tableExists("agent_bundle_purchases_legacy")).toBe(true);
    await applyMigrations(db, [MIGRATION_0109_D1_REFERENTIAL_SPINE], Date.now());
    expect(db.tableExists("agent_bundle_purchases_legacy")).toBe(false);
    expect(db.markerVersion(109)).toBeDefined();
    expect(await isReferentialSpineComplete(db)).toBe(true);
  });

  it("partial 0109 after all re-creates but before the indexes converges (identity index created)", async () => {
    const db = new TestMigrationDb();
    await applyBefore0109(db);
    // 6 masters + 26 tables x 4 statements = 110: every re-create done,
    // none of the 76 indexes. The ledger insert needs the identity index.
    await run0109Prefix(db, 110);
    expect(db.indexExists("job_run_records_identity_idx")).toBe(false);
    await applyMigrations(db, [MIGRATION_0109_D1_REFERENTIAL_SPINE], Date.now());
    expect(db.indexExists("job_run_records_identity_idx")).toBe(true);
    expect(db.markerVersion(109)).toBeDefined();
    expect(await isReferentialSpineComplete(db)).toBe(true);
  });

  it("an unresolvable tenant fails loudly through the reconciler (never a silent wrong tenant)", async () => {
    const db = new TestMigrationDb();
    await applyBefore0109(db);
    // A version move whose user has NO profile (tenant unresolvable):
    // the catalogue copy's fail-closed CASE yields NULL and the NOT
    // NULL rejects — exactly as the original migration does (#6115).
    // The reconciler must NOT substitute the default tenant for it.
    await db.execRaw(
      `INSERT INTO agent_version_moves (id, user_id, segment, moved_by, moved_at_ms) VALUES ('move-unresolved', 'ghost-login', 'default', 'test', 1000)`,
    );
    // Run every 0109 statement EXCEPT the three data-dependent copies,
    // their drops, and all indexes — the reconciler must do those.
    const skip = new Set([
      "seed.d1.agent_version_moves.insert_copy_from_legacy",
      "seed.d1.agent_referral_codes.insert_copy_from_legacy",
      "seed.d1.job_run_records.insert_copy_from_legacy",
      "schema.d1.agent_version_moves_legacy.drop_table",
      "schema.d1.agent_referral_codes_legacy.drop_table",
      "schema.d1.job_run_records_legacy.drop_table",
    ]);
    for (const code of CODES_0109) {
      if (skip.has(code)) continue;
      if (code.includes(".create_index_") || code.includes(".create_unique_index_")) continue;
      const entry = D1_CATALOGUE.get(code);
      await db.execRaw(entry.statement);
    }
    await expect(
      applyMigrations(db, [MIGRATION_0109_D1_REFERENTIAL_SPINE], Date.now()),
    ).rejects.toThrow();
    // The migration did not complete: no marker, the ghost row was
    // never silently attributed, and the failed copy is atomic (the
    // live table is still empty — nothing was half-copied).
    expect(db.markerVersion(109)).toBeUndefined();
    const count = (
      db.sqlite.prepare("SELECT COUNT(*) AS n FROM agent_version_moves").get() as { n: number }
    ).n;
    expect(count).toBe(0);
    expect(db.tableExists("agent_version_moves_legacy")).toBe(true);
  });

  it("resolvable data-dependent copies converge verbatim", async () => {
    const db = new TestMigrationDb();
    await applyBefore0109(db);
    // (a) a pre-existing ledger row with its platform/tenant set —
    // the verbatim copy preserves them.
    await db.execRaw(
      `INSERT INTO job_run_records (system, job_id, operation, started, finished, outcome, triggered_by, platform_id, tenant_id) VALUES ('test-system', 'test-job', 'run', '2020-01-01T00:00:00.000Z', '2020-01-01T00:01:00.000Z', 'completed', 'test', 'cfagent', 'primary')`,
    );
    // (b) a version move whose user has exactly one profile (resolvable).
    await db.execRaw(
      `INSERT INTO agent_user_profiles (user_login, tenant_id, internal_user_id, updated_at_ms) VALUES ('known-login', 'tenant-abc', 'user-known', 1000)`,
    );
    await db.execRaw(
      `INSERT INTO agent_version_moves (id, user_id, segment, moved_by, moved_at_ms) VALUES ('move-resolved', 'known-login', 'default', 'test', 1000)`,
    );
    // Run every 0109 statement EXCEPT the three data-dependent copies,
    // their drops, and all indexes — the reconciler must do those.
    const skip = new Set([
      "seed.d1.agent_version_moves.insert_copy_from_legacy",
      "seed.d1.agent_referral_codes.insert_copy_from_legacy",
      "seed.d1.job_run_records.insert_copy_from_legacy",
      "schema.d1.agent_version_moves_legacy.drop_table",
      "schema.d1.agent_referral_codes_legacy.drop_table",
      "schema.d1.job_run_records_legacy.drop_table",
    ]);
    for (const code of CODES_0109) {
      if (skip.has(code)) continue;
      if (code.includes(".create_index_") || code.includes(".create_unique_index_")) continue;
      const entry = D1_CATALOGUE.get(code);
      await db.execRaw(entry.statement);
    }
    await applyMigrations(db, [MIGRATION_0109_D1_REFERENTIAL_SPINE], Date.now());
    expect(db.markerVersion(109)).toBeDefined();
    expect(await isReferentialSpineComplete(db)).toBe(true);
    const ledger = db.sqlite
      .prepare("SELECT platform_id, tenant_id FROM job_run_records WHERE job_id = 'test-job'")
      .get() as { platform_id: string; tenant_id: string };
    expect(ledger).toEqual({ platform_id: "cfagent", tenant_id: "primary" });
    const resolved = db.sqlite
      .prepare("SELECT tenant_id FROM agent_version_moves WHERE id = 'move-resolved'")
      .get() as { tenant_id: string };
    expect(resolved).toEqual({ tenant_id: "tenant-abc" });
    expect(db.tableExists("job_run_records_legacy")).toBe(false);
    expect(db.tableExists("agent_version_moves_legacy")).toBe(false);
  });

  it("the ledger insert works after convergence (identity index + ON CONFLICT)", async () => {
    const db = new TestMigrationDb();
    await applyBefore0109(db);
    await run0109Prefix(db, 110);
    await applyMigrations(db, [MIGRATION_0109_D1_REFERENTIAL_SPINE], Date.now());
    // The insert shape the ledger adapter uses; FK enforcement is OFF
    // in this session (the runner leaves it OFF), as in production.
    await db.execRaw("PRAGMA foreign_keys = OFF");
    const insert =
      `INSERT INTO job_run_records (system, job_id, operation, started, finished, outcome, triggered_by, platform_id, tenant_id) VALUES ('test-system', 'ledger-job', 'run', '2020-01-01T00:00:00.000Z', '2020-01-01T00:01:00.000Z', 'completed', 'test', 'cfagent', 'primary') ON CONFLICT(job_id, started, finished) DO NOTHING`;
    await db.execRaw(insert);
    await db.execRaw(insert);
    const count = (
      db.sqlite
        .prepare("SELECT COUNT(*) AS n FROM job_run_records WHERE job_id = 'ledger-job'")
        .get() as { n: number }
    ).n;
    expect(count).toBe(1);
  });

  /**
   * #7296 — the production state: the 0109 rename for
   * agent_referral_codes ran under the old (pre-#7245) runner, then
   * the live table was re-created in its pre-0109 shape as an EMPTY
   * shell while the legacy table holds the row. (The exact production
   * transition into this state is not derivable from code — the
   * recreate route refuses it when a legacy table exists and the
   * 0066 re-run is marker-gated — so the test reproduces the STATE,
   * not a guessed transition: rename + old-shape re-create.)
   */
  async function reproduce7296ShellState(db: TestMigrationDb): Promise<void> {
    await applyBefore0109(db);
    // A profile row so the 0109 copy can resolve the issuer's tenant.
    await db.execRaw(
      `INSERT INTO agent_user_profiles (user_login, display_name, phone, email, updated_at_ms, internal_user_id, tenant_id, idp_issuer, idp_attributes_json, provenance_json, idp_updated_at_ms) VALUES ('issuer-login', NULL, NULL, NULL, 1000, 'user-issuer', 'tenant-abc', NULL, NULL, NULL, NULL)`,
    );
    await db.execRaw(
      `INSERT INTO agent_referral_code_rules (id, product_id, issuer, runs_per_code, reusable, expiry_days, attribution_mode, max_redemptions_per_code, max_redemptions_per_login, global_cap, redemption_count, active, created_at_ms, updated_at_ms) VALUES ('rule-7296', 'test-product', 'platform_admin', 5, 0, 30, 'attribution', 1, 1, NULL, 0, 0, 1000, 1000)`,
    );
    await db.execRaw(
      `INSERT INTO agent_referral_codes (id, code_hash, display_prefix, rule_id, product_id, kind, issuer_login, issuer_kind, referrer_user_id, tenant_scope, runs, reusable, expires_at_ms, revoked_at_ms, redemption_count, created_at_ms) VALUES ('code-7296', 'hash-7296', 'TEST', 'rule-7296', 'test-product', 'single', 'issuer-login', 'platform_admin', NULL, NULL, 5, 0, NULL, NULL, 0, 1000)`,
    );
    const rename = D1_CATALOGUE.get(
      "schema.d1.agent_referral_codes.alter_table_rename_to_agent_referral_codes_legacy",
    );
    await db.execRaw(rename.statement);
    const shell = D1_CATALOGUE.get("schema.d1.agent_referral_codes.create_table");
    await db.execRaw(shell.statement);
    expect(db.tableExists("agent_referral_codes")).toBe(true);
    expect(db.tableExists("agent_referral_codes_legacy")).toBe(true);
    const live = (
      db.sqlite.prepare("SELECT COUNT(*) AS n FROM agent_referral_codes").get() as { n: number }
    ).n;
    expect(live).toBe(0);
    const legacy = (
      db.sqlite.prepare("SELECT COUNT(*) AS n FROM agent_referral_codes_legacy").get() as { n: number }
    ).n;
    expect(legacy).toBe(1);
  }

  it("an empty-shell live table with legacy present converges (#7296)", async () => {
    const db = new TestMigrationDb();
    await reproduce7296ShellState(db);
    // The pre-fix reconciler throws here — the production error.
    const summary = await reconcileReferentialSpine(db);
    expect(summary.emptyShellsDropped).toBe(1);
    expect(db.tableExists("agent_referral_codes_legacy")).toBe(false);
    expect(await isReferentialSpineComplete(db)).toBe(true);
    // The verbatim copy restored the row from legacy, tenant resolved.
    const row = db.sqlite
      .prepare("SELECT tenant_id FROM agent_referral_codes WHERE id = 'code-7296'")
      .get() as { tenant_id: string };
    expect(row).toEqual({ tenant_id: "tenant-abc" });
  });

  it("the #7296 production state converges through applyMigrations and unblocks 0110–0113", async () => {
    const db = new TestMigrationDb();
    await reproduce7296ShellState(db);
    await expect(
      applyMigrations(
        db,
        ALL_MIGRATIONS.filter((m) => m.version <= 113),
        Date.now(),
      ),
    ).resolves.toContain(109);
    expect(db.markerVersion(109)?.name).toBe("0109_d1_referential_spine");
    for (const version of [110, 111, 112, 113]) {
      expect(db.markerVersion(version)).toBeDefined();
    }
    expect(db.indexExists("job_run_records_identity_idx")).toBe(true);
    expect(await isReferentialSpineComplete(db)).toBe(true);
    expect(db.tableExists("agent_referral_codes_legacy")).toBe(false);
  });

  it("a non-empty live table with legacy present still fails closed (#7296 guard)", async () => {
    const db = new TestMigrationDb();
    await reproduce7296ShellState(db);
    // A second truth in the live shell: a conflicting row.
    await db.execRaw(
      `INSERT INTO agent_referral_codes (id, code_hash, display_prefix, rule_id, product_id, kind, issuer_login, issuer_kind, referrer_user_id, tenant_scope, runs, reusable, expires_at_ms, revoked_at_ms, redemption_count, created_at_ms) VALUES ('code-shell', 'hash-shell', 'SHEL', 'rule-7296', 'test-product', 'single', 'issuer-login', 'platform_admin', NULL, NULL, 5, 0, NULL, NULL, 0, 1000)`,
    );
    await expect(
      applyMigrations(db, [MIGRATION_0109_D1_REFERENTIAL_SPINE], Date.now()),
    ).rejects.toThrow("refusing to guess which copy is the truth");
    expect(db.markerVersion(109)).toBeUndefined();
    // Nothing was dropped or copied: both copies intact, no data loss.
    expect(db.tableExists("agent_referral_codes_legacy")).toBe(true);
    const live = (
      db.sqlite.prepare("SELECT COUNT(*) AS n FROM agent_referral_codes").get() as { n: number }
    ).n;
    expect(live).toBe(1);
    const legacy = (
      db.sqlite.prepare("SELECT COUNT(*) AS n FROM agent_referral_codes_legacy").get() as { n: number }
    ).n;
    expect(legacy).toBe(1);
  });

  it("a failing migration rolls back its chunk on the batch path and records no marker", async () => {    const db = new TestMigrationDb();
    const failing: DataMigration = {
      version: 9001,
      name: "9001_batch_rollback_probe",
      sql: [
        "CREATE TABLE batch_probe (id TEXT PRIMARY KEY)",
        "INSERT INTO batch_probe_missing_table (id) VALUES ('x')",
      ].join("; "),
    };
    await expect(applyMigrations(db, [failing], Date.now())).rejects.toThrow();
    expect(db.tableExists("batch_probe")).toBe(false);
    expect(db.markerVersion(9001)).toBeUndefined();
  });

  it("a migration applies through the batch path and records its marker", async () => {
    const db = new TestMigrationDb();
    const applied = await applyMigrations(db, [MIGRATION_0110_REPORT_CONFIRMATIONS], Date.now());
    expect(applied).toEqual([110]);
    expect(db.markerVersion(110)?.name).toBe("0110_report_confirmations");
    expect(db.tableExists("mas_report_confirmations")).toBe(true);
  });

  it("the statement-loop fallback still applies a migration when no batch client exists", async () => {
    const db = new TestMigrationDb(false);
    const applied = await applyMigrations(db, [MIGRATION_0110_REPORT_CONFIRMATIONS], Date.now());
    expect(applied).toEqual([110]);
    expect(db.markerVersion(110)?.name).toBe("0110_report_confirmations");
  });

  it("concurrent ensures over one binding serialize: no nested transaction", async () => {
    // The batch path holds BEGIN…COMMIT across awaits, and several
    // ensures share one connection (D1QuotaPort runs the ledger,
    // counter and alias ensures concurrently over three handles on
    // the same binding). The old statement loop was safe under
    // that concurrency; the batch path is not — the second BEGIN
    // throws "cannot start a transaction within a transaction" on
    // the shared connection. The per-connection lock in
    // applyMigrations serializes them; without it this Promise.all
    // rejects. Three logger-wrapped handles over one MockD1Database
    // is the production shape (the logger registers every proxy
    // against the one raw binding, so all three resolve to one lock).
    const d1 = new MockD1Database() as any;
    const probe = (version: number, table: string): DataMigration => ({
      version,
      name: `${version}_concurrent_lock_probe`,
      sql: `CREATE TABLE ${table} (id TEXT PRIMARY KEY)`,
    });
    const handles = [0, 1, 2].map(() => createDrizzleD1Db(d1) as unknown as MigrationDb);
    const applied = await Promise.all([
      applyMigrations(handles[0], [probe(9002, "lock_probe_a")], Date.now()),
      applyMigrations(handles[1], [probe(9003, "lock_probe_b")], Date.now()),
      applyMigrations(handles[2], [probe(9004, "lock_probe_c")], Date.now()),
    ]);
    expect(applied.flat().sort()).toEqual([9002, 9003, 9004]);
    const rows = d1.sqlite
      .prepare("SELECT version FROM _migrations WHERE version IN (9002, 9003, 9004) ORDER BY version")
      .all() as Array<{ version: number }>;
    expect(rows.map((r) => r.version)).toEqual([9002, 9003, 9004]);
    for (const table of ["lock_probe_a", "lock_probe_b", "lock_probe_c"]) {
      expect(
        d1.sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table),
      ).toBeDefined();
    }
  });

  it("D1QuotaPort.ensureSchema applies over one binding (the production concurrent shape)", async () => {
    // The literal regression: D1QuotaPort.ensureSchema runs the
    // ledger (0097), counter (0108) and alias ensures concurrently
    // via Promise.all over three handles on one binding, and the
    // premium options-scan route charges through it — the nested
    // BEGIN made the quota gate return QUOTA_UNAVAILABLE, so the
    // route answered 200 without ever executing the scan.
    const d1 = new MockD1Database() as any;
    await expect(createD1QuotaPort(d1).ensureSchema()).resolves.toBeUndefined();
    expect(d1.sqlite.isTransaction).toBe(false);
  });
});
