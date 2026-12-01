/**
 * Issue #6926 — migration 0100 (the options-discovery runs list on
 * D1) + the D1 discovery-run adapter's methods the conformance
 * suite does not cover (prune cap + count).
 *
 * The table starts EMPTY: no backfill, no copy of the DO rows.
 * New runs write here natively; old DO rows stay where they
 * are, unread by the run ledger.
 *
 * The regression test at the bottom is the live defect from
 * 2026-11-30: the Discovery panel's Refresh (GET
 * /api/etrade/options/discovery-runs) threw "Cannot read properties
 * of undefined (reading 'exec')" because the handler built the
 * DO-only SqlDiscoveryRunStore from a possibly-undefined sql
 * handle. With AGENT_DB bound the env-aware build serves the list
 * from D1 with no DO sql dependency at all — the build takes
 * { sql: undefined } and the list still answers.
 */
import { DatabaseSync } from "node:sqlite";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";

import {
  ALL_MIGRATIONS,
  MIGRATION_0100_DISCOVERY_RUNS,
  applyMigrations,
  type MigrationDb,
} from "../src/data/migrationRunner";
import { discoveryRuns } from "../src/data/drizzleSchema";
import {
  createD1DiscoveryRunDb,
  D1DiscoveryRunStore,
  ensureDiscoveryRunSchema,
} from "../src/data/d1DiscoveryRunAdapter";
import { buildOptionsDiscoveryPorts } from "../src/data/createOptionsDiscoveryPorts";

/** Minimal D1Database stand-in over node:sqlite (the foundation tests' double). */
class MockD1Database {
  readonly sqlite = new DatabaseSync(":memory:");
  prepare(sql: string) {
    const db = this.sqlite;
    return {
      bind(...params: unknown[]) {
        return {
          async run() {
            const info = db.prepare(sql).run(...(params as any[]));
            return {
              success: true,
              meta: { changes: info.changes, last_row_id: info.lastInsertRowid },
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
      for (const stmt of statements) results.push(await stmt.run());
      this.sqlite.exec("COMMIT");
    } catch (err) {
      this.sqlite.exec("ROLLBACK");
      throw err;
    }
    return results;
  }
}

function discoveryRunInput(createdAt: string, userLogin?: string): never {
  return {
    createdAt,
    trigger: "scheduled",
    inputModel: "saved-request",
    requests: [{ symbol: "AAA" }],
    outcomes: [
      { symbol: "AAA", status: "completed" },
      { symbol: "BBB", status: "abstained", error: "cannot derive" },
      { symbol: "CCC", status: "failed", error: "chain failed" },
    ],
    status: "completed",
    ...(userLogin !== undefined ? { userLogin } : {}),
  } as never;
}

function makeStore() {
  const mock = new MockD1Database();
  return new D1DiscoveryRunStore(createD1DiscoveryRunDb(mock as never));
}

describe("migration 0100 — discovery runs on D1 (#6926)", () => {
  it("0099 is registered, versioned 99, and carries the table + index", () => {
    expect(ALL_MIGRATIONS).toContain(MIGRATION_0100_DISCOVERY_RUNS);
    expect(MIGRATION_0100_DISCOVERY_RUNS.version).toBe(100);
    expect(MIGRATION_0100_DISCOVERY_RUNS.name).toBe("0100_discovery_runs");
    expect(MIGRATION_0100_DISCOVERY_RUNS.sql).toContain(
      "CREATE TABLE IF NOT EXISTS mas_discovery_runs",
    );
    expect(MIGRATION_0100_DISCOVERY_RUNS.sql).toContain("summary_json TEXT NOT NULL");
    expect(MIGRATION_0100_DISCOVERY_RUNS.sql).toContain("run_json TEXT NOT NULL");
    expect(MIGRATION_0100_DISCOVERY_RUNS.sql).toContain(
      "idx_mas_discovery_runs_created_at",
    );
  });

  it("0100 applies cleanly on an empty D1 database and the table exists", async () => {
    const mock = new MockD1Database();
    const db = createD1DiscoveryRunDb(mock as never);
    const applied = await applyMigrations(db as unknown as MigrationDb, [
      MIGRATION_0100_DISCOVERY_RUNS,
    ]);
    expect(applied).toEqual([100]);
    const rows = mock.sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='mas_discovery_runs'")
      .all() as Array<{ name: string }>;
    expect(rows.map((r) => r.name)).toEqual(["mas_discovery_runs"]);
    // Applying again is a no-op (idempotent): the registry records
    // the version and the second pass applies nothing.
    expect(
      await applyMigrations(db as unknown as MigrationDb, [MIGRATION_0100_DISCOVERY_RUNS]),
    ).toEqual([]);
  });

  it("DDL ↔ Drizzle parity: the migration SQL and the Drizzle table agree on columns", () => {
    const rawColumns = getTableConfig(discoveryRuns).columns as any;
    const schemaColumns = Array.isArray(rawColumns)
      ? rawColumns.map((c: any) => c.name as string)
      : Object.keys(rawColumns).map((s) =>
          s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`),
        );
    const block = MIGRATION_0100_DISCOVERY_RUNS.sql
      .split("CREATE TABLE IF NOT EXISTS mas_discovery_runs (")[1]
      .split(")")[0];
    const ddlColumns = [...block.matchAll(/^\s{2}(\w+) /gm)]
      .map((m) => m[1])
      .filter((name) => name !== "PRIMARY");
    expect(ddlColumns.sort()).toEqual(schemaColumns.sort());
  });

  it("the store ensures its own schema: a fresh store lists empty without a prior ensure call", async () => {
    const store = makeStore();
    expect(await store.list({})).toEqual([]);
    expect(await ensureDiscoveryRunSchema(createD1DiscoveryRunDb(new MockD1Database() as never))).toContain(100);
  });
});

describe("D1 discovery-run store — the methods the conformance suite does not cover (#6926)", () => {
  it("prune enforces the row cap newest-first and reports the deleted count", async () => {
    const store = new D1DiscoveryRunStore(createD1DiscoveryRunDb(new MockD1Database() as never), {
      maxRows: 2,
    });
    await store.save(discoveryRunInput("2026-10-22T10:00:00.000Z"));
    await store.save(discoveryRunInput("2026-10-22T11:00:00.000Z"));
    await store.save(discoveryRunInput("2026-10-22T12:00:00.000Z"));
    expect((await store.list({ limit: 50 })).map((r) => r.createdAt)).toEqual([
      "2026-10-22T12:00:00.000Z",
      "2026-10-22T11:00:00.000Z",
    ]);
    expect(await store.prune(new Date("2026-10-22T12:00:00.000Z"))).toBe(0);
  });
});

describe("discovery-runs list — the live .exec crash is cleared by the D1 move (#6926)", () => {
  it("buildOptionsDiscoveryPorts with AGENT_DB bound and NO sql handle serves the list from D1", async () => {
    // The live crash: the handler built its store from
    // ctx.ensureTables?.() (possibly undefined) and the store's
    // lazy ensure called this.sql.exec(...) on undefined. The D1
    // build takes no sql at all.
    const ports = await buildOptionsDiscoveryPorts(
      { AGENT_DB: new MockD1Database() as never },
      { sql: undefined as never },
    );
    expect(await ports.discoveryRuns.list({})).toEqual([]);
    const saved = await ports.discoveryRuns.save(
      discoveryRunInput("2026-11-30T12:00:00.000Z", "alice"),
    );
    expect((await ports.discoveryRuns.list({ userLogin: "alice" })).map((r) => r.id)).toEqual([
      saved.id,
    ]);
  });
});
