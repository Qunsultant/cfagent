/**
 * Issue #359-16: characterization for the schedules route extraction.
 *
 * Pins (a) the route inventory and relative order of the extracted handler
 * in src/supra/supratik/doors/schedulesHandler.ts - the matching order in routeRequest
 * is load-bearing, so the module must match the (path, method) pairs in
 * the same sequence as the original inline block; (b) the single
 * delegation call site in orchestrator.ts, at the exact original position
 * (after the handleScreenerResearchRoutes delegation, before
 * routeRequest's Not-found fallthrough); (c) behavior with mocked
 * orchestrator helpers passed through the context: owned paths return a
 * Response (200 / 400 / 401 / 404 / 503 exactly as before), non-owned
 * paths return null (the orchestrator keeps routing) - the handler ends
 * with an explicit `return null`, never undefined (slice #359-08 caught a
 * missing-return-null bug on exactly this); (d) the SDK scheduling port
 * and the #111 callback allow-list arrive via the context - the
 * allow-list constants stay module-owned by orchestrator.ts
 * (CREATABLE_SCHEDULE_CALLBACKS is a public export there) and the moved
 * imports (resolveEnvironmentConfig, getStoredTokens, isTokenExpiredEt,
 * runStorageRetention, UNIVERSES) left orchestrator.ts with the block;
 * (e) schedule lifecycle audit events stay funneled through the
 * single-owner audit() via the context.
 *
 * LANDMARK RULE (#405): position assertions anchor to DELEGATION CALLS or
 * own-domain markers, never to a neighboring domain's inline comments or
 * blocks. The delegation's lower bound (preceding position) anchors to
 * the handleScreenerResearchRoutes(...) delegation call - the reciprocal
 * note slice #359-15 left in
 * tests/screener_research_routes_extraction.test.ts. The upper bound is
 * routeRequest's own Not-found fallthrough, the terminus of the
 * sequential chain (this block was the last one before it).
 *
 * The deep create-route behavior (#111 honesty, #447/#461 account
 * stamping) stays pinned by tests/schedules_create_route.test.ts, which
 * drives ScheduledAgent.onRequest (SupraTik phase 1, completion sweep:
 * the create route moved home to ScheduledAgent in item 1, and the
 * orchestrator's narrowed routeRequest branch no longer serves it);
 * this file pins the module boundary.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { MockSqlStorage } from "./mock-sql";
import { DatabaseORM } from "../src/orm";
import type { AuditEvent } from "../src/types";
import { MockD1Database } from "./mock-d1";
import {
  createD1AuditEventDb,
  D1AuditEventStore,
} from "../src/data/d1AuditEventAdapter";

vi.mock("../src/services/scheduledTasks", () => ({
  ScheduledTasksService: vi.fn(),
}));
vi.mock("../src/supra/suprasec/core/audit/storageRetention", () => ({
  runStorageRetention: vi.fn(),
}));
vi.mock("../src/supra/suprasec/core/identity/etradeOAuth", () => ({
  getStoredTokens: vi.fn(),
  isTokenExpiredEt: vi.fn(() => false),
  etradeIdentityFromLogin: vi.fn(async () => ({})),
}));
// Issue #5100 (F3 of #5094): the create route resolves the bound
// account through the validated wrapper and refuses an unbound
// creation — stub it resolved so the route exercises the SDK arm;
// the refusal itself is pinned by the "refuses" test below.
vi.mock("../src/services/accountBindings", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/services/accountBindings")>();
  return { ...actual, resolveValidatedExecutionAccountContext: vi.fn() };
});

import { ScheduledTasksService } from "../src/services/scheduledTasks";
import { runStorageRetention } from "../src/supra/suprasec/core/audit/storageRetention";
import { getStoredTokens } from "../src/supra/suprasec/core/identity/etradeOAuth";
import { resolveValidatedExecutionAccountContext } from "../src/services/accountBindings";
import { createD1UnifiedSchedulePorts } from "../src/supra/supratik/adapters/createUnifiedSchedulePorts";
import type { UnifiedScheduleRecord } from "../src/supra/supratik/ports/unifiedSchedulePorts";
import { createMemoryAuditStore } from "../src/supra/suprasec/core/audit/iaaaAudit";
import {
  handleSchedulesRoutes,
  type SchedulesRouteDeps,
} from "../src/supra/supratik/doors/schedulesHandler";

const src = (rel: string) => readFileSync(`src/${rel}`, "utf8");

/**
 * node:sqlite double for the SqlStorage seam (same shape as #2964 /
 * the #3123 pins). The routes read the unified store through
 * `ctx.agentCtx.storage.sql` — production DOs always carry a real
 * SqlStorage, so the fake carries a real one too; the old `{}` stub
 * made every store touch throw `sql.exec is not a function`.
 */
