// @vitest-environment node
/**
 * Issue #6604 (P0, #6593) — the stock strategy catalog in D1.
 *
 * Proof tests for the P0 build, one describe block per plan step.
 * Runs against a local D1 stand-in only (MockD1Database over
 * node:sqlite :memory:, the slice-1/#6503 pattern) — nothing here
 * touches the remote D1. Remote apply waits for Step 5 to pass
 * locally (plan §2).
 *
 * Step 1 — migration 0094 applies once, records _migrations, and a
 * second apply is a no-op; the migration DDL and the Drizzle schema
 * agree on columns for all three tables (the slice-1 pattern).
 * Step 2 — CatalogService port + D1 adapter (contract suite).
 * Step 3 — CatalogService get/list/resolve, unknown id → named error.
 * Step 4 — seed entries through the service (the UX writes through
 * the same service); seed output diffs clean against the code
 * definitions; the 3 dip-rule ids collapse to one entry.
 * Step 5 — exit-criteria checks (plan §4).
 */
import { describe, it, expect } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { DatabaseSync } from "node:sqlite";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { createDrizzleD1Db } from "../src/data/d1QueryLogger";
import { DRIZZLE_MIGRATIONS, applyMigrations, type MigrationDb } from "../src/data/migrationRunner";
import { DRIZZLE_JOURNAL, INITIAL_SCHEMA_SQL } from "../src/data/migrations/index";
import { externalTableSql } from "../src/data/externalDdl";
import { strategies, strategyUsage, strategyVersions } from "../src/data/drizzleSchema";
import { createD1CatalogDb, D1CatalogStore, ensureCatalogSchema } from "@supra/reg";
import { buildCatalogPorts, catalogD1Enabled, createD1CatalogPorts } from "@supra/reg";
import {
  CatalogDuplicateIdError,
  CatalogInvalidDefinitionError,
  CatalogUnknownIdError,
  CatalogUnknownVersionError,
  type CatalogEntryInput,
} from "@supra/reg";
import { CatalogService } from "@supra/reg";

/** Minimal D1Database stand-in over node:sqlite (test-only, same as slice 1). */
export class MockD1Database {
  readonly sqlite = new DatabaseSync(":memory:");
  constructor(empty = false) {
    if (!empty) initTestD1Sqlite(this.sqlite);
  }
  prepare(sql: string) {
    const db = this.sqlite;
    return {
      bind(...params: unknown[]) {
        return {
          async run() {
            const info = db.prepare(sql).run(...(params as any[]));
            return {
              success: true,
              meta: {
                changes: info.changes,
                last_row_id: info.lastInsertRowid,
              },
              results: [],
            };
          },
          async all() {
            return { results: db.prepare(sql).all(...(params as any[])) };
          },
          async first() {
            return db.prepare(sql).get(...(params as any[])) ?? null;
          },
          async raw() {
            return db
              .prepare(sql)
              .all(...(params as any[]))
              .map((row: any) => Object.values(row));
          },
        };
      },
    };
  }
  async batch(statements: any[]) {
    const results: any[] = [];
    this.sqlite.exec("BEGIN");
    try {
      for (const stmt of statements) {
        results.push(await stmt.run());
      }
      this.sqlite.exec("COMMIT");
    } catch (err) {
      this.sqlite.exec("ROLLBACK");
      throw err;
    }
    return results;
  }
}

