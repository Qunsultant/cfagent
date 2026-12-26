/**
 * Issue #6926 — migration 0099 (the options-discovery scan runs
 * on D1) + the D1 scan-run adapter's methods the conformance
 * suite does not cover (updateXlsxKey / updateCsvKey /
 * updateLedgerLinkage / prune cap + count).
 *
 * The table starts EMPTY: no backfill, no copy of the DO rows.
 * New runs write here natively; old DO rows stay where they
 * are, unread by the run ledger.
 */
import { DatabaseSync } from "node:sqlite";
import { initTestD1Sqlite } from "./mock-d1";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";

import { DRIZZLE_MIGRATIONS, applyMigrations, type MigrationDb } from "../src/data/migrationRunner";
import { externalTableSql, externalIndexSql } from "../src/data/externalDdl";
import { opportunityScans } from "../src/data/drizzleSchema";
import {
  createD1ScanRunDb,
  D1ScanRunStore,
  ensureScanRunSchema,
} from "../src/data/d1ScanRunAdapter";

/** Minimal D1Database stand-in over node:sqlite (the foundation tests' double). */
class MockD1Database {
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

function scanResult(generatedAt: string): never {
  return {
    generatedAt,
    mode: "live",
    modelVersion: "opp-v1",
    gate: { passed: true },
    coverage: { requested: 1, scanned: 1, withQuotes: 1, symbols: ["AAPL"] },
    opportunities: [],
    abstentions: [],
  } as never;
}

function makeStore() {
  const mock = new MockD1Database();
  return new D1ScanRunStore(createD1ScanRunDb(mock as never));
}

describe("externalized opportunity scans schema on D1 (#6926)", () => {
  it("carries mas_opportunity_scans table + index", () => {
    expect(DRIZZLE_MIGRATIONS.map((m) => m.version)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
    ]);
    const ddl = externalTableSql("mas_opportunity_scans");
    expect(ddl).toContain("mas_opportunity_scans");
    expect(ddl).toContain("summary_json");
    expect(ddl).toContain("result_json");
    expect(externalIndexSql("idx_mas_opportunity_scans_generated_at")).toContain(
      "idx_mas_opportunity_scans_generated_at",
    );
  });

  it("applies cleanly on an empty D1 database and the table exists", async () => {
    const mock = new MockD1Database(true);
    const db = createD1ScanRunDb(mock as never);
    const applied = await applyMigrations(db as unknown as MigrationDb);
    expect(applied).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
    ]);
    const rows = mock.sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='mas_opportunity_scans'")
      .all() as Array<{ name: string }>;
    expect(rows.map((r) => r.name)).toEqual(["mas_opportunity_scans"]);
    expect(await applyMigrations(db as unknown as MigrationDb)).toEqual([]);
  });

  it("DDL ↔ Drizzle parity: externalized SQL and the Drizzle table agree on columns", () => {
    const rawColumns = getTableConfig(opportunityScans).columns as any;
    const schemaColumns = Array.isArray(rawColumns)
      ? rawColumns.map((c: any) => c.name as string)
      : Object.keys(rawColumns).map((s) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`));
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = OFF;");
    db.exec(externalTableSql("mas_opportunity_scans"));
    const rows = db.prepare("PRAGMA table_info(mas_opportunity_scans)").all() as Array<{
      name: string;
    }>;
    db.close();
    expect(rows.map((r) => r.name).sort()).toEqual(schemaColumns.sort());
  });

  it("runtime schema-ensure is a no-op on pre-deployed D1 (#7331)", async () => {
    const store = makeStore();
    expect(await store.list({})).toEqual([]);
    expect(await ensureScanRunSchema(createD1ScanRunDb(new MockD1Database() as never))).toEqual([]);
  });
});

describe("D1 scan-run store — the methods the conformance suite does not cover (#6926)", () => {
  it("updateXlsxKey / updateCsvKey stamp both copies and respect visibility", async () => {
    const store = makeStore();
    await store.save(scanResult("2026-10-22T14:00:00.000Z"), { id: "r1", userLogin: "alice" });
    expect(await store.updateXlsxKey("r1", "reports/r1.xlsx", { userLogin: "bob" })).toBe(false);
    expect(await store.updateXlsxKey("r1", "reports/r1.xlsx", { userLogin: "alice" })).toBe(true);
    expect(await store.updateCsvKey("r1", "reports/r1.csv", { userLogin: "alice" })).toBe(true);
    const got = await store.get("r1", { userLogin: "alice" });
    expect(got?.xlsxKey).toBe("reports/r1.xlsx");
    expect((got?.result as { xlsxKey?: string }).xlsxKey).toBe("reports/r1.xlsx");
    expect(got?.csvKey).toBe("reports/r1.csv");
    expect((got?.result as { csvKey?: string }).csvKey).toBe("reports/r1.csv");
    expect(await store.updateXlsxKey("r1", "")).toBe(false);
    expect(await store.updateCsvKey("missing", "reports/x.csv")).toBe(false);
  });

  it("updateLedgerLinkage stamps the columns + summary and respects visibility", async () => {
    const store = makeStore();
    await store.save(scanResult("2026-10-22T14:00:00.000Z"), { id: "r1", userLogin: "alice" });
    expect(
      await store.updateLedgerLinkage(
        "r1",
        { scheduleId: "sch-1", asyncJobId: "job-1", workflowId: "wf-1" },
        { userLogin: "bob" },
      ),
    ).toBe(false);
    expect(
      await store.updateLedgerLinkage(
        "r1",
        { scheduleId: "sch-1", asyncJobId: "job-1", workflowId: "wf-1" },
        { userLogin: "alice" },
      ),
    ).toBe(true);
    const got = await store.get("r1", { userLogin: "alice" });
    expect(got?.scheduleId).toBe("sch-1");
    expect(got?.asyncJobId).toBe("job-1");
    expect(got?.workflowId).toBe("wf-1");
    expect(await store.updateLedgerLinkage("missing", { scheduleId: "sch-1" })).toBe(false);
  });

  it("save stamps the §4 linkage columns on the row", async () => {
    const store = makeStore();
    const saved = await store.save(scanResult("2026-10-22T14:00:00.000Z"), {
      id: "r1",
      userLogin: "alice",
      linkage: { scheduleId: "sch-1", asyncJobId: null, workflowId: null },
    });
    expect(saved.scheduleId).toBe("sch-1");
    expect(saved.asyncJobId).toBeNull();
    const got = await store.get("r1", { userLogin: "alice" });
    expect(got?.scheduleId).toBe("sch-1");
  });

  it("prune enforces the row cap newest-first and reports the deleted count", async () => {
    const store = new D1ScanRunStore(createD1ScanRunDb(new MockD1Database() as never), {
      maxRows: 2,
    });
    await store.save(scanResult("2026-10-22T10:00:00.000Z"), { id: "old" });
    await store.save(scanResult("2026-10-22T11:00:00.000Z"), { id: "mid" });
    await store.save(scanResult("2026-10-22T12:00:00.000Z"), { id: "new" });
    expect((await store.list({ limit: 50 })).map((r) => r.id)).toEqual(["new", "mid"]);
    expect(await store.prune(new Date("2026-10-22T12:00:00.000Z"))).toBe(0);
  });
});