class SqliteTestStorage {
  readonly sqlite = new DatabaseSync(":memory:");
  exec(query: string, ...params: unknown[]): unknown[] {
    const stmt = this.sqlite.prepare(query);
    if (/^\s*(SELECT|PRAGMA)/i.test(query)) {
      return stmt.all(...(params as never[])) as unknown[];
    }
    stmt.run(...(params as never[]));
    return [];
  }
}

const baseCtx = (
  overrides: Partial<SchedulesRouteDeps> = {}
): SchedulesRouteDeps => {
  // Issue #6503 — the unified store is D1 only (fail-closed): the
  // context carries a MockD1 AGENT_DB, stashed as __d1 so a test
  // can seed stored rows into the same store the route reads.
  const d1 = new MockD1Database();
  d1.sqlite
    .prepare(
      "INSERT OR REPLACE INTO agent_tenant_settings (tenant_id, ads_enabled, updated_at_ms, broker_id) VALUES ('primary', 0, 0, 'etrade')",
    )
    .run();
  const ctx = {
    env: { AGENT_DB: d1 },
    agentCtx: { storage: { sql: new SqliteTestStorage() } },
    audit: vi.fn(),
    // Issue #6503 step 9 (G2) — control ops audit-before-write
    // through this store; without it the wired fallback (no
    // session-store binding in tests) blocks every mutation with 503.
    auditStore: createMemoryAuditStore(),
    listSchedules: vi.fn(async () => []),
    cancelSchedule: vi.fn(async () => true),
    getScheduleById: vi.fn(async () => undefined),
    schedule: vi.fn(async () => ({ id: "sched-1" })),
    scheduleEvery: vi.fn(async () => ({ id: "sched-every" })),
    getScreenerExecutionContext: vi.fn(async () => undefined),
    getOrm: vi.fn(() => ({})),
    autonomousMarketScreen: vi.fn(async () => undefined),
    autoRenewETradeTokens: vi.fn(async () => undefined),
    creatableScheduleCallbacks: ["autonomousOptionsAnalysis", "autonomousMarketScreen"],
    accountScopedScheduleCallbacks: new Set(["autonomousOptionsAnalysis", "autonomousMarketScreen"]),
    ...overrides,
  } as unknown as SchedulesRouteDeps;
  (ctx as any).__d1 = d1;
  return ctx;
};

/** The D1 store a baseCtx carries, for seeding stored rows in a test. */
const d1Of = (ctx: SchedulesRouteDeps): MockD1Database => (ctx as any).__d1;

