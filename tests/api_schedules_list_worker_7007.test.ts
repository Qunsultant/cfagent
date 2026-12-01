/**
 * Issue #7007 — the Schedules list fails live with
 * "e.listSchedules is not a function": the Worker schedules handler
 * called handleSchedulesRoutes with { env, audit } cast `as never`,
 * so the list path called ctx.listSchedules() on a stub that has no
 * SDK schedule methods.
 *
 * Pins: GET /api/schedules through the Worker handler returns 200
 * with the stored schedules (D1 unified store), GET
 * /api/schedules/:id returns the stored detail, and neither
 * dispatches to a Durable Object. The #6905 test only pinned "no
 * DO dispatch" and accepted a 500 — that is the hole this test
 * closes: a 500 is a failure here, not an acceptable status.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));
// Local node_modules is stale (installed 2026-10-25) and lacks the
// hunt-stack packages; the hunt routes are never exercised here, so
// they are stubbed the same way the agent SDK is stubbed above.
// CI installs fresh and exercises the real modules.
vi.mock("chanfana", () => {
  const app = {
    fetch: async () => new Response("not found", { status: 404 }),
    post: () => {},
    get: () => {},
    route: () => {},
    use: () => {},
    on: () => {},
    all: () => {},
    schema: { paths: {}, components: { schemas: {} } },
  };
  return {
    fromHono: () => app,
    MultiException: class MockMultiException extends Error {},
    OpenAPIRoute: class MockOpenAPIRoute {},
  };
});
vi.mock("@scalar/hono-api-reference", () => ({
  Scalar: () => async () => new Response("ok"),
}));

import worker from "../src/server";
import type { Env } from "../src/types";
import { makeFakeSessionStore } from "./fake-session-store";
import { MockD1Database } from "./mock-d1";
import { seedD1Session } from "./d1-session-seed";
import { createD1UnifiedSchedulePorts } from "../src/data/createUnifiedSchedulePorts";
import type { UnifiedScheduleRecord } from "../src/data/unifiedSchedulePorts";

const SESSION_ID = "0d9a7007-1c2b-4e3f-8a5b-000000000001";
const NOW = "2026-12-01T10:00:00.000Z";

function screenRecord(id: string, state: "paused" | "active"): UnifiedScheduleRecord {
  return {
    id,
    kind: "screen",
    state,
    callback: "autonomousMarketScreen",
    definition: {
      type: "interval",
      intervalSeconds: 2_592_000,
      callback: "autonomousMarketScreen",
      payload: { universe: "SP500", userLogin: "alice" },
    },
    ownerLogin: "alice",
    provenance: { origin: "user", createdBy: "alice", reason: "7007-fixture", createdAt: NOW },
    alarmId: null,
    pausedAt: state === "paused" ? NOW : null,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

describe("#7007 Schedules list through the Worker handler", () => {
  let d1: MockD1Database;
  let env: Env;
  let dispatched: string[];

  beforeEach(async () => {
    d1 = new MockD1Database();
    const { namespace: sessionStoreNs } = makeFakeSessionStore();
    // #6989: sessions live on D1 now — seed the fixed session id there
    // (the DO fake's session rows are never read) and bind AGENT_DB.
    await seedD1Session(d1 as unknown as D1Database, SESSION_ID, {
      githubLogin: "alice",
      userLogin: "alice",
    });
    dispatched = [];
    const doStub = (label: string) => ({
      idFromName: (name: string) => `${label}:${name}`,
      get: (id: string) => ({
        fetch: async (req: Request) => {
          dispatched.push(`${id}:${new URL(req.url).pathname}`);
          return Response.json({ ok: true, runs: [] });
        },
      }),
    });
    env = {
      SESSION_STORE: sessionStoreNs,
      AGENT_DB: d1,
      ORCHESTRATOR_AGENT: doStub("ORCH"),
      SCHEDULED_AGENT: doStub("SCHED"),
    } as unknown as Env;

    const store = createD1UnifiedSchedulePorts({ d1: d1 as never }).unifiedSchedules;
    await store.save(screenRecord("screen-paused-7007", "paused"));
    await store.save(screenRecord("screen-active-7007", "active"));
    // Clear the migration-seeded goal rows (else exact counts break).
    for (const goal of await store.listByKind("goal")) {
      await store.remove(goal.id);
    }
  });

  const authedReq = (path: string) =>
    new Request(`https://app.example.com${path}`, {
      headers: {
        Cookie: `session_id=${SESSION_ID}; csrf_token=csrf-test-token`,
        "X-CSRF-Token": "csrf-test-token",
      },
    });

  it("GET /api/schedules returns 200 with the stored schedules and zero DO dispatch", async () => {
    const res = await worker.fetch(authedReq("/api/schedules"), env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      count: number;
      schedules: Array<{ id: string; state?: string }>;
    };
    const ids = body.schedules.map((s) => s.id);
    expect(ids).toContain("screen-paused-7007");
    expect(ids).toContain("screen-active-7007");
    expect(body.count).toBe(body.schedules.length);
    expect(dispatched).toHaveLength(0);
  });

  it("GET /api/schedules/:id returns 200 with the stored detail and zero DO dispatch", async () => {
    const res = await worker.fetch(authedReq("/api/schedules/screen-paused-7007"), env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { id: string };
    expect(body.id).toBe("screen-paused-7007");
    expect(dispatched).toHaveLength(0);
  });

  it("GET /api/schedules/:id for an unknown id returns 404, not 500", async () => {
    const res = await worker.fetch(authedReq("/api/schedules/no-such-schedule"), env);
    expect(res.status).toBe(404);
    expect(dispatched).toHaveLength(0);
  });
});

/**
 * The factory's named gaps, pinned directly: live-alarm operations
 * and DO storage fail closed with a named error — never a cryptic
 * "X is not a function", and never a silent store-only write.
 */
