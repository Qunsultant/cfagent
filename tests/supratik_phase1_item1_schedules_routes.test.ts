/**
 * Issue #3121 (SupraTik phase 1, item 1) — the /api/schedules route
 * family mounted on ScheduledAgent.
 *
 * What this pins:
 *  1. The management surface serves from ScheduledAgent.onRequest
 *     (GET /schedules lists the D1-stored rows; GET /schedules/controls
 *     reads the managed controls off this host's mas_settings — the
 *     table onStart/onRequest ensures).
 *  2. onRequest stores the screener execution context from the
 *     request headers on this host's storage (the fallback the
 *     trigger routes read).
 *  3. The execution branches whose data still lives on the
 *     orchestrator delegate unchanged (POST /schedules/trigger-retention
 *     forwards to the shared orchestrator instance; the response returns
 *     verbatim).
 *  4. Item 2 — the callback methods live on this host now: trigger-screen
 *     / trigger-renew / :id/trigger run the real methods, which record
 *     one D1 run row and run the domain execution DIRECTLY, in process,
 *     through the SupraTik seam (`@supra/tik`, mocked here) — no
 *     delegation fetch, no double record, no execute RPC. The RPC mock
 *     stands only for the executions that still ride it (none of the
 *     trigger routes).
 *  5. A non-schedules path falls through to 404.
 *
 * Harness: the chain_firing_scheduled_agent / schedule-3121-3311-webhook
 * pattern — mocked `agents` base, a real ScheduledAgent over an
 * in-memory SQLite SqlStorage + MockD1, SDK schedule methods stubbed
 * on the instance (the mock base has none), and a recording
 * ORCHESTRATOR_AGENT namespace standing in for the shared instance.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("agents", () => ({
  routeAgentRequest: async () => null,
  Agent: class MockAgent {
    ctx: any;
    env: any;
    constructor(ctx: any, env: any) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));
vi.mock("../src/services/scheduledTasks", () => ({
  ScheduledTasksService: vi.fn(),
}));
vi.mock("../src/security/storageRetention", () => ({
  runStorageRetention: vi.fn(),
}));
vi.mock("../src/services/auditTamperAlert", () => ({
  verifyStoredAuditChainAndAlert: vi.fn(() => ({
    valid: true,
    brokenIndex: null,
    reason: null,
    alertRecorded: false,
  })),
  verifyStoredAuditChainAndAlertD1: vi.fn(async () => ({
    valid: true,
    brokenIndex: null,
    reason: null,
    alertRecorded: false,
  })),
}));
vi.mock("../src/security/etradeOAuth", () => ({
  getStoredTokens: vi.fn(),
  isTokenExpiredEt: vi.fn(() => false),
  etradeIdentityFromLogin: vi.fn(async () => ({})),
}));

// Issue #7215 — the SupraTik seam is mocked: the trigger tests pin
// that the routes run the callbacks on this host and dispatch
// directly, not the domain work itself.
const mockAutonomousMarketScreen = vi.hoisted(() => vi.fn());
const mockAutoRenewETradeTokens = vi.hoisted(() => vi.fn());
vi.mock("@supra/tik", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/supra/supratik/index")>();
  return {
    ...actual,
    autonomousMarketScreen: mockAutonomousMarketScreen,
    autoRenewETradeTokens: mockAutoRenewETradeTokens,
  };
});

// Issue #3121 (SupraTik phase 1, item 2) — the binding guard is a
// module the moved methods call; the trigger tests pin the dispatch,
// not the broker validation, so the guard resolves to a fixed
// in-scope tuple by default. A test that pins a refusal overrides it
// with mockResolvedValueOnce.
const mockEnforceScheduleBinding = vi.hoisted(() => vi.fn());
vi.mock("../src/agents/orchestrator/scheduleBindingGuard", () => ({
  enforceScheduleBinding: mockEnforceScheduleBinding,
  outcomeWithBinding: (outcome: any, binding: any) => ({
    ...outcome,
    brokerId: binding.brokerId,
    mode: binding.mode,
    ...(binding.modeSource ? { modeSource: binding.modeSource } : {}),
  }),
}));

import { DatabaseSync } from "node:sqlite";
import { ScheduledAgent } from "../src/agents/scheduled-agent";
import { MockD1Database } from "./mock-d1";
import { createD1UnifiedSchedulePorts } from "../src/data/createUnifiedSchedulePorts";
import {
  createD1JobRunRecordDb,
  D1JobRunRecordStore,
} from "../src/data/d1JobRunRecordAdapter";
import { makeFakeSessionStore } from "./fake-session-store";
import type { UnifiedScheduleRecord } from "../src/data/unifiedSchedulePorts";

/** Minimal exec-only SqlStorage over in-memory SQLite (cf. schedule-3121-3311-webhook.test.ts). */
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

