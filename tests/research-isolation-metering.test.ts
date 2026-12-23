/**
 * #584 — tenant isolation + usage metering for research runs (EP-003, EP-009).
 *
 * TDD: these tests define the expected behavior first. They fail until the
 * user_login scoping and usage-events ledger are implemented.
 */
import { describe, it, expect } from "vitest";
import { MockSqlStorage } from "./mock-sql";
import { MockD1Database } from "./mock-d1";
import { reconcileUsageEventsProjection } from "@supra/lin";
import {
  createD1UsageEventMirrorDb,
  D1UsageEventMirrorAdapter,
  ensureUsageEventMirrorSchema,
} from "../src/data/d1UsageEventMirrorAdapter";
import {
  storeReportAtGeneration,
  getScheduledReportById,
  searchScheduledReports,
  listScheduledReports,
  recordUsageEvent,
  listUsageEvents,
  listUsageEventsByTenant,
  type ScheduledReportInput,
} from "../src/services/scheduledReports";

const baseInput = (over: Partial<ScheduledReportInput>): ScheduledReportInput => ({
  runId: "run-1",
  generationId: `gen-${Math.random().toString(36).slice(2)}`,
  title: "Research report",
  source: "research",
  summary: "bullish ideas",
  body: "full report body",
  userLogin: "alice",
  ...over,
});

// #6101 step 8: the canonical seam writes D1 agent_reports now
// (the DO mas_reports table is frozen); reads go through the D1
// list/search/by-id functions with an env-bound MockD1Database.
function d1Env() {
  const mock = new MockD1Database();
  return { AGENT_DB: mock as unknown as never };
}

describe("#584 report isolation (EP-003)", () => {
  it("stores the owning user on the canonical report row", async () => {
    const env = d1Env();
    const res = await storeReportAtGeneration(baseInput({ userLogin: "alice" }), env);
    expect(res).not.toBeNull();
    const hit = await getScheduledReportById(env, res!.reportId);
    expect(hit?.userLogin).toBe("alice");
  });

  it("lists only the requesting user's reports", async () => {
    const env = d1Env();
    await storeReportAtGeneration(baseInput({ userLogin: "alice" }), env);
    await storeReportAtGeneration(baseInput({ userLogin: "bob" }), env);
    const alice = await listScheduledReports(env, { userLogin: "alice" });
    const bob = await listScheduledReports(env, { userLogin: "bob" });
    expect(alice.length).toBe(1);
    expect(bob.length).toBe(1);
    expect(alice[0]).not.toEqual(bob[0]);
  });

  it("search excludes other users' reports", async () => {
    const env = d1Env();
    await storeReportAtGeneration(
      baseInput({ userLogin: "alice", summary: "zephyr bullish outlook" }),
      env,
    );
    await storeReportAtGeneration(
      baseInput({ userLogin: "bob", summary: "zephyr bearish outlook" }),
      env,
    );
    const hits = await searchScheduledReports(env, "zephyr", 50, {
      userLogin: "bob",
    });
    expect(hits.length).toBe(1);
    expect(hits[0].summary).toContain("bearish");
  });

  it("refuses to backfill an ownerless report into a synthetic tenant", async () => {
    const env = d1Env();
    // Multi-tenant SaaS: no login means no tenant. The write is refused
    // rather than filed under "default".
    expect(await storeReportAtGeneration(baseInput({ userLogin: "" }), env)).toBeNull();
    expect(await listScheduledReports(env, {})).toHaveLength(0);
  });

  it("without a user, list and search keep legacy unfiltered behavior", async () => {
    const env = d1Env();
    await storeReportAtGeneration(baseInput({ userLogin: "alice" }), env);
    await storeReportAtGeneration(baseInput({ userLogin: "bob" }), env);
    // No userLogin → no filter (identity strings not yet unified; #488).
    expect((await listScheduledReports(env, {})).length).toBe(2);
    expect((await listScheduledReports(env)).length).toBe(2);
  });
});

describe("#584 usage metering (EP-009) — D1 only (#7893)", () => {
  async function world() {
    const mock = new MockD1Database();
    const mirror = new D1UsageEventMirrorAdapter(createD1UsageEventMirrorDb(mock as never));
    await ensureUsageEventMirrorSchema(mirror.db);
    return { env: { AGENT_DB: mock as never }, mirror, sql: new MockSqlStorage() };
  }

  it("records a research run usage event attributed to the user in D1, no DO row", async () => {
    const { env, mirror, sql } = await world();
    const id = await recordUsageEvent(sql, {
      userLogin: "alice", runId: "run-1", category: "research_run", tenantId: "tenant-a",
    }, env);
    expect(id).toMatch(/^use_/);
    const row = await mirror.getUsageEvent(id!);
    expect(row?.runId).toBe("run-1");
    expect(row?.category).toBe("research_run");
    expect(row?.tenantId).toBe("tenant-a");
    expect(listUsageEvents(sql, "alice")).toHaveLength(0);
  });

  it("usage events are scoped per user in D1", async () => {
    const { env, mirror, sql } = await world();
    await recordUsageEvent(sql, { userLogin: "alice", runId: "run-1", category: "research_run", tenantId: "tenant-a" }, env);
    await recordUsageEvent(sql, { userLogin: "bob", runId: "run-2", category: "research_evaluation", tenantId: "tenant-b" }, env);
    expect(await mirror.countByUser("alice")).toBe(1);
    expect(await mirror.countByUser("bob")).toBe(1);
    expect(await mirror.countByUser("carol")).toBe(0);
  });

  it("usage events are scoped per tenant, and an absent stamp matches no tenant (issue #3185)", async () => {
    const { env, mirror, sql } = await world();
    await recordUsageEvent(sql, { userLogin: "alice", runId: "run-1", category: "research_run", tenantId: "tenant-a" }, env);
    await recordUsageEvent(sql, { userLogin: "alice", runId: "run-2", category: "research_evaluation", tenantId: "tenant-a" }, env);
    await recordUsageEvent(sql, { userLogin: "bob", runId: "run-3", category: "research_run", tenantId: "tenant-b" }, env);
    await recordUsageEvent(sql, { userLogin: "carol", runId: "run-4", category: "research_run" }, env);
    expect((await mirror.listByTenant("tenant-a")).map((e) => e.runId).sort()).toEqual(["run-1", "run-2"]);
    expect((await mirror.listByTenant("tenant-b")).map((e) => e.runId)).toEqual(["run-3"]);
    expect(await mirror.listByTenant("tenant-none")).toEqual([]);
    expect(listUsageEventsByTenant(sql, "tenant-a")).toEqual([]); // no DO leg
  });

  it("without env the write fails closed — no DO row for a sweep to find (#7893)", async () => {
    const { env, mirror, sql } = await world();
    const id = await recordUsageEvent(sql, {
      userLogin: "alice", runId: "run-eval-1", category: "research_evaluation", tenantId: "tenant-a",
    });
    expect(id).toBeNull();
    const result = await reconcileUsageEventsProjection({
      env, sql: sql as never, sourceInstance: "research:alice",
      nowMs: Date.parse("2026-11-20T00:00:00.000Z"),
    });
    expect(result.reconciled).toBe(0);
    expect(await mirror.listByTenant("tenant-a")).toEqual([]);
  });
});