describe("#7007 Worker schedules context — fail-closed gaps", () => {
  it("arming/cancellation/callback execution reject with the named host error", async () => {
    const { createWorkerSchedulesRouteContext } = await import(
      "../src/server/routes/workerSchedulesContext"
    );
    const d1 = new MockD1Database();
    const ctx = createWorkerSchedulesRouteContext({
      env: { AGENT_DB: d1 } as unknown as Env,
      userLogin: "alice",
      audit: () => {},
    });
    await expect(ctx.cancelSchedule("x")).rejects.toThrow(/live agent host/);
    await expect(ctx.schedule(new Date(), "autonomousMarketScreen")).rejects.toThrow(
      /live agent host/,
    );
    await expect(ctx.scheduleEvery(2_592_000, "autonomousMarketScreen")).rejects.toThrow(
      /live agent host/,
    );
    await expect(ctx.runScheduleCallback("autonomousMarketScreen", {})).rejects.toThrow(
      /live agent host/,
    );
    await expect(ctx.autonomousMarketScreen()).rejects.toThrow(/live agent host/);
    await expect(ctx.autoRenewETradeTokens()).rejects.toThrow(/live agent host/);
  });

  it("agentCtx access throws the named error instead of reading DO storage", async () => {
    const { createWorkerSchedulesRouteContext } = await import(
      "../src/server/routes/workerSchedulesContext"
    );
    const d1 = new MockD1Database();
    const ctx = createWorkerSchedulesRouteContext({
      env: { AGENT_DB: d1 } as unknown as Env,
      userLogin: "alice",
      audit: () => {},
    });
    expect(() => (ctx.agentCtx as unknown as { storage: unknown }).storage).toThrow(
      /not available in the Worker schedules handler/,
    );
  });

  it("listSchedules/getScheduleById read the stored rows", async () => {
    const { createWorkerSchedulesRouteContext } = await import(
      "../src/server/routes/workerSchedulesContext"
    );
    const d1 = new MockD1Database();
    const store = createD1UnifiedSchedulePorts({ d1: d1 as never }).unifiedSchedules;
    await store.save(screenRecord("screen-paused-7007", "paused"));
    const ctx = createWorkerSchedulesRouteContext({
      env: { AGENT_DB: d1 } as unknown as Env,
      userLogin: "alice",
      audit: () => {},
    });
    const listed = await ctx.listSchedules();
    expect(listed.map((s) => s.id)).toContain("screen-paused-7007");
    expect((await ctx.getScheduleById("screen-paused-7007"))?.id).toBe("screen-paused-7007");
    expect(await ctx.getScheduleById("no-such-schedule")).toBeUndefined();
  });
});
