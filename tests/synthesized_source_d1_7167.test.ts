// @vitest-environment node
/**
 * Issue #7167 (#6935 S6 pre-work, D7 source home) — the D1 home for
 * synthesized records as SOURCE.
 *
 * Pinned contracts:
 *  - Migration 0107 owns the agent_synthesized_source DDL; the
 *    Drizzle schema maps it (columns agree, pinned both ways).
 *  - The sync mirrors the caller's full current record set for the
 *    tenant: upserts every row, deletes rows no longer present, so
 *    the D1 home is the KV array's exact mirror.
 *  - record_json is the lossless record: parse it back and it
 *    deep-equals the record that was synced.
 *  - Tenancy is enforced at the repository boundary: no unscoped
 *    read exists; cross-tenant lists return nothing.
 *  - A sync failure never fails the save: unbound AGENT_DB is a
 *    silent no-op (null adapter, skipped result), never a throw.
 *  - No backfill: the table starts empty; only rows written from
 *    now on exist.
 */
import { describe, it, expect } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { DatabaseSync } from "node:sqlite";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import {
  createD1SynthesizedSourceDb,
  D1SynthesizedSourceAdapter,
  ensureSynthesizedSourceSchema,
} from "../src/data/d1SynthesizedSourceAdapter";
import {
  createSynthesizedSourceAdapter,
  sourceRowFromRecord,
  syncSynthesizedSource,
} from "../src/data/createSynthesizedSourcePorts";
import { agentSynthesizedSource } from "../src/data/drizzleSchema";
import { externalTableSql } from "../src/data/externalDdl";
import { applyMigrations } from "../src/data/migrationRunner.deprecated";
import { d1MigrationSql } from "../src/data/schemaComponent/d1Catalogue.deprecated";
import type { SynthesizedSchedule } from "../src/agentic/jobSynthesis";

/** Minimal D1Database stand-in over node:sqlite (test-only, same as slice 0). */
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

async function makeSourceStore(): Promise<D1SynthesizedSourceAdapter> {
  const mock = new MockD1Database();
  const db = createD1SynthesizedSourceDb(mock as any);
  await ensureSynthesizedSourceSchema(db);
  return new D1SynthesizedSourceAdapter(db);
}

function record(
  overrides: Partial<SynthesizedSchedule> & { id: string },
): SynthesizedSchedule {
  return {
    goal: "test goal",
    kind: "one-shot",
    steps: [
      {
        id: "step-1",
        capabilityId: "feed-dataprovider",
        stage: "feed" as never,
        args: {},
        dependsOn: [],
      },
    ],
    cron: null,
    budgetCents: 0,
    budgetCapCents: null,
    deliveryChannels: ["slack"],
    reusesStoredReport: false,
    status: "pending",
    createdAt: new Date(1000).toISOString(),
    approvedAt: null,
    firedAt: null,
    ...overrides,
  };
}

