/**
 * Issue #1156: /api/schedule/* dashboard routes are session-gated.
 *
 * Pinned here (worker.fetch harness, same pattern as the social brief
 * routes): every /api/schedule/* route returns 401 unauthenticated,
 * and authenticated calls behave exactly as before (list, add, ticks,
 * enabled, trigger, delete). Any signed-in user may use the dashboard;
 * no admin gate is invented here, matching the brief/approval routes.
 */
import { describe, it, expect, vi } from "vitest";
import { makeFakeSessionStore } from "./fake-session-store";
import { MockD1Database } from "./mock-d1";
import { seedD1Session } from "./d1-session-seed";
import { createD1UnifiedSchedulePorts } from "../src/data/createUnifiedSchedulePorts";
import { createD1ScheduleTickHistoryAdapter } from "../src/data/d1ScheduleTickHistoryAdapter";
import { goalToRecord } from "../src/services/unifiedScheduleManagement";

vi.mock("@cloudflare/ai-chat", () => {
  return {
    AIChatAgent: class MockAIChatAgent {
      ctx: any;
      env: any;
      constructor(ctx: any, env: any) {
        this.ctx = ctx;
        this.env = env;
      }
    },
  };
});
vi.mock("agents", () => {
  return { routeAgentRequest: async () => null, Agent: class MockAgent {} };
});
vi.mock("agents/mcp", () => {
  return { McpAgent: class MockMcpAgent {} };
});
vi.mock("agents/x402", () => {
  return { withX402: (cls: any) => cls };
});

import worker from "../src/server";
import type { Env } from "../src/types";

const SESSION_ID = "0d9a3120-1c2b-4e3f-8a5b-31200000000a";

async function makeEnv() {
  const { namespace: sessionStoreNs } = makeFakeSessionStore();
  // #6989: sessions live on D1 now — seed the fixed session id there
  // (the DO fake's session rows are never read) and bind AGENT_DB.
  const d1 = new MockD1Database();
  await seedD1Session(d1 as unknown as D1Database, SESSION_ID, {
    githubLogin: "octocat-schedule",
  });
  // Issue #6935 slice 5 — the goal branches read D1 now, not the
  // ScheduledAgent stub: seed the one live goal row here (the seed
  // rule plants built-ins only when NO live goal exists, so one
  // seeded row keeps GET goals at length 1). The fake agent below
  // serves only the staying branch (trigger); ticks read D1 now.
  // Issue #7320 slice 2 — tick history lives in D1
  // (`schedule_tick_history`); seed the one tick through the D1
  // adapter — D1 starts empty, no rows are copied from the DO.
  await createD1ScheduleTickHistoryAdapter({ d1: d1 as unknown as D1Database }).recordTick({
    timestamp: "t0",
    goalsEvaluated: 1,
    jobsCreated: 0,
    jobsSkipped: 0,
    errors: [],
  });
  const store = createD1UnifiedSchedulePorts({
    d1: d1 as unknown as D1Database,
  }).unifiedSchedules;
  await store.save(
    goalToRecord({
      id: "g1",
      name: "Goal One",
      cron: "0 9 * * 1-5",
      operation: "social.publish",
      budgetCents: 1,
      enabled: true,
    }),
  );
  const goals: Record<string, unknown>[] = [
    { id: "g1", name: "Goal One", cron: "0 9 * * 1-5", operation: "social.publish", budgetCents: 1, enabled: true },
  ];
  const agent = {
    listGoals: async () => goals,
    getTickHistory: async (limit?: number) => [{ timestamp: "t0", limit: limit ?? 20 }],
    addGoal: async (goal: Record<string, unknown>) => {
      goals.push(goal);
      return goal;
    },
    removeGoal: async (id: string) => {
      const idx = goals.findIndex((g) => (g as { id: string }).id === id);
      if (idx < 0) return false;
      goals.splice(idx, 1);
      return true;
    },
    setGoalEnabled: async (id: string, enabled: boolean) => {
      const goal = goals.find((g) => (g as { id: string }).id === id) as
        | { enabled: boolean }
        | undefined;
      if (!goal) return false;
      goal.enabled = enabled;
      return true;
    },
    triggerGoal: async (id: string) => ({ goalId: id, fired: true }),
  };
  return {
    AGENT_DB: d1 as unknown as D1Database,
    SESSION_STORE: sessionStoreNs,
    SCHEDULED_AGENT: {
      idFromName: (name: string) => name,
      get: () => agent,
    },
  } as unknown as Env;
}

