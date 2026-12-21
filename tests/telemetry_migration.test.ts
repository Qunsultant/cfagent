// @vitest-environment node
/**
 * Issue #1742 ([AGENTIC] RSI telemetry & calibration engine in
 * D1) — TDD red-first.
 *
 * Migration 0006 owns the agent_thesis_realizations and
 * agent_calibration_decisions DDL; the Drizzle schema maps it.
 * Mirrors the #1740 parity test: DDL authority lives in
 * exactly one migration file, and the schema must agree on
 * columns.
 */
import { describe, it, expect } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { DatabaseSync } from "node:sqlite";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import {
  createD1TelemetryDb,
  ensureTelemetrySchema,
} from "../src/telemetry/d1TelemetryAdapter";
import { externalTableSql } from "../src/data/externalDdl";
import { applyMigrations } from "../src/data/migrationRunner.deprecated";
import {
  agentCalibrationDecisions,
  agentThesisRealizations,
} from "../src/data/drizzleSchema";

/** Minimal D1Database stand-in over node:sqlite (test-only, same as slices 0–3/#1740). */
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

describe("migration 0006 (#1742)", () => {
  it("applies once, records __drizzle_migrations, second apply is a no-op", async () => {
    const mock = new MockD1Database(true);
    const db = createD1TelemetryDb(mock as any);
    await applyMigrations(db);
    await applyMigrations(db);
    const rows = mock.sqlite
      .prepare("SELECT id, hash FROM __drizzle_migrations ORDER BY id")
      .all() as any[];
    expect(rows).toHaveLength(16); // Issue #7353 — version 3 (0002 restore) is recorded too. Issue #7320 slice 2 — version 4 (0003 tick history) is recorded too. Issue #7146 — version 5 (0004 spine parents) is recorded too. Issue #7481 — version 6 (0005 loop settings) is recorded too. Issue #6117 — version 7 (0006 atomic keys) is recorded too. Issue #7146 — version 8 (0007 job definition seeds) is recorded too. #7402 S3 — version 9 (0008 async jobs ledger); version 10 (0009 profile broker) is recorded too. Issue #7424 — version 11 (0010 watchdog markers) is recorded too. #6118 S4 — version 12 (0011 join tables) is recorded too. #7558 — version 13 (0012 catalog kind equity) is recorded too. #7385 — version 14 (20261213172223 sessionstore exit) is recorded too. #7894 — version 15 (20261217144600 schedule settings) is recorded too. #7895 — version 16 (20261218001338 research tasks) is recorded too.
    for (const table of ["agent_thesis_realizations", "agent_calibration_decisions"]) {
      const found = mock.sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
        .all(table);
      expect(found).toHaveLength(1);
    }
  });

  it("migration DDL and Drizzle schema agree on columns for both tables", () => {
    const pairs: Array<[string, unknown, string]> = [
      [
        "agent_thesis_realizations",
        agentThesisRealizations,
        externalTableSql("agent_thesis_realizations"),
      ],
      [
        "agent_calibration_decisions",
        agentCalibrationDecisions,
        externalTableSql("agent_calibration_decisions"),
      ],
    ];
    for (const [_table, schema, sqlText] of pairs) {
      const rawColumns = getTableConfig(schema as any).columns as any;
      const schemaColumns = Array.isArray(rawColumns)
        ? rawColumns.map((c: any) => c.name as string)
        : Object.keys(rawColumns).map((s) =>
            s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`),
          );
      const ddlColumns = [...sqlText.matchAll(/^\s*`([a-z0-9_]+)`\s/gm)].map((m) => m[1]);
      expect(ddlColumns.sort()).toEqual(schemaColumns.sort());
    }
  });

  it("ensureTelemetrySchema is a runtime no-op on pre-deployed D1 (#7331)", async () => {
    const mock = new MockD1Database();
    const db = createD1TelemetryDb(mock as any);
    const first = await ensureTelemetrySchema(db);
    const second = await ensureTelemetrySchema(db);
    expect(first).toEqual([]);
    expect(second).toEqual([]);
  });
});