describe("synthesized-records source home (#7167)", () => {
  it("migration 0107 creates the table and both indexes", async () => {
    const mock = new MockD1Database(true);
    const db = createD1SynthesizedSourceDb(mock as any);
    const applied = await applyMigrations(db as any);
    expect(applied).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] /* #7385 migration 0011 */);
    const tables = mock.sqlite
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='agent_synthesized_source'",
      )
      .all();
    expect(tables).toHaveLength(1);
    const indexes = mock.sqlite
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='agent_synthesized_source'",
      )
      .all()
      .map((row: any) => row.name);
    expect(indexes).toContain(
      "agent_synthesized_source_tenant_id_idx",
    );
    expect(indexes).toContain(
      "agent_synthesized_source_tenant_status_idx",
    );
    expect(d1MigrationSql(1)).toContain(
      "agent_synthesized_source",
    );
  });

  it("the Drizzle schema maps migration 0107's DDL column for column", () => {
    // Same shape as the slice-1 DDL↔Drizzle agreement pin.
    const rawColumns = getTableConfig(agentSynthesizedSource as any)
      .columns as any;
    const schemaColumns = Array.isArray(rawColumns)
      ? rawColumns.map((c: any) => c.name as string)
      : Object.keys(rawColumns).map((s) =>
          s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`),
        );
    const ddl = externalTableSql("agent_synthesized_source");
    const ddlColumns = [...ddl.matchAll(/^\s*`([a-z0-9_]+)`\s/gm)].map((m) => m[1]);
    expect(ddlColumns.sort()).toEqual(schemaColumns.sort());
    expect(d1MigrationSql(1)).toContain(
      "agent_synthesized_source",
    );
  });

  it("sync mirrors the full record set: upsert, update, prune", async () => {
    const store = await makeSourceStore();
    const first = record({ id: "rec-1", kind: "recurring", cron: "0 0 * * *" });
    const second = record({ id: "rec-2", status: "approved" });
    await store.syncRecords(
      "primary",
      [first, second].map((r) =>
        sourceRowFromRecord(r, {
          tenantId: "primary",
          workspaceId: "primary",
          nowMs: 2000,
        }),
      ),
    );
    let rows = await store.listSource("primary");
    expect(rows).toHaveLength(2);
    const back = rows.find((row) => row.id === "rec-1")!;
    expect(JSON.parse(back.recordJson)).toEqual(first);
    expect(back.kind).toBe("recurring");
    expect(back.cron).toBe("0 0 * * *");
    expect(back.provenanceWriter).toBe("scheduled-agent:saveSynthesized");
    expect(back.provenanceSourceDo).toBe("ScheduledAgent");

    // Approve rec-1, drop rec-2, add rec-3: the mirror follows exactly.
    const firstApproved = { ...first, status: "approved" as const };
    const third = record({ id: "rec-3" });
    await store.syncRecords(
      "primary",
      [firstApproved, third].map((r) =>
        sourceRowFromRecord(r, {
          tenantId: "primary",
          workspaceId: "primary",
          nowMs: 3000,
        }),
      ),
    );
    rows = await store.listSource("primary");
    expect(rows.map((row) => row.id).sort()).toEqual(["rec-1", "rec-3"]);
    expect(
      rows.find((row) => row.id === "rec-1")!.status,
    ).toBe("approved");
  });

  it("an empty sync prunes every row for the tenant", async () => {
    const store = await makeSourceStore();
    await store.syncRecords(
      "primary",
      [record({ id: "rec-1" })].map((r) =>
        sourceRowFromRecord(r, {
          tenantId: "primary",
          workspaceId: "primary",
          nowMs: 2000,
        }),
      ),
    );
    expect(await store.listSource("primary")).toHaveLength(1);
    await store.syncRecords("primary", []);
    expect(await store.listSource("primary")).toHaveLength(0);
  });

  it("cross-tenant lists return nothing", async () => {
    const store = await makeSourceStore();
    await store.syncRecords(
      "primary",
      [record({ id: "rec-1" })].map((r) =>
        sourceRowFromRecord(r, {
          tenantId: "primary",
          workspaceId: "primary",
          nowMs: 2000,
        }),
      ),
    );
    expect(await store.listSource("other-tenant")).toHaveLength(0);
  });

  it("unbound AGENT_DB is a silent no-op, never a throw", async () => {
    expect(createSynthesizedSourceAdapter({})).toBeNull();
    const result = await syncSynthesizedSource(
      {},
      {
        tenantId: "primary",
        workspaceId: "primary",
        records: [record({ id: "rec-1" })],
        nowMs: 2000,
      },
    );
    expect(result).toEqual({ synced: false, skipped: true });
  });

  it("the table starts empty: no backfill of DO KV history", async () => {
    const store = await makeSourceStore();
    expect(await store.listSource("primary")).toHaveLength(0);
  });
});
