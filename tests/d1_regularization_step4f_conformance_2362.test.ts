/**
 * Issue #2362 (#1976 step 4f) — CONFORMANCE for the D1
 * regularization slice:
 *
 *  - migration 0022 is registered exactly once and every
 *    registry version is unique;
 *  - the Drizzle mappings and the 0022 DDL agree on columns
 *    for all five regularized tables (the step-0/3a idiom);
 *  - the SHAPE produced by migration 0022 is identical to
 *    the shape the legacy self-create produced (PRAGMA +
 *    stored-DDL comparison), and the two creation orders
 *    compose idempotently (self-create then migrate, and
 *    migrate then ensure) — the issue's named drift risk,
 *    measured rather than assumed;
 *  - the QuoteSourcePort and ResourceRollupStorePort
 *    contracts hold over BOTH adapters (D1 over real SQLite,
 *    and in-memory), the family conformance idiom;
 *  - the family's census surface, measured with the global
 *    pin's own patterns: the five legacy modules hold zero
 *    counted sites, and the statements live in the layer at
 *    exact counts.
 */
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { DRIZZLE_MIGRATIONS } from "../src/data/migrationRunner";
import { externalTableIndexStatements, externalTableSql } from "../src/data/externalDdl";
import {
  quoteSourceSetting,
  resourceAlertState,
  resourceComparisonReports,
  resourceDailyRollups,
  resourceSqlOps,
} from "../src/data/drizzleSchema";
import { createD1QuoteSourceDb, D1QuoteSourceAdapter } from "../src/data/d1QuoteSourceAdapter";
import { InMemoryQuoteSourceAdapter } from "../src/data/inMemoryQuoteSourceAdapter";
import type { QuoteSourcePort } from "../src/data/quoteSourcePorts";
import { D1ResourceRollupStore } from "../src/data/d1ResourceRollupAdapter";
import { InMemoryResourceRollupStore } from "../src/data/inMemoryResourceRollupAdapter";
import type { ResourceRollupStorePort } from "../src/data/resourceRollupPorts";
import { createD1ResourceDb, D1ResourceUsageAdapter } from "../src/data/d1ResourceUsageAdapter";
import { ensureMasRetentionIndexes } from "../src/data/masRetentionIndexSchema";
import { ensureFrameworkQueueIndexes   } from "@supra/que/data/core/frameworkQueueIndexSchema";
import type { SqlStorage } from "../src/orm";

/** Real-SQLite-backed D1 shim (same shape as characterization). */
class SqliteD1 {
  constructor(private readonly db: DatabaseSync) {}

  prepare(sql: string) {
    const stmt = this.db.prepare(sql);
    return {
      bind: (...args: unknown[]) => ({
        first: async () => (stmt.get(...(args as never[])) ?? null) as unknown,
        run: async () => {
          stmt.run(...(args as never[]));
          return {};
        },
        all: async () => ({ results: stmt.all(...(args as never[])) }),
        // drizzle-orm 0.45.4's select-with-fields path reads
        // array-mode rows via .raw(); without it every catalogued
        // select fails with ".raw is not a function".
        raw: async () =>
          stmt
            .all(...(args as never[]))
            .map((row) => Object.values(row as Record<string, unknown>)),
      }),
      run: async () => {
        stmt.run();
        return {};
      },
    };
  }
}

function makeSql(db: DatabaseSync): SqlStorage {
  return {
    exec: (query: string, ...args: unknown[]) => {
      const stmt = db.prepare(query);
      if (/^\s*(SELECT|EXPLAIN|PRAGMA|WITH)\b/i.test(query)) {
        return stmt.all(...(args as never[])) as unknown[];
      }
      stmt.run(...(args as never[]));
      return [];
    },
  };
}

const TABLES = [
  "quote_source_setting",
  "resource_sql_ops",
  "resource_daily_rollups",
  "resource_alert_state",
  "resource_comparison_reports",
] as const;

function shapeOf(raw: DatabaseSync, table: string): unknown {
  const cols = raw.prepare(`PRAGMA table_info(${table})`).all();
  const stored = raw
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(table) as { sql: string } | undefined;
  return {
    cols,
    sql: (stored?.sql ?? "")
      .replace(/IF NOT EXISTS\s+/i, "")
      .replace(/\s+/g, " ")
      .trim(),
  };
}

