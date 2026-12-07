/**
 * Issue #6604 (P0, #6593) — Step 5 verification: the §4 exit
 * criteria, each verified as stated. Runs against the service over
 * MockD1 (the local-D1 loop) and, for the read-back, through the
 * catalog route handler.
 *
 * Criterion 1 is verified in COLLAPSED form (see the
 * reconciliation record): 7 named code ids → 5 catalog entries;
 * the 2 retired ids are not entries. Criterion 6 (ADR 0040
 * Accepted / ADR 0022 superseded) is verified in Step 6, not here.
 * Criteria 2 and 7 concern rule EVALUATION: P0 has no evaluator
 * (consumers evaluate in P1). What P0 proves for them is the
 * half P0 owns — every service result carries the full trace, and
 * versioned definitions are immutable, so a P1 replay reads
 * exactly what was seeded. That scope is stated per test, not
 * smoothed over.
 */
import { describe, it, expect } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { DatabaseSync } from "node:sqlite";
import { createDrizzleD1Db } from "../src/data/d1QueryLogger";
import {
  applyMigrations,
  type MigrationDb,
} from "../src/data/migrationRunner";
import {
  createD1CatalogDb,
  D1CatalogStore,
} from "../src/data/d1CatalogAdapter";
import { CatalogService } from "../src/services/catalogService";
import { CatalogUnknownIdError } from "../src/data/catalogPorts";
import { handleCatalogRoutes, type CatalogRouteDeps } from "../src/server/routes/handlers/catalog";
import { P0_SEED_ENTRIES } from "./fixtures/catalog-p0-seed-entries";

