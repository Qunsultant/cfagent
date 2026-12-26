// @vitest-environment node
/**
 * Issue #7353 — restore the Stock Market Screen schedule 36T9yF2WQ.
 *
 * Regressions analysis (what used to work, what changed, is it a
 * regression): the schedule existed and fired in the DO era — the
 * owner triggered it via Trigger Now on 2026-11-22. The #6503
 * DO→D1 store cutover (merged 2026-11-26) moved the live schedule
 * store to D1 with NO-COPY by owner direction (2026-11-25): D1
 * started empty, and the D1 seeds never named this row, so it stayed
 * behind in the DO `unified_schedules` table. It vanished from the
 * panel once the Worker schedules list went D1-only (#7007,
 * 2026-12-01). That is the regression: a store move that dropped a
 * live user schedule with no copy and no seed.
 *
 * Named mechanism, with the exonerations established from code:
 * - 0001_seeds.sql touches ONLY the two index-refresh ids
 *   (id-scoped UPDATE ... WHERE id = 'index-refresh-*'); it cannot
 *   touch 36T9yF2WQ. Pinned by "0001_seeds cannot delete it" below.
 * - Migration 0109 (the D1 referential spine) never mentions
 *   `unified_schedules` (zero hits in its 45k-char SQL): its 26
 *   rename → create → copy → drop moves cannot have dropped the row.
 * - The pre-cutover reconciler operates only on 0109 catalogue
 *   entries; the Drizzle cutover (#7279) is CREATE TABLE IF NOT
 *   EXISTS only (zero DROP statements in 0000_initial_schema.sql);
 *   the runtime-DDL removal (#7331) made the schema ensure a no-op.
 * - The row was never seeded anywhere in any era: `36T9yF2WQ`
 *   appears in no commit (`git log -S` is empty) and in no seed.
 *
 * The fix was migration 0002; #7654 moves it to the one seeding
 * mechanism: the row is a spine seed row (seedRows.ts), inserted
 * smart-seeded by the seeding job after DDL-only migration.
 * A re-run skips the non-empty table, never clobbers the row.
 */
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import type { SQL } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core";
import {
  DRIZZLE_MIGRATIONS,
  migrateD1Database,
  type MigrationDb,
} from "../src/data/migrationRunner";
import { INITIAL_SCHEMA_SQL, SEEDS_SQL, splitSqlBreakpoints } from "../src/data/migrations/index";
import { etToUtcCron } from "../src/client/options/cronTime";
import { MockD1Database } from "./mock-d1";
import {
  createD1UnifiedScheduleDb,
  D1UnifiedScheduleAdapter,
} from "../src/supra/supratik/adapters/d1UnifiedScheduleAdapter";
import { SPINE_SEED_AREAS } from "../src/supra/suprareg/core/seedRows";

/** #7654 seeding leg for schedules: empty table -> insert rows. */
function seedSchedules(db: TestMigrationDb): void {
  const area = SPINE_SEED_AREAS.find((a) => a.table === "unified_schedules")!;
  const stmt = db.sqlite.prepare(
    `INSERT INTO unified_schedules (${area.columns.join(", ")}) VALUES (${area.columns.map(() => "?").join(", ")})`,
  );
  for (const row of area.rows) stmt.run(...(row as never[]));
}

const require = createRequire(import.meta.url);
const { DatabaseSync } = require("node:sqlite") as {
  DatabaseSync: new (path: string) => {
    exec(sql: string): void;
    prepare(sql: string): {
      run(...args: unknown[]): unknown;
      all(...args: unknown[]): unknown[];
      get(...args: unknown[]): unknown;
    };
  };
};

const dialect = new SQLiteSyncDialect();

/** Raw-SQLite MigrationDb (same harness as the reconciler tests). */
class TestMigrationDb implements MigrationDb {
  readonly sqlite = new DatabaseSync(":memory:");

  async all<T>(query: SQL): Promise<T[]> {
    const built = dialect.sqlToQuery(query);
    return this.sqlite.prepare(built.sql).all(...(built.params as any[])) as T[];
  }

  async run(query: SQL): Promise<unknown> {
    const built = dialect.sqlToQuery(query);
    return this.sqlite.prepare(built.sql).run(...(built.params as any[]));
  }
}

interface ScheduleRow {
  id: string;
  kind: string;
  state: string;
  callback: string | null;
  operation: string | null;
  definition_json: string;
  owner_login: string | null;
  provenance_json: string | null;
  alarm_id: string | null;
  paused_at: string | null;
  created_at: string;
  updated_at: string;
}