/** Minimal D1Database stand-in over node:sqlite (same as the #6503 repro). */
class MockD1Database {
  readonly sqlite = new DatabaseSync(":memory:");
  constructor() {
    initTestD1Sqlite(this.sqlite);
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

const NOW = "2026-11-21T10:00:00.000Z";

/** The six stored system rows (#6503), seeded PAUSED like the seed creates them. */
const STORED_SYSTEM_IDS = [
  "token-renewal",
  "retention",
  "nightly-research",
  "sweep-stale-ledger-tasks",
  "sweep-stale-async-jobs",
  "schedule-watchdog",
] as const;

const SYSTEM_CALLBACKS: Record<string, string> = {
  "token-renewal": "autoRenewETradeTokens",
  retention: "retention",
  "nightly-research": "runResearchSchedule",
  "sweep-stale-ledger-tasks": "sweepStaleLedgerTasks",
  "sweep-stale-async-jobs": "sweepStaleAsyncJobs",
  "schedule-watchdog": "watchdogMissedSchedules",
};

function storedSystemRecord(id: (typeof STORED_SYSTEM_IDS)[number]): UnifiedScheduleRecord {
  return {
    id,
    kind: "internal",
    state: "paused",
    callback: SYSTEM_CALLBACKS[id],
    definition: {
      type: "interval",
      intervalSeconds: 2_592_000,
      callback: SYSTEM_CALLBACKS[id],
    } as unknown as UnifiedScheduleRecord["definition"],
    ownerLogin: null,
    provenance: { origin: "system", createdBy: "system", reason: id, createdAt: NOW },
    alarmId: null,
    pausedAt: NOW,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

/** Seed the six stored rows and clear the migration-seeded goal rows (else exact counts break). */
async function seedStoredSystemRows(d1: MockD1Database) {
  const store = createD1UnifiedSchedulePorts({ d1: d1 as never }).unifiedSchedules;
  for (const id of STORED_SYSTEM_IDS) {
    await store.save(storedSystemRecord(id));
  }
  for (const goal of await store.listByKind("goal")) {
    await store.remove(goal.id);
  }
  // Issue #7353 — the v3 fixture seeds a paused cron screen row
  // (36T9yF2WQ); clear migration-seeded screen rows too, so the
  // ?type=cron filter sees only the SDK-port rows.
  for (const screen of await store.listByKind("screen")) {
    await store.remove(screen.id);
  }
}

const req = (method: string, path: string, body?: unknown, headers?: Record<string, string>) =>
  new Request(`https://agent.internal${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(headers || {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

const urlOf = (path: string) => new URL(`https://agent.internal${path}`);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolveValidatedExecutionAccountContext).mockResolvedValue({
    ok: true,
    context: {
      broker: "alpaca",
      mode: "paper",
      accountType: "stock",
      accountId: "acct-trader1-1",
      scope: "schedule",
      resolvedFromScope: "schedule",
      source: "binding",
    },
  });
});

describe("schedules route inventory (extraction #379)", () => {
  it("the route conditions appear in the module in the original relative order", () => {
    const moduleSrc = src("supra/supratik/doors/schedulesHandler.ts");
    const markers = [
      'path.endsWith("/schedules")',
      'path.endsWith("/api/schedules")',
      'path === "/schedules"',
      'path === "/api/schedules"',
      'path.endsWith("/schedules/cancel")',
      'path.includes("/schedules/cancel/")',
      'path.includes("/schedules/")', // cancel via DELETE branch
      'path.includes("/schedules/")', // get-by-id
      'path.endsWith("/schedules/create")',
      'path.endsWith("/schedules") && request.method === "POST"',
      'path.endsWith("/schedules/trigger-screen")',
      'path.endsWith("/schedules/trigger-renew")',
      'path.endsWith("/schedules/trigger-options-analysis")',
      'path.endsWith("/schedules/trigger-retention")',
      'path.endsWith("/schedules/trigger-iv-collection")',
    ];
    let last = -1;
    for (const marker of markers) {
      const idx = moduleSrc.indexOf(marker, last + 1);
      expect(idx, `expected route marker in module: ${marker}`).toBeGreaterThan(-1);
      expect(idx, `route marker out of order: ${marker}`).toBeGreaterThan(last);
      last = idx;
    }
  });

  it("the original inline block is gone from orchestrator.ts; one delegation stands at the original position", () => {
    const orchSrc = src("agents/orchestrator.ts");
    const dispatchSrc = src("supra/supravia/routeDispatch.ts");
    expect(dispatchSrc).toContain("handleSchedulesRoutes(execution, universal, ");
    // No leftover inline conditions for these paths.
    for (const cond of [
      'path.endsWith("/schedules/cancel")',
      'path.endsWith("/schedules/create")',
      'path.endsWith("/schedules/trigger-screen")',
      'path.endsWith("/schedules/trigger-renew")',
      'path.endsWith("/schedules/trigger-options-analysis")',
      'path.endsWith("/schedules/trigger-retention")',
      'path.endsWith("/schedules/trigger-iv-collection")',
    ]) {
      expect(orchSrc, `inline condition should be gone: ${cond}`).not.toContain(cond);
    }
    // The block's imports moved with it.
    expect(orchSrc).not.toContain("resolveEnvironmentConfig");
    expect(orchSrc).not.toContain("getStoredTokens");
    expect(orchSrc).not.toContain("isTokenExpiredEt");
    expect(orchSrc).not.toContain("runStorageRetention");
    expect(orchSrc).not.toContain("UNIVERSES");
    // The #111 allow-list constants moved with the dispatcher by #2942:
    // their definition lives in src/supra/supratik/core/scheduleCallbacks.ts
    // (CREATABLE_SCHEDULE_CALLBACKS stays a public export of orchestrator.ts
    // via re-export) and they are wired into the delegation context.
    expect(src("supra/supratik/core/scheduleCallbacks.ts")).toContain("export const CREATABLE_SCHEDULE_CALLBACKS");
    expect(orchSrc).toContain("export { CREATABLE_SCHEDULE_CALLBACKS");
    expect(dispatchSrc).toContain("creatableScheduleCallbacks: CREATABLE_SCHEDULE_CALLBACKS");
    expect(dispatchSrc).toContain("accountScopedScheduleCallbacks: ACCOUNT_SCOPED_SCHEDULE_CALLBACKS");
    // The delegation is invoked after the screener + research delegation
    // (slice #359-15's reciprocal note: anchor to the delegation call) and
    // before routeRequest's Not-found fallthrough.
    const prevIdx = dispatchSrc.indexOf("handleScreenerResearchRoutes(execution, universal, ");
    const mineIdx = dispatchSrc.indexOf("handleSchedulesRoutes(execution, universal, ");
    const fallIdx = dispatchSrc.indexOf('return new Response("Not found", { status: 404 });');
    expect(prevIdx, "screener/research delegation must exist").toBeGreaterThan(-1);
    expect(mineIdx, "schedules delegation must exist").toBeGreaterThan(-1);
    expect(mineIdx, "delegation must come after the screener/research delegation").toBeGreaterThan(prevIdx);
    expect(fallIdx, "Not-found fallthrough must exist").toBeGreaterThan(-1);
    expect(mineIdx, "delegation must come before the Not-found fallthrough").toBeLessThan(fallIdx);
    // Context wiring is present: orchestrator-owned helpers arrive via the object.
    expect(dispatchSrc).toContain("listSchedules: (criteria) => deps.listSchedules(criteria)");
    expect(dispatchSrc).toContain("getOrm: () => deps.getOrm()");
    expect(dispatchSrc).toContain("if (schedulesResponse) return schedulesResponse;");
  });

  it("the module ends its handler with an explicit return null for non-owned paths", () => {
    const moduleSrc = src("supra/supratik/doors/schedulesHandler.ts");
    expect(moduleSrc).toContain("return null;");
  });
});

describe("schedules behavior (extraction #379)", () => {
  it("returns null for paths it does not own", async () => {
    const res = await handleSchedulesRoutes(undefined, undefined, baseCtx(), req("GET", "/nope"), urlOf("/nope"), "/nope", "s1");
    expect(res).toBeNull();
    const res2 = await handleSchedulesRoutes(undefined, undefined, baseCtx(), req("DELETE", "/schedules"), urlOf("/schedules"), "/schedules", "s1");
    expect(res2).toBeNull(); // DELETE without an id segment -> not owned
  });

  it("GET /schedules lists through the SDK port and passes the type filter", async () => {
    // Rows carry the timing type: the unified list (#3123) filters
    // the merged alarms + records AFTER the port call, so a typeless
    // row would not survive ?type=cron.
    const rows = [
      { id: "a", type: "cron", callback: "autonomousMarketScreen" },
      { id: "b", type: "cron", callback: "autonomousMarketScreen" },
    ];
    const listSchedules = vi.fn(async () => rows);
    const ctx = baseCtx({ listSchedules: listSchedules as any });
    await seedStoredSystemRows(d1Of(ctx));
    const res = await handleSchedulesRoutes(undefined, undefined, ctx, req("GET", "/schedules?type=cron"), urlOf("/schedules?type=cron"), "/schedules", "s1");
    expect((res as Response).status).toBe(200);
    // The alarms port lists all; the type filter is applied by the
    // unified list (it must cover records too, which the SDK port
    // cannot see) — so the port is called with no arguments.
    expect(listSchedules).toHaveBeenCalledWith();
    const body = await (res as Response).json();
    // Issue #6503 — the six system duties are stored rows now, type
    // "interval", so they do NOT survive the ?type=cron filter;
    // only the SDK-port cron rows do.
    expect(body.count).toBe(2);
    expect(body.schedules.map((s: any) => s.id)).toEqual(["a", "b"]);
    expect(body.schedules.every((s: any) => s.type === "cron")).toBe(true);
    // Unfiltered, the stored six list after the SDK rows, in id order.
    const all = await (await handleSchedulesRoutes(undefined, undefined, ctx, req("GET", "/schedules"), urlOf("/schedules"), "/schedules", "s1")).json();
    expect(all.count).toBe(8);
    expect(all.schedules.map((s: any) => s.id)).toEqual([
      "a",
      "b",
      "nightly-research",
      "retention",
      "schedule-watchdog",
      "sweep-stale-async-jobs",
      "sweep-stale-ledger-tasks",
      "token-renewal",
    ]);
  });

  it("GET /schedules surfaces a listing failure as a 500, never an empty 200 (#108)", async () => {
    const ctx = baseCtx({ listSchedules: vi.fn(async () => { throw new Error("binding down"); }) as any });
    const res = await handleSchedulesRoutes(undefined, undefined, ctx, req("GET", "/schedules"), urlOf("/schedules"), "/schedules", "s1");
    expect((res as Response).status).toBe(500);
    const body = await (res as Response).json();
    expect(body.error).toBe("binding down");
    expect(body.schedules).toEqual([]);
  });

  it("POST /schedules/cancel cancels via the port and audits schedule.cancelled", async () => {
    const cancelSchedule = vi.fn(async () => true);
    const audit = vi.fn();
    const ctx = baseCtx({ cancelSchedule: cancelSchedule as any, audit: audit as any });
    // Issue #6503 step 8 (G1) — cancel is a control op, so the
    // fixture supplies a caller (no stored row exists for sch-9,
    // so the gate abstains and the route answers its own 200).
    const res = await handleSchedulesRoutes(undefined, undefined, ctx, req("POST", "/schedules/cancel", { scheduleId: "sch-9" }, { "x-user-login": "trader1" }), urlOf("/schedules/cancel"), "/schedules/cancel", "s1");
    expect((res as Response).status).toBe(200);
    expect(cancelSchedule).toHaveBeenCalledWith("sch-9");
    // Issue #6503 step 9 (G2) — the funnel event names the caller
    // (trader1 resolves as a plain user: no alias KV in this ctx).
    expect(audit).toHaveBeenCalledWith("schedule.cancelled", "orchestrator", { scheduleId: "sch-9", success: true, changedBy: "trader1", callerLevel: "user" });
    expect(await (res as Response).json()).toEqual({ scheduleId: "sch-9", cancelled: true });
  });

  it("DELETE /schedules/:id takes the id from the path", async () => {
    const cancelSchedule = vi.fn(async () => false);
    const ctx = baseCtx({ cancelSchedule: cancelSchedule as any });
    // Issue #6503 step 8 (G1) — cancel is a control op, so the
    // fixture supplies a caller (no stored row exists for sch-7,
    // so the gate abstains and the route answers its own 404).
    const res = await handleSchedulesRoutes(undefined, undefined, ctx, req("DELETE", "/schedules/sch-7", undefined, { "x-user-login": "trader1" }), urlOf("/schedules/sch-7"), "/schedules/sch-7", "s1");
    // Issue #5891 — nothing is there to delete (no record, alarm
    // cancel false), so the route answers 404 naming the id, never
    // the silent 200 + cancelled:false.
    expect((res as Response).status).toBe(404);
    expect(cancelSchedule).toHaveBeenCalledWith("sch-7");
    expect(await (res as Response).json()).toMatchObject({ error: expect.stringContaining("sch-7") });
    // With no body id and no path id, the original derivation falls back to
    // path.split("/schedules/")[1] - the literal "cancel" - so the 400
    // branch is not reachable through this route's own spellings (quirk
    // of the original code, pinned as-is). The fallback id names
    // nothing, so #5891 answers 404 for it too.
    cancelSchedule.mockClear();
    const noId = await handleSchedulesRoutes(undefined, undefined, ctx, req("POST", "/schedules/cancel", {}, { "x-user-login": "trader1" }), urlOf("/schedules/cancel"), "/schedules/cancel", "s1");
    expect((noId as Response).status).toBe(404);
    expect(cancelSchedule).toHaveBeenCalledWith("cancel");
  });

  it("GET /schedules/:id returns the schedule or a 404", async () => {
    const found = baseCtx({ getScheduleById: vi.fn(async () => ({ id: "sch-3" })) as any });
    const res = await handleSchedulesRoutes(undefined, undefined, found, req("GET", "/schedules/sch-3"), urlOf("/schedules/sch-3"), "/schedules/sch-3", "s1");
    expect((res as Response).status).toBe(200);
    expect(await (res as Response).json()).toEqual({ id: "sch-3" });
    const missing = await handleSchedulesRoutes(undefined, undefined, baseCtx(), req("GET", "/schedules/nope"), urlOf("/schedules/nope"), "/schedules/nope", "s1");
    expect((missing as Response).status).toBe(404);
  });

  it("POST /schedules/create rejects callbacks outside the #111 allow-list", async () => {
    const scheduleEvery = vi.fn();
    const ctx = baseCtx({ scheduleEvery: scheduleEvery as any });
    const res = await handleSchedulesRoutes(undefined, undefined, ctx, req("POST", "/schedules/create", { callback: "executeAsyncJob", scheduleType: "interval", intervalSeconds: 60 }), urlOf("/schedules/create"), "/schedules/create", "s1");
    expect((res as Response).status).toBe(400);
    expect(scheduleEvery).not.toHaveBeenCalled();
  });

  it("POST /schedules/create requires stored E*TRADE tokens for account-scoped callbacks (409)", async () => {
    (getStoredTokens as any).mockResolvedValue(null);
    const scheduleEvery = vi.fn();
    const ctx = baseCtx({
      scheduleEvery: scheduleEvery as any,
      getScreenerExecutionContext: vi.fn(async () => ({ userLogin: "trader1", environment: "live" as const })),
    });
    const res = await handleSchedulesRoutes(undefined, undefined, ctx, // Issue #6482 — a monthly cadence (2,592,000s): the credential
      // preflight these tests pin runs after the floor, so the
      // fixture must pass it first.
      req("POST", "/schedules/create", { callback: "autonomousMarketScreen", scheduleType: "interval", intervalSeconds: 2_592_000, payload: { universe: "NASDAQ100" } }), urlOf("/schedules/create"), "/schedules/create", "s1");
    expect((res as Response).status).toBe(409);
    expect(scheduleEvery).not.toHaveBeenCalled();
  });

  it("POST /schedules/create never touches the SDK at creation, so a throwing SDK cannot fail it (#6482; #111)", async () => {
    // Issue #6482 — creation lands PAUSED and never arms the SDK:
    // the premise of the old 503 pin (the create route arms through
    // scheduleEvery) is gone. A throwing SDK now cannot fail
    // creation at all — the response is the real paused record, and
    // its id is the record's own id, never a fabricated one (#111).
    (getStoredTokens as any).mockResolvedValue({ storedAt: new Date().toISOString(), userLogin: "trader1" });
    const scheduleEvery = vi.fn(async () => { throw new Error("sdk down"); });
    const ctx = baseCtx({
      scheduleEvery: scheduleEvery as any,
      getScreenerExecutionContext: vi.fn(async () => ({ userLogin: "trader1", environment: "live" as const })),
    });
    const res = await handleSchedulesRoutes(undefined, undefined, ctx, req("POST", "/schedules/create", { callback: "autonomousMarketScreen", scheduleType: "interval", intervalSeconds: 2_592_000, payload: { universe: "NASDAQ100" } }), urlOf("/schedules/create"), "/schedules/create", "s1");
    expect((res as Response).status).toBe(200);
    const body = await (res as Response).json();
    expect(body.success).toBe(true);
    expect(body.paused).toBe(true);
    expect(body.schedule.state).toBe("paused");
    expect(typeof body.schedule.id).toBe("string");
    expect(scheduleEvery).not.toHaveBeenCalled();
  });

  it("POST /schedules/create lands a paused record and audits schedule.created (#6482)", async () => {
    (getStoredTokens as any).mockResolvedValue({ storedAt: new Date().toISOString(), userLogin: "trader1" });
    const scheduleEvery = vi.fn(async () => ({ id: "real-sdk-id" }));
    const audit = vi.fn();
    const ctx = baseCtx({
      scheduleEvery: scheduleEvery as any,
      audit: audit as any,
      getScreenerExecutionContext: vi.fn(async () => ({ userLogin: "trader1", environment: "live" as const })),
    });
    const res = await handleSchedulesRoutes(undefined, undefined, ctx, // Issue #6482 — a monthly cadence (2,592,000s): creation lands
      // PAUSED and never arms the SDK, so the SDK is never called
      // and the audited scheduleId is the paused record's id.
      req("POST", "/schedules/create", { callback: "autonomousMarketScreen", scheduleType: "interval", intervalSeconds: 2_592_000, payload: { universe: "NASDAQ100" } }), urlOf("/schedules/create"), "/schedules/create", "s1");
    expect((res as Response).status).toBe(200);
    expect(scheduleEvery).not.toHaveBeenCalled();
    expect(audit).toHaveBeenCalledWith("schedule.created", "orchestrator", expect.objectContaining({ scheduleId: expect.any(String), callback: "autonomousMarketScreen", state: "paused" }));
    const body = await (res as Response).json();
    expect(body.success).toBe(true);
    expect(body.paused).toBe(true);
    expect(body.schedule.state).toBe("paused");
    expect(body.schedule.callback).toBe("autonomousMarketScreen");
    expect(body.schedule.definition.intervalSeconds).toBe(2_592_000);
  });

  it("POST /schedules/create refuses an unbound account-scoped creation (#5100)", async () => {
    (getStoredTokens as any).mockResolvedValue({ storedAt: new Date().toISOString(), userLogin: "trader1" });
    vi.mocked(resolveValidatedExecutionAccountContext).mockResolvedValueOnce({
      ok: false,
      code: "FAILURE_ACCOUNT_BINDING_MISSING",
      error: "No account bound",
      status: 404,
    });
    const scheduleEvery = vi.fn(async () => ({ id: "real-sdk-id" }));
    const ctx = baseCtx({
      scheduleEvery: scheduleEvery as any,
      getScreenerExecutionContext: vi.fn(async () => ({ userLogin: "trader1", environment: "live" as const })),
    });
    const res = await handleSchedulesRoutes(undefined, undefined, ctx, // Issue #6482 — a monthly cadence (2,592,000s): the binding
      // refusal these tests pin runs after the floor, so the fixture
      // must pass it first.
      req("POST", "/schedules/create", { callback: "autonomousMarketScreen", scheduleType: "interval", intervalSeconds: 2_592_000, payload: { universe: "NASDAQ100" } }), urlOf("/schedules/create"), "/schedules/create", "s1");
    expect((res as Response).status).toBe(404);
    const body = await (res as Response).json();
    expect(body.code).toBe("FAILURE_ACCOUNT_BINDING_MISSING");
    expect(scheduleEvery).not.toHaveBeenCalled();
  });

  it("POST /schedules/trigger-screen runs the manual screen with the triggered trigger stamp", async () => {
    const autonomousMarketScreen = vi.fn(async () => undefined);
    const ctx = baseCtx({ autonomousMarketScreen: autonomousMarketScreen as any });
    const res = await handleSchedulesRoutes(undefined, undefined, ctx, req("POST", "/schedules/trigger-screen", { universe: "SP500" }, { "x-user-login": "trader1", "x-environment": "paper" }), urlOf("/schedules/trigger-screen"), "/schedules/trigger-screen", "s1");
    expect((res as Response).status).toBe(200);
    expect(autonomousMarketScreen).toHaveBeenCalledWith({ universe: "SP500", userLogin: "trader1", environment: "paper", trigger: "triggered" });
  });

  it("POST /schedules/trigger-renew requires an authenticated account (401) and otherwise renews", async () => {
    const denied = await handleSchedulesRoutes(undefined, undefined, baseCtx(), req("POST", "/schedules/trigger-renew"), urlOf("/schedules/trigger-renew"), "/schedules/trigger-renew", "s1");
    expect((denied as Response).status).toBe(401);
    const autoRenewETradeTokens = vi.fn(async () => undefined);
    const ctx = baseCtx({ autoRenewETradeTokens: autoRenewETradeTokens as any });
    const res = await handleSchedulesRoutes(undefined, undefined, ctx, req("POST", "/schedules/trigger-renew", undefined, { "x-user-login": "trader1" }), urlOf("/schedules/trigger-renew"), "/schedules/trigger-renew", "s1");
    expect((res as Response).status).toBe(200);
    expect(autoRenewETradeTokens).toHaveBeenCalledWith({ userLogin: "trader1", env: undefined });
  });

  it("POST /schedules/trigger-options-analysis delegates to ScheduledTasksService", async () => {
    const autonomousOptionsAnalysis = vi.fn(async () => ({ success: true, runs: 1 }));
    (ScheduledTasksService as any).mockImplementation(function () { return { autonomousOptionsAnalysis }; });
    const ctx = baseCtx({ getScreenerExecutionContext: vi.fn(async () => ({ userLogin: "trader1", environment: "paper" as const })) });
    const res = await handleSchedulesRoutes(undefined, undefined, ctx, req("POST", "/schedules/trigger-options-analysis", { maxItems: 5 }), urlOf("/schedules/trigger-options-analysis"), "/schedules/trigger-options-analysis", "s1");
    expect((res as Response).status).toBe(200);
    expect(await (res as Response).json()).toEqual({ success: true, runs: 1 });
    expect(autonomousOptionsAnalysis).toHaveBeenCalledWith({ maxItems: 5, userLogin: "trader1", environment: "paper", trigger: "triggered" });
  });

  // #6102: the retention route verifies the live D1 chain and passes the
  // D1 port to the (mocked) retention pass — each test gets a fresh mock.
  const makeD1 = () => {
    const mock = new MockD1Database();
    return { mock, store: new D1AuditEventStore(createD1AuditEventDb(mock as never)) };
  };
  const seedD1Event = async (
    store: D1AuditEventStore,
    id: string,
    type: string,
  ): Promise<void> => {
    await store.create({
      id,
      sessionId: "s1",
      type,
      agent: "orchestrator",
      payload: { jobId: "j1" },
      createdAt: new Date().toISOString(),
    });
  };

  it("POST /schedules/trigger-retention runs the retention pass over the ORM", async () => {
    (runStorageRetention as any).mockReturnValue({ deleted: 4, retentionDays: 90 });
    const sql = new MockSqlStorage();
    const orm = new DatabaseORM(sql);
    const d1 = makeD1();
    const ctx = baseCtx({
      getOrm: (() => orm) as any,
      agentCtx: { storage: { sql } } as any,
      env: { AGENT_DB: d1.mock } as any,
    });
    const res = await handleSchedulesRoutes(undefined, undefined, ctx, req("POST", "/schedules/trigger-retention"), urlOf("/schedules/trigger-retention"), "/schedules/trigger-retention", "s1");
    expect((res as Response).status).toBe(200);
    const body = (await (res as Response).json()) as Record<string, unknown>;
    // #2294: the pass also reports the outcome-feed prune (0 on an empty table).
    expect(body).toMatchObject({ success: true, deleted: 4, retentionDays: 90 });
    expect(typeof body.jobOutcomesPruned).toBe("number");
    expect(runStorageRetention).toHaveBeenCalledWith(orm, expect.objectContaining({
      retentionDays: undefined,
      // #6102: the route passes the D1-bound summary writer and port.
      writeAuditEvent: expect.any(Function),
      auditEvents: expect.anything(),
    }));
  });

  it("POST /schedules/trigger-retention reports a valid chain verification and prunes (#3156, #2437)", async () => {
    (runStorageRetention as any).mockReturnValue({ deleted: 4, retentionDays: 90 });
    const sql = new MockSqlStorage();
    const orm = new DatabaseORM(sql);
    // #6102: the chain under verification is the live D1 table now.
    const d1 = makeD1();
    await seedD1Event(d1.store, "a1", "goal_screen.workflow_submitted");
    await seedD1Event(d1.store, "a2", "goal_screen.run_failed");
    const ctx = baseCtx({
      getOrm: (() => orm) as any,
      agentCtx: { storage: { sql } } as any,
      env: { AGENT_DB: d1.mock } as any,
    });
    const res = await handleSchedulesRoutes(undefined, undefined, ctx, req("POST", "/schedules/trigger-retention"), urlOf("/schedules/trigger-retention"), "/schedules/trigger-retention", "s1");
    expect((res as Response).status).toBe(200);
    const body = (await (res as Response).json()) as Record<string, unknown>;
    expect(body.auditChainPruneSkipped).toBe(false);
    expect(body.auditChainVerification).toMatchObject({ valid: true, alertRecorded: false });
    // #2437: the run persists a checkpoint naming the verified tail.
    expect(body.auditChainVerification).toMatchObject({ windowed: false });
    expect((body.auditChainVerification as Record<string, any>).checkpoint).toMatchObject({
      valid: true,
      rowsChecked: 2,
      tailRowId: 2,
      anchorKind: "genesis",
      chain: "d1",
    });
    expect(runStorageRetention).toHaveBeenCalled();
  });

  it("POST /schedules/trigger-retention SKIPS pruning on a failed chain verification (#3156, #2437)", async () => {
    (runStorageRetention as any).mockReturnValue({ deleted: 4, retentionDays: 90 });
    const sql = new MockSqlStorage();
    const orm = new DatabaseORM(sql);
    // #6102: the chain under verification is the live D1 table now.
    const d1 = makeD1();
    await seedD1Event(d1.store, "a1", "goal_screen.workflow_submitted");
    await seedD1Event(d1.store, "a2", "goal_screen.run_failed");
    // Real sabotage (no mocked verify call): tamper the first row's payload.
    d1.mock.sqlite
      .prepare(`UPDATE mas_events SET payload = ? WHERE id = ?`)
      .run(JSON.stringify({ jobId: "tampered" }), "a1");
    const ctx = baseCtx({
      getOrm: (() => orm) as any,
      agentCtx: { storage: { sql } } as any,
      env: { AGENT_DB: d1.mock } as any,
    });
    const res = await handleSchedulesRoutes(undefined, undefined, ctx, req("POST", "/schedules/trigger-retention"), urlOf("/schedules/trigger-retention"), "/schedules/trigger-retention", "s1");
    expect((res as Response).status).toBe(200);
    const body = (await (res as Response).json()) as Record<string, unknown>;
    // The run completes (sweep/snapshot still report), but the
    // mas_events prune is skipped to preserve tamper evidence.
    expect(body.auditChainPruneSkipped).toBe(true);
    expect(body.auditChainVerification).toMatchObject({
      valid: false,
      brokenIndex: 0,
      alertRecorded: true,
    });
    expect((body.auditChainVerification as Record<string, any>).alertId).toMatch(/^tamper_/);
    expect(runStorageRetention).not.toHaveBeenCalled();
  });

  it("POST /schedules/trigger-retention verifies windowed on the second run (#2437)", async () => {
    (runStorageRetention as any).mockReturnValue({ deleted: 4, retentionDays: 90 });
    const sql = new MockSqlStorage();
    const orm = new DatabaseORM(sql);
    const mkEvent = (id: string, type: string): AuditEvent => ({
      id,
      sessionId: "s1",
      type,
      agent: "orchestrator",
      payload: { jobId: "j1" },
      createdAt: new Date().toISOString(),
    });
    // #6102: the chain under verification is the live D1 table now —
    // the same D1 mock + env must be reused across both runs so the
    // second run sees the first run's checkpoint.
    const d1 = makeD1();
    await seedD1Event(d1.store, "a1", "goal_screen.workflow_submitted");
    await seedD1Event(d1.store, "a2", "goal_screen.run_failed");
    const ctx = baseCtx({
      getOrm: (() => orm) as any,
      agentCtx: { storage: { sql } } as any,
      env: { AGENT_DB: d1.mock } as any,
    });
    const trigger = () =>
      handleSchedulesRoutes(undefined, undefined, ctx, req("POST", "/schedules/trigger-retention"), urlOf("/schedules/trigger-retention"), "/schedules/trigger-retention", "s1");
    const first = (await (await trigger()).json()) as Record<string, any>;
    expect(first.auditChainVerification).toMatchObject({ valid: true, windowed: false });
    await seedD1Event(d1.store, "a3", "followup.schedule_failed");
    const second = (await (await trigger()).json()) as Record<string, any>;
    expect(second.auditChainVerification).toMatchObject({ valid: true, windowed: true, rowsChecked: 1 });
    expect(second.auditChainVerification.checkpoint).toMatchObject({
      tailRowId: 3,
      anchorKind: "checkpoint",
      chain: "d1",
    });
  });

  it("POST /schedules/trigger-iv-collection requires auth (401) and otherwise collects via the service", async () => {
    const denied = await handleSchedulesRoutes(undefined, undefined, baseCtx(), req("POST", "/schedules/trigger-iv-collection", {}), urlOf("/schedules/trigger-iv-collection"), "/schedules/trigger-iv-collection", "s1");
    expect((denied as Response).status).toBe(401);
    const collectDailyIvHistory = vi.fn(async () => ({ success: true, symbols: 3 }));
    (ScheduledTasksService as any).mockImplementation(function () { return { collectDailyIvHistory }; });
    const ctx = baseCtx({ getScreenerExecutionContext: vi.fn(async () => ({ userLogin: "trader1", environment: "live" as const })) });
    const res = await handleSchedulesRoutes(undefined, undefined, ctx, req("POST", "/schedules/trigger-iv-collection", { symbols: ["SPY"] }), urlOf("/schedules/trigger-iv-collection"), "/schedules/trigger-iv-collection", "s1");
    expect((res as Response).status).toBe(200);
    expect(await (res as Response).json()).toEqual({ success: true, symbols: 3 });
    expect(collectDailyIvHistory).toHaveBeenCalledWith({ symbols: ["SPY"], userLogin: "trader1", environment: "live" });
  });
});