function req(method: string, path: string, body?: unknown, cookie?: string) {
  return new Request(`https://agent.test${path}`, {
    method,
    headers: {
      // Issue #7387: model a real same-origin browser — Origin +
      // Sec-Fetch-Site on mutations, no token header (retired).
      ...(cookie
        ? { Cookie: `session_id=${cookie}`, Origin: "https://agent.openaimp.com", "Sec-Fetch-Site": "same-origin" }
        : {}),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("schedule dashboard routes session gate (#1156)", () => {
  it("unauthenticated calls to every route → 401", async () => {
    const env = await makeEnv();
    const cases: [string, string, unknown?][] = [
      ["GET", "/api/schedule/goals"],
      ["POST", "/api/schedule/goals", { id: "g2", name: "G2", cron: "0 9 * * *", operation: "social.publish", budgetCents: 1 }],
      ["GET", "/api/schedule/ticks"],
      ["POST", "/api/schedule/goals/g1/enabled", { enabled: false }],
      ["POST", "/api/schedule/goals/g1/trigger"],
      ["DELETE", "/api/schedule/goals/g1"],
    ];
    for (const [method, path, body] of cases) {
      const res = await worker.fetch(req(method, path, body), env);
      expect(res.status, `${method} ${path}`).toBe(401);
    }
  });

  it("authenticated GET goals lists goals from D1", async () => {
    const res = await worker.fetch(req("GET", "/api/schedule/goals", undefined, SESSION_ID), await makeEnv());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; goals: { id: string }[] };
    expect(body.ok).toBe(true);
    // Issue #6935 slice 5 — the route reads D1 now, not the fake
    // agent: the store carries migration 0092's built-in-goal seed,
    // so the list is the 7 built-ins plus the seeded user goal.
    expect(body.goals).toHaveLength(8);
    expect(body.goals.map((g) => g.id)).toContain("g1");
  });

  it("authenticated POST goals adds a goal, unchanged", async () => {
    const env = await makeEnv();
    const res = await worker.fetch(
      req("POST", "/api/schedule/goals", { id: "g2", name: "G2", cron: "0 9 * * *", operation: "social.publish", budgetCents: 1 }, SESSION_ID),
      env,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; goal: { id: string } };
    expect(body.ok).toBe(true);
    expect(body.goal.id).toBe("g2");
  });

  it("authenticated GET ticks returns history, unchanged", async () => {
    const res = await worker.fetch(req("GET", "/api/schedule/ticks", undefined, SESSION_ID), await makeEnv());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; ticks: unknown[] };
    expect(body.ok).toBe(true);
    expect(body.ticks).toHaveLength(1);
  });

  it("authenticated enabled/trigger/delete behave unchanged", async () => {
    const env = await makeEnv();
    const enabled = await worker.fetch(
      req("POST", "/api/schedule/goals/g1/enabled", { enabled: false }, SESSION_ID),
      env,
    );
    expect(enabled.status).toBe(200);
    expect(await enabled.json()).toEqual({ ok: true });
    const triggered = await worker.fetch(
      req("POST", "/api/schedule/goals/g1/trigger", undefined, SESSION_ID),
      env,
    );
    expect(triggered.status).toBe(200);
    expect(await triggered.json()).toEqual({ ok: true, tick: { goalId: "g1", fired: true } });
    const deleted = await worker.fetch(
      req("DELETE", "/api/schedule/goals/g1", undefined, SESSION_ID),
      env,
    );
    expect(deleted.status).toBe(200);
    expect(await deleted.json()).toEqual({ ok: true });
    const missing = await worker.fetch(
      req("POST", "/api/schedule/goals/nope/enabled", { enabled: true }, SESSION_ID),
      env,
    );
    expect(missing.status).toBe(404);
  });
});
