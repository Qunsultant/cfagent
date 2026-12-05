/**
 * Issue #6935 (slice 6, D9) — reconcile usage events Worker-side over
 * the D1 primary store.
 *
 * Pinned contracts:
 *  - The D1-source sweep stamps NULL tenants from the D1 rows
 *    (approximate leg only — no D1 transaction record exists, so the
 *    deterministic leg is skipped) and prunes the 365d window in
 *    the same pass; a second call reconciles zero new rows.
 *  - Unbound AGENT_DB is a named refusal, never a silent zero.
 *  - `recordUsageEvent` writes D1-primary with env (D1 row + DO
 *    cache row); without env it keeps the old DO-only write; a
 *    failed D1 post falls through to the DO write, never throws.
 *  - The D9 route no longer constructs an agent stub, and the
 *    service holds no gateway-call literal.
 *
 * Rebuild note (2026-12-05): the first D9 draft of this file
 * expected `reconciled` counts (1, 1, 2-then-1) that the sweep
 * cannot produce for a D1 source. The source rows ARE the mirror
 * rows, so every row takes the already-current branch and only the
 * NULL-tenant stamp repair writes — stamp repair counts as
 * `alreadyCurrent`, never `reconciled`, matching the existing
 * DO-source sweep convention. The corrected expectations below
 * (reconciled 0 throughout; alreadyCurrent 3 / 1 / 2-then-3) are
 * what the code actually returns; the sweep's counting was not
 * changed to match the draft.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { MockD1Database } from "./mock-d1";
import { MockSqlStorage } from "./mock-sql";
import {
  createD1UsageEventMirrorDb,
  D1UsageEventMirrorAdapter,
  ensureUsageEventMirrorSchema,
} from "../src/data/d1UsageEventMirrorAdapter";
import {
  createD1CommercialDb,
  D1CommercialAdapter,
  ensureCommercialSchema,
} from "../src/data/d1CommercialAdapter";
import {
  createD1UsageEventsSource,
  reconcileUsageEventsFromD1Source,
} from "../src/services/privacyReconcileService";
import { recordUsageEvent, listUsageEvents } from "../src/services/scheduledReports";
import type { UsageEventDetailRow } from "../src/data/canonicalReportStorePorts";

const NOW_MS = Date.parse("2026-11-20T00:00:00.000Z");

async function makeWorld(): Promise<{
  env: any;
  adapter: D1UsageEventMirrorAdapter;
  store: D1CommercialAdapter;
}> {
  const mock = new MockD1Database();
  const env = { AGENT_DB: mock as never };
  const adapter = new D1UsageEventMirrorAdapter(
    createD1UsageEventMirrorDb(mock as never),
  );
  await ensureUsageEventMirrorSchema(adapter.db);
  const commercialDb = createD1CommercialDb(mock as never);
  await ensureCommercialSchema(commercialDb);
  const store = new D1CommercialAdapter(commercialDb);
  return { env, adapter, store };
}

function d1Row(overrides: Partial<UsageEventDetailRow> & { id: string }): UsageEventDetailRow {
  return {
    userLogin: "alice",
    runId: overrides.id,
    category: "research_run",
    createdAt: "2026-11-19T00:00:00.000Z",
    detailJson: null,
    tenantId: null,
    ...overrides,
  };
}

async function seedD1(
  adapter: D1UsageEventMirrorAdapter,
  rows: UsageEventDetailRow[],
) {
  for (const row of rows) {
    await adapter.recordUsageEvent(row, {
      sourceInstance: "test",
      nowMs: NOW_MS,
    });
  }
}

describe("usage-events reconcile from the D1 primary store (#6935 S6 D9)", () => {
  it("stamps NULL tenants and prunes the 365d window in one pass", async () => {
    const { env, adapter, store } = await makeWorld();
    await store.upsertAccount({ userId: "alice", tenantId: "tenant-alice", tier: "Free" });
    await seedD1(adapter, [
      d1Row({ id: "use_a", tenantId: null }),
      d1Row({ id: "use_b", tenantId: "tenant-b" }),
      d1Row({ id: "use_c", userLogin: "nobody", runId: "use_c", tenantId: null }),
      d1Row({ id: "use_old", createdAt: "2025-01-01T00:00:00.000Z", tenantId: null }),
    ]);
    const result = await reconcileUsageEventsFromD1Source(env, { limit: 100, nowMs: NOW_MS });
    expect(result.errors).toEqual([]);
    expect(result.refused).toBeUndefined();
    expect(result.checked).toBe(3);
    // D1 source == mirror: every row is already current; only the
    // stamp repair writes (use_a), counted as alreadyCurrent.
    expect(result.reconciled).toBe(0);
    expect(result.alreadyCurrent).toBe(3);
    expect(result.tenantApproximate).toBe(1);
    expect(result.tenantDeterministic).toBe(0);
    expect(result.tenantUnattributed).toBe(1);
    // The source prune IS the mirror prune (same table, pruned once).
    expect(result.prunedDo).toBe(1);
    expect(result.prunedMirror).toBe(0);
    expect((await adapter.getUsageEvent("use_a"))?.tenantId).toBe("tenant-alice");
    expect((await adapter.getUsageEvent("use_b"))?.tenantId).toBe("tenant-b");
    expect((await adapter.getUsageEvent("use_c"))?.tenantId).toBeNull();
    expect(await adapter.getUsageEvent("use_old")).toBeNull();
  });

  it("a second call reconciles zero new rows", async () => {
    const { env, adapter, store } = await makeWorld();
    await store.upsertAccount({ userId: "alice", tenantId: "tenant-alice", tier: "Free" });
    await seedD1(adapter, [d1Row({ id: "use_a", tenantId: null })]);
    const first = await reconcileUsageEventsFromD1Source(env, { nowMs: NOW_MS });
    expect(first.reconciled).toBe(0);
    expect(first.alreadyCurrent).toBe(1);
    const second = await reconcileUsageEventsFromD1Source(env, { nowMs: NOW_MS });
    expect(second.checked).toBe(1);
    expect(second.reconciled).toBe(0);
    expect(second.alreadyCurrent).toBe(1);
  });

  it("drains oldest-first under a limit, then resumes", async () => {
    const { env, adapter, store } = await makeWorld();
    await store.upsertAccount({ userId: "alice", tenantId: "tenant-alice", tier: "Free" });
    await seedD1(adapter, [
      d1Row({ id: "use_1", createdAt: "2026-11-18T00:00:00.000Z", tenantId: null }),
      d1Row({ id: "use_2", createdAt: "2026-11-19T00:00:00.000Z", tenantId: null }),
      d1Row({ id: "use_3", createdAt: "2026-11-20T00:00:00.000Z", tenantId: null }),
    ]);
    const first = await reconcileUsageEventsFromD1Source(env, { limit: 2, nowMs: NOW_MS });
    expect(first.checked).toBe(2);
    // Two stamp repairs, both already-current — never reconciled.
    expect(first.reconciled).toBe(0);
    expect(first.alreadyCurrent).toBe(2);
    const second = await reconcileUsageEventsFromD1Source(env, { limit: 2, nowMs: NOW_MS });
    expect(second.checked).toBe(3);
    expect(second.reconciled).toBe(0);
    expect(second.alreadyCurrent).toBe(3);
  });

  it("never consults a DO ledger: a receipt row resolves approximate, never deterministic", async () => {
    const { env, adapter, store } = await makeWorld();
    await store.upsertAccount({ userId: "alice", tenantId: "tenant-alice", tier: "Free" });
    await seedD1(adapter, [
      d1Row({
        id: "use_r9",
        tenantId: null,
        detailJson: JSON.stringify({ receiptId: "r9", priceUSD: 0.1, protocol: "x402" }),
      }),
    ]);
    const result = await reconcileUsageEventsFromD1Source(env, { nowMs: NOW_MS });
    expect(result.errors).toEqual([]);
    expect(result.tenantDeterministic).toBe(0);
    expect(result.tenantApproximate).toBe(1);
    expect((await adapter.getUsageEvent("use_r9"))?.tenantId).toBe("tenant-alice");
  });

  it("unbound AGENT_DB is a named refusal, never a silent zero", async () => {
    const result = await reconcileUsageEventsFromD1Source({});
    expect(result.refused).toMatch(/AGENT_DB unbound/);
    expect(result.checked).toBe(0);
    expect(result.reconciled).toBe(0);
  });

  it("recordUsageEvent writes D1-primary with env (D1 row + DO cache row)", async () => {
    const { env, adapter } = await makeWorld();
    const sql = new MockSqlStorage();
    const id = await recordUsageEvent(
      sql as never,
      { userLogin: "alice", runId: "run-1", category: "research_run", tenantId: "tenant-a" },
      env,
    );
    expect(id).toMatch(/^use_/);
    expect((await adapter.getUsageEvent(id!))?.tenantId).toBe("tenant-a");
    expect(listUsageEvents(sql as never, "alice")).toHaveLength(1);
  });

  it("recordUsageEvent without env keeps the old DO-only write", async () => {
    const { adapter } = await makeWorld();
    const sql = new MockSqlStorage();
    const id = await recordUsageEvent(sql as never, {
      userLogin: "alice",
      runId: "run-1",
      category: "research_run",
      tenantId: "tenant-a",
    });
    expect(id).toMatch(/^use_/);
    expect(await adapter.getUsageEvent(id!)).toBeNull();
    expect(listUsageEvents(sql as never, "alice")).toHaveLength(1);
  });

  it("a failed D1 post falls through to the DO write, never throws", async () => {
    const { adapter } = await makeWorld();
    const sql = new MockSqlStorage();
    // Truthy env, unbound AGENT_DB: the D1 post is refused, the
    // DO cache write still lands, and the call resolves an id.
    const id = await recordUsageEvent(
      sql as never,
      { userLogin: "alice", runId: "run-1", category: "research_run", tenantId: "tenant-a" },
      {},
    );
    expect(id).toMatch(/^use_/);
    expect(await adapter.getUsageEvent(id!)).toBeNull();
    expect(listUsageEvents(sql as never, "alice")).toHaveLength(1);
  });

  it("the D1 source reads the primary store oldest-first", async () => {
    const { env, adapter } = await makeWorld();
    await seedD1(adapter, [
      d1Row({ id: "use_new", createdAt: "2026-11-20T00:00:00.000Z" }),
      d1Row({ id: "use_old", createdAt: "2026-11-18T00:00:00.000Z" }),
    ]);
    const source = createD1UsageEventsSource(adapter);
    const rows = await source.listAllWithDetail();
    expect(rows.map((r) => r.id)).toEqual(["use_old", "use_new"]);
    void env;
  });

  it("the D9 route no longer constructs an agent stub", () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/server/routes/privacy.ts"),
      "utf8",
    );
    expect(src).toContain("reconcileUsageEventsFromD1Source");
    expect(src).not.toContain("stub.reconcileUsageEventsProjection");
  });

  it("the service holds no gateway-call literal", () => {
    const src = fs.readFileSync(
      path.resolve(
        process.cwd(),
        "src/services/privacyReconcileService.ts",
      ),
      "utf8",
    );
    expect(src).not.toMatch(/\bactorGateway\.(stub|dispatch)\b/);
    expect(src).not.toMatch(/\.idFromName\(|\.idFromString\(/);
    expect(src).not.toMatch(/env\.[A-Z0-9_]+_(AGENT|STORE)\?\.get\(/);
  });
});