/** Drizzle column names (snake_case) for a mapped table. */
function drizzleColumns(table: any): string[] {
  const rawColumns = getTableConfig(table).columns as any;
  const names = Array.isArray(rawColumns)
    ? rawColumns.map((c: any) => c.name as string)
    : Object.keys(rawColumns).map((s) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`));
  return [...names].sort();
}

/** DDL column names for one CREATE TABLE block in a migration's sql. */
function ddlColumns(_sql: string, table: string): string[] {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = OFF;");
  db.exec(externalTableSql(table));
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  db.close();
  return rows.map((r) => r.name).sort();
}

describe("externalized stock strategy catalog schema (#6604)", () => {
  it("applies once, records migration tracking, and a second apply is a no-op", async () => {
    const mock = new MockD1Database(true);
    const db = createDrizzleD1Db(mock as unknown as D1Database, {
      schema: { strategies, strategyVersions, strategyUsage },
    }) as unknown as MigrationDb;
    // Derived from the journal, never hand-pinned: #8399 folded the
    // 24 pre-baseline migrations into one baseline, so the runner
    // exposes exactly the journal entries (version = idx + 1).
    expect(DRIZZLE_MIGRATIONS.map((m) => m.version)).toEqual(
      DRIZZLE_JOURNAL.entries.map((e) => e.idx + 1),
    );
    expect(DRIZZLE_MIGRATIONS.map((m) => m.tag)).toEqual(DRIZZLE_JOURNAL.entries.map((e) => e.tag));
    const applied = await applyMigrations(db);
    expect(applied.length).toBeGreaterThan(0);
    const again = await applyMigrations(db);
    expect(again).toEqual([]);
    for (const table of ["strategies", "strategy_versions", "strategy_usage"]) {
      const rows = mock.sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
        .all(table);
      expect(rows).toHaveLength(1);
    }
    const indexes = mock.sqlite
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name IN ('strategies', 'strategy_usage') ORDER BY name",
      )
      .all() as Array<{ name: string }>;
    expect(indexes.map((row) => row.name).filter((n) => !n.startsWith("sqlite_"))).toEqual(
      expect.arrayContaining([
        "strategies_kind_status_idx",
        "strategy_usage_run_ref_idx",
        "strategy_usage_strategy_used_idx",
      ]),
    );
  });

  it("externalized DDL and the Drizzle schema agree on columns", () => {
    const sql = INITIAL_SCHEMA_SQL;
    expect(ddlColumns(sql, "strategies")).toEqual(drizzleColumns(strategies));
    expect(ddlColumns(sql, "strategy_versions")).toEqual(drizzleColumns(strategyVersions));
    expect(ddlColumns(sql, "strategy_usage")).toEqual(drizzleColumns(strategyUsage));
  });
});

/** One test entry (shape only — the full 7-entry seed lands in Step 4). */
function testEntry(overrides: Partial<CatalogEntryInput> = {}): CatalogEntryInput {
  return {
    id: "mean_reversion",
    kind: "equity",
    name: "Mean Reversion (dip)",
    status: "draft",
    definition: {
      parameters: [
        { name: "dipPct", type: "percent", bounds: { min: 0, max: 10 }, default: 1.5, version: 1 },
        { name: "exitPct", type: "percent", bounds: { min: 0, max: 10 }, default: 3, version: 1 },
        { name: "minBar", type: "bars", bounds: { min: 1, max: 200 }, default: 14, version: 1 },
      ],
      dataRequirements: {
        fields: ["close"],
        barsMinimum: 15,
        timeframe: "1D",
        provider: "yahoo",
        freshness: "daily",
        failClosed: true,
      },
      outputContract: {
        thesis: "Buy the dip, exit +3% above entry.",
        outputs: ["enter_long", "exit_long"],
      },
    },
    gates: {},
    owner: "cio",
    createdAt: "2026-11-28T00:00:00.000Z",
    updatedAt: "2026-11-28T00:00:00.000Z",
    ...overrides,
  };
}

async function makeCatalogStore(): Promise<{
  store: D1CatalogStore;
  mock: MockD1Database;
}> {
  const mock = new MockD1Database(true);
  const db = createD1CatalogDb(mock as unknown as D1Database);
  await applyMigrations(db as unknown as MigrationDb);
  return { store: new D1CatalogStore(db), mock };
}

describe("D1CatalogStore (catalog port)", () => {
  it("create → get → list serves the entry from D1, version 1", async () => {
    const { store } = await makeCatalogStore();
    const created = await store.create(testEntry());
    expect(created.version).toBe(1);
    expect(created.definition.parameters).toHaveLength(3);
    expect(await store.get("mean_reversion")).toEqual(created);
    expect(await store.get("no_such_id")).toBeNull();
    const listed = await store.list("equity");
    expect(listed.map((e) => e.id)).toEqual(["mean_reversion"]);
    expect(await store.list("options")).toEqual([]);
  });

  it("create rejects a duplicate id with a named error", async () => {
    const { store } = await makeCatalogStore();
    await store.create(testEntry());
    await expect(store.create(testEntry())).rejects.toThrow(CatalogDuplicateIdError);
    expect(await store.list()).toHaveLength(1);
  });

  it("updateDefinition writes version 2 and keeps version 1 intact", async () => {
    const { store } = await makeCatalogStore();
    await store.create(testEntry());
    const updated = await store.updateDefinition(
      "mean_reversion",
      {
        ...testEntry().definition,
        parameters: [
          { name: "dipPct", type: "percent", bounds: { min: 0, max: 10 }, default: 2, version: 2 },
        ],
      },
      {},
      { changeReason: "widen the dip band", updatedAt: "2026-11-28T01:00:00.000Z" },
    );
    expect(updated.version).toBe(2);
    expect(updated.definition.parameters[0].default).toBe(2);
    const v1 = await store.getVersion("mean_reversion", 1);
    expect(v1?.definition.parameters[0].default).toBe(1.5);
    expect(v1?.changeReason).toBe("initial version");
    expect((await store.listVersions("mean_reversion")).map((v) => v.version)).toEqual([1, 2]);
  });

  it("updateDefinition on an unknown id rejects with a named error", async () => {
    const { store } = await makeCatalogStore();
    await expect(
      store.updateDefinition(
        "no_such_id",
        testEntry().definition,
        {},
        {
          updatedAt: "2026-11-28T01:00:00.000Z",
        },
      ),
    ).rejects.toThrow(CatalogUnknownIdError);
  });

  it("setStatus flips draft → active without writing a new version", async () => {
    const { store } = await makeCatalogStore();
    await store.create(testEntry());
    const activated = await store.setStatus("mean_reversion", "active", "2026-11-28T02:00:00.000Z");
    expect(activated.status).toBe("active");
    expect(activated.version).toBe(1);
    expect((await store.listVersions("mean_reversion")).map((v) => v.version)).toEqual([1]);
    expect((await store.getVersion("mean_reversion", 1))?.status).toBe("active");
  });

  it("setStatus on an unknown id rejects with a named error", async () => {
    const { store } = await makeCatalogStore();
    await expect(
      store.setStatus("no_such_id", "active", "2026-11-28T02:00:00.000Z"),
    ).rejects.toThrow(CatalogUnknownIdError);
  });

  it("recordUsage is first-write-wins and reads back by catalog id", async () => {
    const { store } = await makeCatalogStore();
    await store.create(testEntry());
    expect(
      await store.recordUsage({
        strategyId: "mean_reversion",
        strategyVersion: 1,
        runRef: "screen:2026-11-28:001",
        tenantId: "tenant-a",
      }),
    ).toBe(true);
    expect(
      await store.recordUsage({
        strategyId: "mean_reversion",
        strategyVersion: 1,
        runRef: "screen:2026-11-28:001",
        tenantId: "tenant-a",
      }),
    ).toBe(false);
    const usage = await store.listUsage("mean_reversion");
    expect(usage).toHaveLength(1);
    expect(usage[0].runRef).toBe("screen:2026-11-28:001");
    expect(usage[0].tenantId).toBe("tenant-a");
  });
});

describe("catalog factory + rollback lever", () => {
  it("ensureCatalogSchema is a runtime no-op on pre-deployed D1 (#7331)", async () => {
    const mock = new MockD1Database();
    const db = createD1CatalogDb(mock as unknown as D1Database);
    const applied = await ensureCatalogSchema(db);
    expect(applied).toEqual([]);
    expect(await ensureCatalogSchema(db)).toEqual([]);
  });

  it("the lever is proven by toggling it", () => {
    expect(catalogD1Enabled({})).toBe(true);
    expect(catalogD1Enabled({ CATALOG_D1_ENABLED: "true" })).toBe(true);
    expect(catalogD1Enabled({ CATALOG_D1_ENABLED: "false" })).toBe(false);
  });

  it("buildCatalogPorts returns null when the lever is off", async () => {
    const mock = new MockD1Database();
    await expect(
      buildCatalogPorts({
        AGENT_DB: mock as unknown as D1Database,
        CATALOG_D1_ENABLED: "false",
      }),
    ).resolves.toBeNull();
  });

  it("the factory throws fail-closed when AGENT_DB is unbound", () => {
    expect(() => createD1CatalogPorts({ d1: undefined })).toThrow(/AGENT_DB is not bound/);
    expect(() => createD1CatalogPorts({ d1: null })).toThrow(/AGENT_DB is not bound/);
  });

  it("buildCatalogPorts throws fail-closed when the lever is on and AGENT_DB is unbound", async () => {
    await expect(buildCatalogPorts({})).rejects.toThrow(/AGENT_DB is not bound/);
  });
});

async function makeCatalogService(): Promise<CatalogService> {
  const { store } = await makeCatalogStore();
  return new CatalogService(store);
}

describe("CatalogService (get/list/resolve, versioned)", () => {
  it("get serves one entry from D1; list serves kind=equity", async () => {
    const service = await makeCatalogService();
    await service.createEntry(testEntry());
    await service.createEntry(
      testEntry({
        id: "sma_crossover",
        name: "SMA Crossover",
        definition: {
          ...testEntry().definition,
          parameters: [
            { name: "fast", type: "bars", bounds: { min: 2, max: 50 }, default: 5, version: 1 },
            { name: "slow", type: "bars", bounds: { min: 5, max: 200 }, default: 20, version: 1 },
          ],
        },
      }),
    );
    const entry = await service.get("mean_reversion");
    expect(entry.id).toBe("mean_reversion");
    expect(entry.version).toBe(1);
    expect((await service.list("equity")).map((e) => e.id)).toEqual([
      "mean_reversion",
      "sma_crossover",
    ]);
    expect(await service.list()).toHaveLength(2);
  });

  it("get rejects an unknown id with a named error", async () => {
    const service = await makeCatalogService();
    await expect(service.get("rsi_reversal")).rejects.toThrow(CatalogUnknownIdError);
    await expect(service.get("breakout")).rejects.toThrow(
      /catalog_unknown_id: no catalog entry with id "breakout"/,
    );
  });

  it("resolve returns the set and names EVERY unknown id in one error", async () => {
    const service = await makeCatalogService();
    await service.createEntry(testEntry());
    expect((await service.resolve(["mean_reversion"])).map((e) => e.id)).toEqual([
      "mean_reversion",
    ]);
    await expect(service.resolve(["mean_reversion", "rsi_reversal", "breakout"])).rejects.toThrow(
      /catalog_unknown_id: no catalog entry with id "rsi_reversal, breakout"/,
    );
  });

  it("versioned reads serve the entry as it stood at that version", async () => {
    const service = await makeCatalogService();
    await service.createEntry(testEntry());
    await service.updateDefinition(
      "mean_reversion",
      {
        ...testEntry().definition,
        parameters: [
          { name: "dipPct", type: "percent", bounds: { min: 0, max: 10 }, default: 2, version: 2 },
        ],
      },
      {},
      { changeReason: "widen the dip band", updatedAt: "2026-11-28T01:00:00.000Z" },
    );
    const v1 = await service.getVersion("mean_reversion", 1);
    expect(v1.definition.parameters[0].default).toBe(1.5);
    const v2 = await service.getVersion("mean_reversion", 2);
    expect(v2.definition.parameters[0].default).toBe(2);
    await expect(service.getVersion("mean_reversion", 3)).rejects.toThrow(
      CatalogUnknownVersionError,
    );
    await expect(service.getVersion("no_such_id", 1)).rejects.toThrow(CatalogUnknownIdError);
  });

  it("createEntry rejects a duplicate canonical id with a named error", async () => {
    const service = await makeCatalogService();
    await service.createEntry(testEntry());
    await expect(service.createEntry(testEntry())).rejects.toThrow(CatalogDuplicateIdError);
    expect(await service.list()).toHaveLength(1);
  });

  it("createEntry rejects a malformed definition before anything is written", async () => {
    const service = await makeCatalogService();
    await expect(
      service.createEntry(
        testEntry({
          definition: {
            parameters: [
              {
                name: "dipPct",
                type: "percent",
                bounds: { min: 10, max: 1 },
                default: 1.5,
                version: 1,
              },
            ],
            dataRequirements: testEntry().definition.dataRequirements,
            outputContract: testEntry().definition.outputContract,
          },
        }),
      ),
    ).rejects.toThrow(CatalogInvalidDefinitionError);
    expect(await service.list()).toHaveLength(0);
  });
});