/** Minimal in-memory D1 stand-in (the d1_unified_schedule_6503.test.ts shape). */
class MockD1Database {
  readonly db = new DatabaseSync(":memory:");
  constructor(empty = false) {
    if (!empty) initTestD1Sqlite(this.db);
  }
  prepare(sql: string) {
    const stmt = this.db.prepare(sql);
    const paramCount = (sql.match(/\?/g) ?? []).length;
    return {
      bind(...params: unknown[]) {
        const args = params.slice(0, paramCount);
        return {
          async all() {
            const rows = stmt.all(...(args as never[])) as Array<Record<string, unknown>>;
            return { results: rows, success: true, meta: {} };
          },
          async first() {
            const row = stmt.get(...(args as never[])) as Record<string, unknown> | undefined;
            return row ?? null;
          },
          async run() {
            const info = stmt.run(...(args as never[]));
            return { success: true, meta: { changes: info.changes, last_row_id: Number(info.lastInsertRowid) } };
          },
          async raw() {
            return (stmt.all(...(args as never[])) as Array<Record<string, unknown>>).map(
              (row) => Object.values(row),
            );
          },
        };
      },
    };
  }
  async batch(statements: Array<{ run: () => Promise<unknown> }>) {
    this.db.exec("BEGIN");
    try {
      const results: unknown[] = [];
      for (const stmt of statements) results.push(await stmt.run());
      this.db.exec("COMMIT");
      return results;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }
}

async function makeService(): Promise<{ service: CatalogService; db: MockD1Database }> {
  const db = new MockD1Database();
  const drizzle = createD1CatalogDb(db as unknown as D1Database);
  await applyMigrations(drizzle as unknown as MigrationDb);
  return { service: new CatalogService(new D1CatalogStore(drizzle)), db };
}

async function seedService(service: CatalogService): Promise<void> {
  const now = "2026-11-28T00:00:00.000Z";
  for (const entry of P0_SEED_ENTRIES) {
    await service.createEntry({ ...entry, createdAt: now, updatedAt: now });
  }
}

describe("P0 §4 exit criteria", () => {
  it("C1: list(kind=stock) returns exactly the 5 seeded entries; get returns each full definition", async () => {
    const { service, db } = await makeService();
    await seedService(service);
    const listed = await service.list("stock");
    expect(listed.map((e) => e.id).sort()).toEqual([
      "baseBreakout",
      "mean_reversion",
      "pullback_reversion",
      "sma_crossover",
      "trend_breakout",
    ]);
    for (const seed of P0_SEED_ENTRIES) {
      const entry = await service.get(seed.id);
      expect(entry.definition).toEqual(seed.definition);
      expect(entry.definition.parameters.length).toBeGreaterThan(0);
      expect(entry.definition.dataRequirements.fields.length).toBeGreaterThan(0);
      expect(entry.version).toBe(1);
    }
    // The same read-back through the HTTP route (local D1, end to end).
    const ctx = {
      env: { AGENT_DB: db },
      getScreenerExecutionContext: async () => ({ userLogin: "alice" }),
    } as unknown as CatalogRouteDeps;
    const url = new URL("http://localhost/api/catalog/entries?kind=stock");
    const res = await handleCatalogRoutes(undefined, undefined, ctx, new Request(url, { method: "GET" }), url, url.pathname, "sess");
    expect(res?.status).toBe(200);
    const body = (await res?.json()) as { entries: Array<{ id: string }> };
    expect(body.entries).toHaveLength(5);
  });

  it("C2: every service result traces to rule id + version + parameters + data provenance", async () => {
    const { service } = await makeService();
    await seedService(service);
    // P0 owns the trace fields, not evaluation: a P1 consumer
    // evaluates; what P0 proves is that every result it hands a
    // consumer carries the complete trace of the seeded version.
    const entries = await service.resolve(P0_SEED_ENTRIES.map((e) => e.id));
    expect(entries).toHaveLength(5);
    for (const entry of entries) {
      const seed = P0_SEED_ENTRIES.find((s) => s.id === entry.id)!;
      expect(entry.id).toBe(seed.id);
      expect(entry.version).toBe(1);
      expect(entry.definition.parameters).toEqual(seed.definition.parameters);
      expect(entry.definition.dataRequirements).toEqual(seed.definition.dataRequirements);
      expect(entry.definition.dataRequirements.provider).toBe("yahoo");
    }
    const one = await service.get("mean_reversion");
    expect(one.definition.parameters).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: "dipPct", default: 1.5, version: 1 })]),
    );
  });

  it("C3: a usage row writes and reads back by catalog id", async () => {
    const { service } = await makeService();
    await seedService(service);
    expect(
      await service.recordUsage({
        strategyId: "mean_reversion",
        strategyVersion: 1,
        runRef: "screen:2026-11-28:001",
        tenantId: "tenant-a",
      }),
    ).toBe(true);
    const usage = await service.listUsage("mean_reversion");
    expect(usage).toHaveLength(1);
    expect(usage[0]).toMatchObject({
      strategyId: "mean_reversion",
      strategyVersion: 1,
      runRef: "screen:2026-11-28:001",
    });
  });

  it("C4: resolve with an unknown id — including the retired ids — returns a named error; 0 silent drops", async () => {
    const { service } = await makeService();
    await seedService(service);
    await expect(service.resolve(["mean_reversion", "rsi_reversal"])).rejects.toThrow(
      CatalogUnknownIdError,
    );
    await expect(service.resolve(["breakout"])).rejects.toThrow(/catalog_unknown_id/);
    await expect(service.get("rsi_reversal")).rejects.toThrow(CatalogUnknownIdError);
    await expect(service.get("breakout")).rejects.toThrow(CatalogUnknownIdError);
    // No partial resolution: the error names the unknown ids, the
    // known ones are not silently returned instead.
    await expect(service.resolve(["mean_reversion", "breakout", "rsi_reversal"])).rejects.toThrow(
      /rsi_reversal, breakout|breakout, rsi_reversal/,
    );
  });

  it("C7: versioned definitions are immutable — a v2 write leaves v1 byte-identical (replay parity of the stored rule)", async () => {
    const { service } = await makeService();
    await seedService(service);
    const v1Before = await service.getVersion("mean_reversion", 1);
    await service.updateDefinition(
      "mean_reversion",
      {
        ...P0_SEED_ENTRIES.find((e) => e.id === "mean_reversion")!.definition,
        parameters: [
          { name: "dipPct", type: "percent", bounds: { min: 0, max: 10 }, default: 2, version: 2 },
        ],
      },
      {},
      { changeReason: "widen the dip band", updatedAt: "2026-11-28T01:00:00.000Z" },
    );
    const v1After = await service.getVersion("mean_reversion", 1);
    expect(v1After).toEqual(v1Before);
    expect(v1After.definition).toEqual(
      P0_SEED_ENTRIES.find((e) => e.id === "mean_reversion")!.definition,
    );
    // Same inputs + same rule version → same definition, every read.
    expect((await service.getVersion("mean_reversion", 1)).definition).toEqual(
      (await service.getVersion("mean_reversion", 1)).definition,
    );
  });
});