/** Verify externalized pre-deploy DDL matches runtime no-op ensure (#7331). */
async function ensureNoopAfterPredeploy(raw: DatabaseSync): Promise<void> {
  const db = new SqliteD1(raw);
  await new D1QuoteSourceAdapter(createD1QuoteSourceDb(db as never)).ensureSchema();
  const usage = new D1ResourceUsageAdapter(createD1ResourceDb(db as never));
  await usage.record({ ns: "n", op: "get", rowsRead: 0, rowsWritten: 0, timestampMs: 1 });
  await new D1ResourceRollupStore(createD1ResourceDb(db as never)).ensureSchema();
}

const REGULARIZATION_DDL = TABLES.flatMap((t) => [
  externalTableSql(t),
  ...externalTableIndexStatements(t),
]).join("\n");

describe("migration 0022 registration", () => {
  it("externalizes all five regularized tables under DRIZZLE_MIGRATIONS (#7279)", () => {
    expect(DRIZZLE_MIGRATIONS.map((m) => m.version)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
    ]);
    for (const table of TABLES) {
      expect(externalTableSql(table)).toContain(table);
    }
  });
});

describe("externalized DDL and the Drizzle schema agree on columns", () => {
  const cases: Array<[string, unknown]> = [
    ["quote_source_setting", quoteSourceSetting],
    ["resource_sql_ops", resourceSqlOps],
    ["resource_daily_rollups", resourceDailyRollups],
    ["resource_alert_state", resourceAlertState],
    ["resource_comparison_reports", resourceComparisonReports],
  ];
  for (const [table, schema] of cases) {
    it(table, () => {
      const rawColumns = getTableConfig(schema as never).columns as unknown;
      const schemaColumns = Array.isArray(rawColumns)
        ? rawColumns.map((c: { name: string }) => c.name)
        : Object.keys(rawColumns as Record<string, unknown>).map((s) =>
            s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`),
          );
      const db = new DatabaseSync(":memory:");
      db.exec(externalTableSql(table));
      const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
      db.close();
      expect(rows.map((r) => r.name).sort()).toEqual(schemaColumns.sort());
    });
  }
});

describe("pre-deploy externalized DDL is idempotent and adapters perform zero runtime DDL (#7331)", () => {
  it("all five tables: identical PRAGMA shape after pre-deploy DDL and runtime ensures are no-ops", async () => {
    const migrated = new DatabaseSync(":memory:");
    migrated.exec(REGULARIZATION_DDL);
    const before = TABLES.map((t) => shapeOf(migrated, t));
    migrated.exec(REGULARIZATION_DDL); // re-apply is a no-op
    expect(TABLES.map((t) => shapeOf(migrated, t))).toEqual(before);

    // Calling runtime adapter ensure methods after pre-deploy DDL executes no conflicting DDL.
    await ensureNoopAfterPredeploy(migrated);
    for (let i = 0; i < TABLES.length; i++) {
      expect(shapeOf(migrated, TABLES[i]), TABLES[i]).toEqual(before[i]);
    }

    // Calling runtime ensures on an empty DB leaves tables uncreated (no runtime D1 DDL).
    const unmigrated = new DatabaseSync(":memory:");
    await new D1QuoteSourceAdapter(
      createD1QuoteSourceDb(new SqliteD1(unmigrated) as never),
    ).ensureSchema();
    await new D1ResourceRollupStore(
      createD1ResourceDb(new SqliteD1(unmigrated) as never),
    ).ensureSchema();
    for (const table of TABLES) {
      expect(shapeOf(unmigrated, table)).toEqual({ cols: [], sql: "" });
    }
  });
});

describe("QuoteSourcePort contract (both adapters)", () => {
  const makers: Array<[string, () => Promise<QuoteSourcePort>]> = [
    [
      "D1",
      async () => {
        const raw = new DatabaseSync(":memory:");
        raw.exec(REGULARIZATION_DDL);
        return new D1QuoteSourceAdapter(createD1QuoteSourceDb(new SqliteD1(raw) as never));
      },
    ],
    ["in-memory", async () => new InMemoryQuoteSourceAdapter()],
  ];
  for (const [name, make] of makers) {
    describe(name, () => {
      it("fails open to auto before any write; set/get round-trips; set normalizes", async () => {
        const port = await make();
        await port.ensureSchema();
        await port.ensureSchema(); // idempotent
        expect(await port.get()).toBe("auto");
        expect(await port.set("yahoo")).toBe("yahoo");
        expect(await port.get()).toBe("yahoo");
        expect(await port.set("alpaca")).toBe("alpaca");
        expect(await port.get()).toBe("alpaca");
        expect(await port.set("bogus" as never)).toBe("auto");
        expect(await port.get()).toBe("auto");
      });
    });
  }

  it("D1 adapter: get over a broken store still fails open; set propagates the failure", async () => {
    const broken = {
      prepare() {
        throw new Error("d1 unavailable");
      },
    };
    const port = new D1QuoteSourceAdapter(createD1QuoteSourceDb(broken as never));
    expect(await port.get()).toBe("auto");
    await expect(port.set("yahoo")).rejects.toThrow();
  });
});

describe("ResourceRollupStorePort contract (both adapters)", () => {
  const makers: Array<[string, () => Promise<ResourceRollupStorePort>]> = [
    [
      "D1",
      async () => {
        const raw = new DatabaseSync(":memory:");
        raw.exec(REGULARIZATION_DDL);
        return new D1ResourceRollupStore(createD1ResourceDb(new SqliteD1(raw) as never));
      },
    ],
    ["in-memory", async () => new InMemoryResourceRollupStore()],
  ];
  const row = {
    day: "2026-10-26",
    ns: "sessions",
    op: "get",
    caller: "requireAuth",
    trigger: "user",
    ops: 5,
    rowsRead: 5,
    rowsWritten: 0,
  };
  for (const [name, make] of makers) {
    describe(name, () => {
      it("round-trips rollups, alert state, and comparison reports", async () => {
        const store = await make();
        await store.ensureSchema();
        await store.ensureSchema(); // idempotent
        expect(await store.latestCompletedRollupDay()).toBeNull();
        expect(await store.readComparisonReport("2026-10-26")).toBeNull();
        expect(await store.getAlertState("rowsRead", "2026-10-26")).toBeNull();

        await store.writeDailyRollup("2026-10-26", [row]);
        await store.writeDailyRollup("2026-10-26", [{ ...row, ops: 7, rowsRead: 7 }]);
        const rows = await store.readDailyRollup("2026-10-26");
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ ops: 7, rowsRead: 7 });
        expect(await store.latestCompletedRollupDay()).toBe("2026-10-26");

        await store.markAlerted("rowsRead", "2026-10-26", true, "delivered via webhook");
        expect(await store.getAlertState("rowsRead", "2026-10-26")).toMatchObject({
          delivered: 1,
          note: "delivered via webhook",
        });
        await store.markAlerted("rowsWritten", "2026-10-26", false, null);
        expect(await store.getAlertState("rowsWritten", "2026-10-26")).toMatchObject({
          delivered: 0,
          note: null,
        });

        await store.writeComparisonReport("2026-10-26", { day: "2026-10-26", ok: true });
        expect(await store.readComparisonReport("2026-10-26")).toEqual({
          day: "2026-10-26",
          ok: true,
        });
      });
    });
  }

  it("D1 adapter: ops before ensure throw (the declared goal-path direction)", async () => {
    const store = new D1ResourceRollupStore(
      createD1ResourceDb(new SqliteD1(new DatabaseSync(":memory:")) as never),
    );
    await expect(store.readDailyRollup("2026-10-26")).rejects.toThrow();
    await expect(store.latestCompletedRollupDay()).rejects.toThrow();
  });
});

describe("family census surface (the global pin's own patterns)", () => {
  const PREPARE_PATTERN = /\.prepare\s*\(/g;
  const STORAGE_EXEC_PATTERN =
    /(?:\bsql|\bstorage|this\.sql|ctx\.storage(?:\.sql)?|\.sql)\s*\.\s*exec\s*\(/g;
  const count = (pattern: RegExp, file: string) =>
    (readFileSync(file, "utf8").match(pattern) ?? []).length;

  it("the five legacy modules hold zero counted sites", () => {
    for (const file of [
      "src/services/quoteSourceSetting.ts",
      "src/telemetry/d1ResourceUsageAdapter.ts",
      "src/telemetry/resourceRollupStore.ts",
    ]) {
      expect(count(PREPARE_PATTERN, file), file).toBe(0);
    }
    for (const file of [
      "src/services/masRetentionIndexes.ts",
      "src/services/frameworkQueueIndexes.ts",
    ]) {
      expect(count(STORAGE_EXEC_PATTERN, file), file).toBe(0);
    }
  });

  it("the statements live in the layer at exact counts", () => {
    // #4282 P6a (#4384): the three adapters' raw .prepare( calls
    // moved into the DML catalogue by design — zero remain in
    // the adapters. The catalogue's own census (entries per
    // table) is pinned by tests/dml_d1_catalogue_4384.test.ts.
    expect(count(PREPARE_PATTERN, "src/data/d1QuoteSourceAdapter.ts")).toBe(0);
    expect(count(PREPARE_PATTERN, "src/data/d1ResourceUsageAdapter.ts")).toBe(0);
    expect(count(PREPARE_PATTERN, "src/data/d1ResourceRollupAdapter.ts")).toBe(0);
    expect(count(STORAGE_EXEC_PATTERN, "src/data/masRetentionIndexSchema.ts")).toBe(3);
    // #7827 cluster A: framework queue indexes execute through
    // execEnsureBestEffort (async-rejection swallow for D1-shaped
    // handles) — zero direct sql.exec sites, one helper call site.
    expect(count(STORAGE_EXEC_PATTERN, "src/supra/supraque/core/frameworkQueueIndexSchema.ts")).toBe(0);
    expect(count(/execEnsureBestEffort\(sql,/g, "src/supra/supraque/core/frameworkQueueIndexSchema.ts")).toBe(1);
    for (const file of [
      "src/data/quoteSourcePorts.ts",
      "src/data/resourceRollupPorts.ts",
      "src/data/createQuoteSourcePorts.ts",
      "src/data/createResourceRollupPorts.ts",
      "src/data/inMemoryQuoteSourceAdapter.ts",
      "src/data/inMemoryResourceRollupAdapter.ts",
    ]) {
      expect(count(PREPARE_PATTERN, file), file).toBe(0);
    }
  });

  it("the layer schema modules produce the pinned indexes (module-level smoke)", () => {
    const raw = new DatabaseSync(":memory:");
    raw.exec(`CREATE TABLE mas_messages (id TEXT PRIMARY KEY, created_at TEXT NOT NULL)`);
    raw.exec(
      `CREATE TABLE mas_events (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, type TEXT NOT NULL, created_at TEXT NOT NULL)`,
    );
    raw.exec(`CREATE TABLE cf_agents_jobs (id TEXT PRIMARY KEY NOT NULL, time INTEGER NOT NULL,
      singleflight INTEGER NOT NULL DEFAULT 0, exclusive INTEGER NOT NULL DEFAULT 0,
      running INTEGER NOT NULL DEFAULT 0, execution_started_at INTEGER,
      hung_timeout_seconds INTEGER) WITHOUT ROWID`);
    const sql = makeSql(raw);
    ensureMasRetentionIndexes(sql);
    ensureFrameworkQueueIndexes(sql);
    const names = (
      raw
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index' ORDER BY name")
        .all() as Array<{
        name: string;
      }>
    )
      .map((r) => r.name)
      // Only the modules' own indexes: the minimal test DDL's
      // PRIMARY KEYs also mint sqlite_autoindex_* entries,
      // which are SQLite's, not the modules'.
      .filter((n) => n.startsWith("idx_"));
    expect(names).toEqual([
      "idx_cf_agents_jobs_exclusive_time",
      "idx_cf_agents_jobs_singleflight_running",
      "idx_cf_agents_jobs_time",
      "idx_mas_events_created",
      "idx_mas_events_session_type",
      "idx_mas_messages_created",
    ]);
  });
});
