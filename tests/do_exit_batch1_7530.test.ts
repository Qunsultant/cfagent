import { describe, expect, it } from "vitest";
import { D1ComparisonLedgerStore } from "../src/supra/supralin/adapters/d1ComparisonLedgerAdapter";
import { D1AdaptationAuditStore } from "../src/supra/supralin/adapters/d1AdaptationAuditAdapter";
import { D1LearningsStore } from "../src/supra/suprakno/adapters/d1LearningsAdapter";

/** Minimal D1 fake recording statements; returns canned rows. */
function fakeDb(rows: unknown[] = []) {
  const calls: { sql: string; binds: unknown[] }[] = [];
  const db = {
    prepare(sql: string) {
      const stmt = {
        binds: [] as unknown[],
        bind(...b: unknown[]) { stmt.binds = b; return stmt; },
        async run() { calls.push({ sql, binds: stmt.binds }); return { success: true }; },
        async all() { calls.push({ sql, binds: stmt.binds }); return { results: rows }; },
      };
      return stmt;
    },
  };
  return { db: db as unknown as D1Database, calls };
}

describe("#7530 batch 1 D1 adapters", () => {
  it("comparison ledger inserts + lists with portable SQL, no DDL", async () => {
    const { db, calls } = fakeDb([{ id: "b", run_id: "r", arm: "a", candidate_id: "c", structure: "s", symbol: "X", status: "ok", provenance: "p", created_at: "2026-01-01" }]);
    const store = new D1ComparisonLedgerStore(db);
    await store.recordOutcome({ id: "b", runId: "r", arm: "a", candidateId: "c", structure: "s", symbol: "X", status: "ok", provenance: "p", createdAt: "2026-01-01" });
    expect(await store.listOutcomes("r")).toHaveLength(1);
    expect(calls.every((c) => !/\bCREATE\s+TABLE\b|\bPRAGMA\b|\bINSERT\s+OR\b/i.test(c.sql))).toBe(true);
  });

  it("adaptation audit appends and maps rows", async () => {
    const { db } = fakeDb([{ id: "adapt_1", actor: "a", subject: "s", parameter: "p", before_value: "1", after_value: "2", delta: 1, rationale: "r", data_window: "w", status: "applied", block_reason: null, created_at: "2026-01-01" }]);
    const store = new D1AdaptationAuditStore(db);
    const id = await store.insert({ actor: "a", subject: "s", parameter: "p", before: "1", after: "2", delta: 1, rationale: "r", dataWindow: "w" }, "applied", null, new Date());
    expect(id).toMatch(/^adapt_/);
    expect((await store.list("s"))[0].before).toBe("1");
  });

  it("learnings records, supersedes, reads active", async () => {
    const { db, calls } = fakeDb([{ id: "learn_1", domain: "d", observation: "o", evidence_refs: "[]", confidence: 0.5, created_at: "2026-01-01", superseded_by: null, source: "reflection" }]);
    const store = new D1LearningsStore(db);
    expect(await store.record({ domain: "d", observation: "o" })).toMatch(/^learn_/);
    await store.supersede("learn_1", "learn_2");
    expect((await store.getActive("d"))[0].id).toBe("learn_1");
    expect(calls.some((c) => c.sql.includes("superseded_by IS NULL"))).toBe(true);
  });
});
