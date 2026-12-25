/**
 * Issue #389 / #7530: mas_reports generation_id.
 *
 * Historically two DDL definitions of mas_reports existed and the
 * ORM runtime initializer could throw "no such column:
 * generation_id" on a pre-#308 store. Schema is now pre-deploy
 * (D1 migrations) and DatabaseORM carries no runtime initializer,
 * so this suite pins the D1 end state instead: the pre-deployed
 * mas_reports table has generation_id plus its unique index, and
 * storeCanonicalReport is idempotent on (userLogin, generationId).
 */
import { describe, it, expect } from "vitest";
import { DatabaseORM } from "../src/orm";
import { FakeD1Database } from "./helpers/fakeD1";

describe("mas_reports migration (issue #389)", () => {
  it("DatabaseORM has no runtime schema initializer; pre-deployed D1 mas_reports carries generation_id", () => {
    const d1 = new FakeD1Database();
    const orm = new DatabaseORM(d1 as never);
    expect(
      (orm as unknown as Record<string, unknown>).initializeSchema,
    ).toBeUndefined();
    const cols = d1.sqlite
      .prepare("PRAGMA table_info(mas_reports)")
      .all() as Array<{ name: string }>;
    expect(cols.map((c) => c.name)).toContain("generation_id");
    expect(cols.map((c) => c.name)).toContain("user_login");
    const idx = d1.sqlite
      .prepare(
        "SELECT name, sql FROM sqlite_master WHERE type='index' AND tbl_name='mas_reports'",
      )
      .all() as Array<{ name: string; sql: string | null }>;
    const generation = idx.find((i) => i.name === "idx_mas_reports_generation");
    expect(generation).toBeDefined();
    expect(generation?.sql).toMatch(/UNIQUE/i);
    expect(generation?.sql).toContain("generation_id");
  });

  it("constructing DatabaseORM repeatedly executes no DDL (schema is pre-deploy)", () => {
    const d1 = new FakeD1Database();
    let creates = 0;
    const origPrepare = d1.prepare.bind(d1);
    d1.prepare = ((query: string) => {
      if (/^\s*(CREATE|ALTER)\b/i.test(query)) creates += 1;
      return origPrepare(query);
    }) as typeof d1.prepare;
    new DatabaseORM(d1 as never);
    new DatabaseORM(d1 as never);
    expect(creates).toBe(0);
  });

  it("storeCanonicalReport works through the migrated table, idempotent on generation id", async () => {
    const d1 = new FakeD1Database();
    const orm = new DatabaseORM(d1 as never);
    const input = {
      runId: "run-new",
      generationId: "gen-1",
      title: "New report",
      source: "screener",
      summary: "after migration",
      body: { key: "value" },
      userLogin: "tenant@example.com",
    } as any;
    const first = await orm.storeCanonicalReport(input, {
      AGENT_DB: d1,
    } as any);
    expect(first).not.toBeNull();
    expect(first?.created).toBe(true);
    const second = await orm.storeCanonicalReport(input, {
      AGENT_DB: d1,
    } as any);
    expect(second).not.toBeNull();
    expect(second?.created).toBe(false);
    expect(second?.reportId).toBe(first?.reportId);
  });
});