function readScheduleRow(db: TestMigrationDb, id: string): ScheduleRow | undefined {
  return db.sqlite.prepare("SELECT * FROM unified_schedules WHERE id = ?").get(id) as
    ScheduleRow | undefined;
}

/** The restored row's definition, parsed. */
function restoredDefinition(row: ScheduleRow): Record<string, any> {
  return JSON.parse(row.definition_json) as Record<string, any>;
}

/**
 * The restored cadence is the form's default cron for this job
 * (weekdays 9:30 AM ET, via the one ET→UTC converter) — the
 * code-owned default, not the original cadence, which is
 * unrecoverable from code or audit (see the migration header).
 */
const RESTORE_REFERENCE_DATE = new Date("2026-12-07T12:00:00.000Z");
const EXPECTED_CRON = etToUtcCron(
  { hour: 9, minute: 30, daysOfWeek: "1-5" },
  RESTORE_REFERENCE_DATE,
);

describe("restore the Stock Market Screen schedule 36T9yF2WQ (#7353)", () => {
  it("migration 0002 exists as Drizzle version 3", () => {
    expect(DRIZZLE_MIGRATIONS.map((m) => m.version)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
    ]);
    const restore = DRIZZLE_MIGRATIONS.find((m) => m.version === 3);
    expect(restore?.tag).toBe("0002_restore_stock_market_screen");
    // #7654 DDL-only: the row lives in the seeding mechanism.
    expect(restore?.statements).toEqual([]);
    const schedules = SPINE_SEED_AREAS.find((a) => a.table === "unified_schedules")!;
    expect(schedules.rows.some((r) => r[0] === "36T9yF2WQ")).toBe(true);
  });

  it("fresh DB: migrations apply [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24] and the row exists with the #7353 definition", async () => {
    const db = new TestMigrationDb();
    expect(await migrateD1Database(db)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
    ]);
    seedSchedules(db);

    const row = readScheduleRow(db, "36T9yF2WQ");
    expect(row).toBeDefined();
    expect(row!.kind).toBe("screen");
    expect(row!.callback).toBe("autonomousMarketScreen");
    expect(row!.operation).toBeNull();
    // Paused, not active: no live alarm exists, and an active row
    // with no alarm can neither fire nor trigger (#7353). The owner
    // resumes it once to re-arm; resume is the one arming template.
    expect(row!.state).toBe("paused");
    expect(row!.alarm_id).toBeNull();
    expect(row!.owner_login).toBeNull();
    expect(row!.paused_at).toBe("2026-12-07T00:00:00.000Z");
    expect(row!.created_at).toBe("2026-12-07T00:00:00.000Z");
    expect(row!.updated_at).toBe("2026-12-07T00:00:00.000Z");

    const definition = restoredDefinition(row!);
    expect(definition.type).toBe("cron");
    expect(definition.callback).toBe("autonomousMarketScreen");
    expect(definition.cron).toBe("30 14 * * 1-5");
    expect(definition.cron).toBe(EXPECTED_CRON);
    const payload = definition.payload as Record<string, unknown>;
    expect(payload.universe).toBe("NASDAQ100");
    expect(payload.maxItems).toBe(100);
    expect(payload.brokerId).toBe("alpaca");
    expect(payload.dataProviderId).toBe("alpaca");
    expect(payload.mode).toBe("paper");
    expect(payload.environment).toBe("paper");
    expect(payload.scheduleKind).toBe("recurring");
    expect(payload.trigger).toBe("scheduled");

    const provenance = JSON.parse(row!.provenance_json!) as Record<string, unknown>;
    expect(provenance.origin).toBe("system");
    expect(provenance.createdBy).toBe("system");
    expect(provenance.reason).toBe("restore-7353");
  });

  it("the restored row is visible through the D1 schedule adapter (the panel's read path)", async () => {
    const mock = new MockD1Database({ empty: true });
    const db = createD1UnifiedScheduleDb(mock as never);
    expect(await migrateD1Database(db as unknown as MigrationDb)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
    ]);
    seedSchedules({
      sqlite: (mock as never as { sqlite: TestMigrationDb["sqlite"] }).sqlite,
    } as TestMigrationDb);
    const adapter = new D1UnifiedScheduleAdapter(db);
    const record = await adapter.get("36T9yF2WQ");
    expect(record).toBeDefined();
    expect(record!.kind).toBe("screen");
    expect(record!.callback).toBe("autonomousMarketScreen");
    expect(record!.state).toBe("paused");
    expect((await adapter.list()).some((r) => r.id === "36T9yF2WQ")).toBe(true);
  });

  it("idempotent: a second migration run applies nothing and the row is unchanged", async () => {
    const db = new TestMigrationDb();
    expect(await migrateD1Database(db)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
    ]);
    seedSchedules(db);
    const before = readScheduleRow(db, "36T9yF2WQ");
    expect(await migrateD1Database(db)).toEqual([]);
    const after = readScheduleRow(db, "36T9yF2WQ");
    expect(after).toEqual(before);
  });

  it("pre-cutover production shape: 0001 recorded applied (seeds skipped) — 0002 still restores the row", async () => {
    const db = new TestMigrationDb();
    // Production as the predeploy sees it: schema from 0000, the
    // legacy _migrations marker at v115, and the Drizzle tags for
    // 0000/0001 already recorded — so 0001's seeds never run here.
    for (const stmt of splitSqlBreakpoints(INITIAL_SCHEMA_SQL)) {
      db.sqlite.exec(stmt);
    }
    db.sqlite.exec(
      "CREATE TABLE IF NOT EXISTS _migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at_ms INTEGER NOT NULL);",
    );
    db.sqlite.exec("INSERT INTO _migrations VALUES (115, '0115_mas_reports', 1);");
    db.sqlite.exec(
      "CREATE TABLE IF NOT EXISTS __drizzle_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, hash TEXT NOT NULL, created_at NUMERIC);",
    );
    db.sqlite.exec(
      "INSERT INTO __drizzle_migrations (hash, created_at) VALUES ('0000_initial_schema', 1), ('0001_seeds', 1);",
    );

    // #7320 S2 adds migration 0003 (tick history) after the restore,
    // #7146 (one fix) adds migration 0004 (spine parents) after that,
    // #7481 adds migration 0005 (loop settings) after that,
    // #6117 adds migration 0006 (atomic keys) after that,
    // #7146 (seed fix) adds migration 0007 (job-definition seeds)
    // after that, and #7402 S3 adds migration 0008 (profile broker)
    // after that, so the pre-cutover run applies [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24];
    // the row itself still comes from 0002 alone. Issue #7424 — version 11 (0010 watchdog markers) is recorded too. #6118 S4 — version 12 (0011 join tables) is recorded too. #7558 — version 13 (0012 catalog kind equity) is recorded too.
    expect(await migrateD1Database(db)).toEqual([
      3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
    ]);
    seedSchedules(db);
    const row = readScheduleRow(db, "36T9yF2WQ");
    expect(row).toBeDefined();
    expect(row!.state).toBe("paused");
    expect(row!.callback).toBe("autonomousMarketScreen");
  });

  it("0001_seeds cannot delete it: running 0001 over an existing 36T9yF2WQ row leaves it untouched", async () => {
    const db = new TestMigrationDb();
    for (const stmt of splitSqlBreakpoints(INITIAL_SCHEMA_SQL)) {
      db.sqlite.exec(stmt);
    }
    // The DO-era row as it stood: active, armed, with its original
    // definition. 0001's statements are id-scoped to the two
    // index-refresh ids and must not touch this id. (The fixture
    // login is arbitrary — the pin is that 0001 leaves the whole row
    // alone, whatever it carries.)
    const originalDefinition = JSON.stringify({
      type: "cron",
      callback: "autonomousMarketScreen",
      payload: { universe: "NASDAQ100", maxItems: 100 },
      cron: "30 14 * * 1-5",
    });
    db.sqlite.exec(
      `INSERT INTO unified_schedules (id, kind, state, callback, operation, definition_json, owner_login, provenance_json, alarm_id, paused_at, created_at, updated_at) VALUES ('36T9yF2WQ', 'screen', 'active', 'autonomousMarketScreen', NULL, '${originalDefinition.replace(/'/g, "''")}', 'fixture-owner', NULL, '36T9yF2WQ', NULL, '2026-11-20T00:00:00.000Z', '2026-11-22T00:00:00.000Z')`,
    );
    for (const stmt of splitSqlBreakpoints(SEEDS_SQL)) {
      db.sqlite.exec(stmt);
    }
    const row = readScheduleRow(db, "36T9yF2WQ");
    expect(row).toBeDefined();
    expect(row!.state).toBe("active");
    expect(row!.definition_json).toBe(originalDefinition);
    expect(row!.owner_login).toBe("fixture-owner");
    expect(row!.alarm_id).toBe("36T9yF2WQ");
    expect(row!.created_at).toBe("2026-11-20T00:00:00.000Z");
    expect(row!.updated_at).toBe("2026-11-22T00:00:00.000Z");
  });
});