function makeAgentHarness() {
  const store = new Map<string, unknown>();
  const sql = new SqliteTestStorage();
  const ctx = {
    id: "scheduled-default",
    storage: {
      get: async (k: string) => (store.has(k) ? store.get(k) : undefined),
      put: async (k: string, v: unknown) => void store.set(k, v),
      sql,
    },
  };
  const forwarded: Request[] = [];
  // Issue #3121 (SupraTik phase 1, item 2) — the non-recording
  // execution entry point on the shared orchestrator instance: the
  // moved methods RPC here after recording. The default answers a
  // successful execution; a test that pins a failure overrides it.
  const executeScheduleCallback = vi.fn(
    async (_callback: string, _payload?: unknown) => ({
      outcome: { outcome: "success", descriptor: "mocked execution" },
    }),
  );
  const orchestratorNamespace = {
    idFromName: (name: string) => name,
    get: (_id: unknown) => ({
      fetch: async (req: Request) => {
        forwarded.push(req);
        return new Response(JSON.stringify({ ok: true, delegated: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
      executeScheduleCallback,
    }),
  };
  const { namespace: sessionNamespace } = makeFakeSessionStore();
  const d1 = new MockD1Database();
  const env = {
    AGENT_DB: d1,
    ORCHESTRATOR_AGENT: orchestratorNamespace,
    SESSION_STORE: sessionNamespace,
    // Phase 3 (#6550): PDP stays off here — these tests pin the
    // mount + delegation, not PDP.
    IAAA_PDP_ENABLED: "0",
  } as any;
  mockEnforceScheduleBinding.mockResolvedValue({
    ok: true,
    tuple: { broker: "etrade", mode: "paper", accountType: "cash", accountId: "acct-1" },
  });
  mockAutonomousMarketScreen.mockResolvedValue({
    outcome: "success",
    descriptor: "mocked market screen",
  });
  mockAutoRenewETradeTokens.mockResolvedValue(undefined);
  const agent = new ScheduledAgent(ctx as any, env);
  // The mocked Agent base carries no SDK schedule methods; the
  // routes context binds them, so stub them on the instance.
  (agent as any).listSchedules = vi.fn(async () => []);
  (agent as any).cancelSchedule = vi.fn(async () => true);
  (agent as any).getScheduleById = vi.fn(async () => undefined);
  (agent as any).schedule = vi.fn(async () => ({ id: "sched-stub-1" }));
  (agent as any).scheduleEvery = vi.fn(async () => ({ id: "sched-every-stub-1" }));
  return { agent, store, sql, forwarded, executeScheduleCallback, d1 };
}

async function listRunRows(d1: MockD1Database) {
  const store = new D1JobRunRecordStore(createD1JobRunRecordDb(d1 as never));
  return store.listRecent(10);
}

async function plantPausedScreen(d1: MockD1Database, id: string) {
  const store = createD1UnifiedSchedulePorts({ d1: d1 as never }).unifiedSchedules;
  // The 0092 seed lands the 9 built-in goals; they are kind "goal"
  // (not a managed alarm kind), so they never render in the list.
  const now = new Date().toISOString();
  const record: UnifiedScheduleRecord = {
    id,
    kind: "screen",
    state: "paused",
    callback: "autonomousMarketScreen",
    definition: {
      type: "cron",
      callback: "autonomousMarketScreen",
      cron: "5 * * * *",
      payload: { userLogin: "octocat" },
    },
    ownerLogin: "octocat",
    createdAt: now,
    updatedAt: now,
  };
  await store.save(record);
}

async function plantActiveScreen(d1: MockD1Database, id: string) {
  const store = createD1UnifiedSchedulePorts({ d1: d1 as never }).unifiedSchedules;
  const now = new Date().toISOString();
  const record: UnifiedScheduleRecord = {
    id,
    kind: "screen",
    state: "active",
    callback: "autonomousMarketScreen",
    definition: {
      type: "cron",
      callback: "autonomousMarketScreen",
      cron: "5 * * * *",
      payload: { userLogin: "octocat" },
    },
    ownerLogin: "octocat",
    createdAt: now,
    updatedAt: now,
  };
  await store.save(record);
}

const req = (path: string, init?: RequestInit) =>
  new Request(`https://agent.internal${path}`, {
    ...init,
    headers: { "x-user-login": "octocat", ...((init?.headers as Record<string, string>) ?? {}) },
  });

describe("SupraTik phase 1 item 1 — /api/schedules on ScheduledAgent (#3121)", () => {
  it("GET /schedules lists the D1-stored rows from the new host", async () => {
    const { agent, d1 } = makeAgentHarness();
    await plantPausedScreen(d1, "sched-item1-list");
    const res = await agent.onRequest(req("/schedules", { method: "GET" }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      count: number;
      schedules: Array<{ id: string }>;
      creatableCallbacks: string[];
    };
    expect(body.schedules.map((s) => s.id)).toContain("sched-item1-list");
    expect(body.creatableCallbacks).toContain("autonomousMarketScreen");
  });

  it("GET /schedules/controls reads the managed controls off this host's settings table", async () => {
    const { agent } = makeAgentHarness();
    const res = await agent.onRequest(req("/schedules/controls", { method: "GET" }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { canToggle: boolean; firingEnabled?: unknown };
    expect(typeof body.canToggle).toBe("boolean");
    expect(body.firingEnabled).toBeDefined();
  });

  it("onRequest stores the screener execution context from the headers", async () => {
    const { agent, store } = makeAgentHarness();
    const res = await agent.onRequest(req("/schedules", { method: "GET" }));
    expect(res.status).toBe(200);
    expect(store.get("screener:execution-context")).toEqual({ userLogin: "octocat" });
  });

  it("POST /schedules/trigger-retention delegates to the shared orchestrator instance", async () => {
    const { agent, forwarded } = makeAgentHarness();
    const res = await agent.onRequest(
      req("/schedules/trigger-retention", { method: "POST" }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, delegated: true });
    expect(forwarded).toHaveLength(1);
    expect(new URL(forwarded[0].url).pathname).toBe("/schedules/trigger-retention");
    expect(forwarded[0].headers.get("x-user-login")).toBe("octocat");
  });

  it("POST /schedules/:id/trigger runs the callback on this host (item 2) — one record, one direct execution, no delegation", async () => {
    const { agent, forwarded, executeScheduleCallback, d1 } = makeAgentHarness();
    await plantActiveScreen(d1, "sched-item2-trigger");
    // triggerUnifiedSchedule needs the SDK alarm as well as the D1
    // row; the harness stubs getScheduleById to undefined, so arm
    // the planted id for this test.
    (agent as any).getScheduleById = vi.fn(async (id: string) =>
      id === "sched-item2-trigger"
        ? { id, callback: "autonomousMarketScreen", payload: { userLogin: "octocat" } }
        : undefined,
    );
    const res = await agent.onRequest(
      req("/schedules/sched-item2-trigger/trigger", { method: "POST", body: "{}" }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; callback: string };
    expect(body.success).toBe(true);
    expect(body.callback).toBe("autonomousMarketScreen");
    // No /schedules/* delegation: the trigger runs here. (No fetch
    // goes out at all now — the audit post writes D1 directly, the
    // #7215 audit move — which is not a delegation.)
    expect(forwarded.filter((r) => new URL(r.url).pathname.startsWith("/schedules/"))).toHaveLength(0);
    expect(executeScheduleCallback).not.toHaveBeenCalled();
    expect(mockAutonomousMarketScreen).toHaveBeenCalledTimes(1);
    expect(mockAutonomousMarketScreen).toHaveBeenCalledWith(
      undefined,
      undefined,
      expect.anything(),
      expect.objectContaining({ userLogin: "octocat" }),
    );
    const rows = await listRunRows(d1);
    expect(rows).toHaveLength(1);
    expect(rows[0].operation).toBe("autonomousMarketScreen");
    expect(rows[0].outcome).toBe("success");
  });

  it("POST /schedules/trigger-screen runs the real method with the payload login (item 2)", async () => {
    const { agent, forwarded, executeScheduleCallback, d1 } = makeAgentHarness();
    const res = await agent.onRequest(
      req("/schedules/trigger-screen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ universe: "NASDAQ100", maxItems: 10 }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(true);
    expect(forwarded).toHaveLength(0);
    expect(executeScheduleCallback).not.toHaveBeenCalled();
    expect(mockAutonomousMarketScreen).toHaveBeenCalledTimes(1);
    expect(mockAutonomousMarketScreen).toHaveBeenCalledWith(
      undefined,
      undefined,
      expect.anything(),
      expect.objectContaining({ userLogin: "octocat", trigger: "triggered" }),
    );
    const rows = await listRunRows(d1);
    expect(rows).toHaveLength(1);
    expect(rows[0].operation).toBe("autonomousMarketScreen");
    expect(rows[0].outcome).toBe("success");
  });

  it("POST /schedules/trigger-renew runs the real method with the header login (item 2)", async () => {
    const { agent, forwarded, executeScheduleCallback, d1 } = makeAgentHarness();
    const res = await agent.onRequest(
      req("/schedules/trigger-renew", { method: "POST" }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(true);
    expect(forwarded).toHaveLength(0);
    expect(executeScheduleCallback).not.toHaveBeenCalled();
    expect(mockAutoRenewETradeTokens).toHaveBeenCalledTimes(1);
    expect(mockAutoRenewETradeTokens).toHaveBeenCalledWith(
      undefined,
      undefined,
      expect.anything(),
      expect.objectContaining({ userLogin: "octocat" }),
    );
    const rows = await listRunRows(d1);
    expect(rows).toHaveLength(1);
    expect(rows[0].operation).toBe("autoRenewETradeTokens");
    expect(rows[0].outcome).toBe("success");
  });

  it("a trigger without a login records a skipped run and never invents the service login (item 2)", async () => {
    const { agent, forwarded, executeScheduleCallback, d1 } = makeAgentHarness();
    mockEnforceScheduleBinding.mockResolvedValueOnce({
      ok: false,
      code: "FAILURE_ACCOUNT_BINDING_MISSING",
      error: "Schedule payload carries no owner login.",
      resolved: { brokerId: "etrade", mode: "paper" },
    });
    const res = await agent.onRequest(
      new Request("https://agent.internal/schedules/trigger-screen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ universe: "NASDAQ100", maxItems: 10 }),
      }),
    );
    expect(res.status).toBe(200);
    expect(forwarded).toHaveLength(0);
    expect(executeScheduleCallback).not.toHaveBeenCalled();
    const rows = await listRunRows(d1);
    expect(rows).toHaveLength(1);
    expect(rows[0].operation).toBe("autonomousMarketScreen");
    expect(rows[0].outcome).toBe("skipped");
  });

  it("a non-schedules path falls through to 404", async () => {
    const { agent } = makeAgentHarness();
    const res = await agent.onRequest(req("/nope", { method: "GET" }));
    expect(res.status).toBe(404);
  });
});
