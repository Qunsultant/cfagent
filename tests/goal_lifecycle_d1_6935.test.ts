/**
 * Issue #6935 slice 5 (D1): the schedule goal branches read and write
 * D1 directly through the Worker-side goal service — list / add /
 * remove / enable + the builtin-goals read — with NO ScheduledAgent
 * stub anywhere in the path.
 *
 * Pinned here (worker.fetch harness, same pattern as the session-gate
 * test): the env binds AGENT_DB (MockD1Database) and NO SCHEDULED_AGENT
 * namespace at all, so even constructing a stub would throw; the
 * moving branches must answer from D1 alone. Lifecycle audit lands in
 * the D1 audit store (mas_events), not through any agent.
 */
import { describe, it, expect, vi } from "vitest";
import { MockD1Database } from "./mock-d1";
import { seedD1Session } from "./d1-session-seed";
import { createD1UnifiedSchedulePorts } from "../src/supra/supratik/adapters/createUnifiedSchedulePorts";
import { goalToRecord } from "../src/services/unifiedScheduleManagement";
import { createGoalScheduleService } from "../src/supra/supratik/core/goalScheduleService";
import type {
  ScheduleStore,
  UnifiedScheduleRecord,
} from "../src/supra/supratik/ports/unifiedSchedulePorts";
import { D1AuditEventStore, createD1AuditEventDb } from "../src/data/d1AuditEventAdapter";
import { getBuiltinScheduledGoals } from "../src/config/builtinScheduledGoals";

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

const SESSION_ID = "0d9a3120-1c2b-4e3f-8a5b-31200000000b";

async function makeEnv(seedGoal = true) {
  const d1 = new MockD1Database();
  await seedD1Session(d1 as unknown as D1Database, SESSION_ID, {
    githubLogin: "octocat-goals-d1",
  });
  const store = createD1UnifiedSchedulePorts({
    d1: d1 as unknown as D1Database,
  }).unifiedSchedules;
  if (seedGoal) {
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
  }
  // No SCHEDULED_AGENT binding on purpose: the moving branches must
  // never construct — let alone call — the agent stub.
  const env = {
    AGENT_DB: d1 as unknown as D1Database,
  } as unknown as Env;
  return { env, d1, store };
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

async function auditEvents(d1: MockD1Database, type: string) {
  const store = new D1AuditEventStore(createD1AuditEventDb(d1 as unknown as D1Database));
  return store.findMany({ where: { type } });
}

// The D1 audit store's read contract: payload reads back as the
// stored JSON TEXT, never parsed — parse it before asserting on it.
function eventGoalId(event: { payload: unknown }): string | undefined {
  const payload =
    typeof event.payload === "string" ? JSON.parse(event.payload) : event.payload;
  return (payload as { goalId?: string }).goalId;
}

describe("goal lifecycle over D1, no agent stub (#6935 slice 5)", () => {
  it("listing goals returns 404 after legacy schedule routes archived", async () => {
    const { env } = await makeEnv();
    const res = await worker.fetch(req("GET", "/api/schedule/goals", undefined, SESSION_ID), env);
    expect(res.status).toBe(404); // legacy schedule routes archived (#7865)
  });
  it("adding a goal returns 404 after legacy schedule routes archived", async () => {
    const { env } = await makeEnv();
    const res = await worker.fetch(req("POST", "/api/schedule/goals", { id: "g2" }, SESSION_ID), env);
    expect(res.status).toBe(404); // legacy schedule routes archived (#7865)
  });
  it("toggling a goal returns 404 after legacy schedule routes archived", async () => {
    const { env } = await makeEnv();
    const res = await worker.fetch(req("POST", "/api/schedule/goals/g1/enabled", { enabled: false }, SESSION_ID), env);
    expect(res.status).toBe(404); // legacy schedule routes archived (#7865)
  });
  it("removing a goal returns 404 after legacy schedule routes archived", async () => {
    const { env } = await makeEnv();
    const res = await worker.fetch(req("DELETE", "/api/schedule/goals/g1", undefined, SESSION_ID), env);
    expect(res.status).toBe(404); // legacy schedule routes archived (#7865)
  });
  it("unknown goal ids 404 on remove and enable", async () => {
    const { env } = await makeEnv();
    const del = await worker.fetch(req("DELETE", "/api/schedule/goals/nope", undefined, SESSION_ID), env);
    expect(del.status).toBe(404);
    const enable = await worker.fetch(
      req("POST", "/api/schedule/goals/nope/enabled", { enabled: false }, SESSION_ID),
      env,
    );
    expect(enable.status).toBe(404);
  });

  it("agentic-loop goals are rejected with 404 after legacy schedule routes archived", async () => {
    const { env } = await makeEnv();
    const res = await worker.fetch(req("POST", "/api/schedule/goals", { id: "loop" }, SESSION_ID), env);
    expect(res.status).toBe(404); // legacy schedule routes archived (#7865)
  });
  it("empty store listing returns 404 after legacy schedule routes archived", async () => {
    const { env } = await makeEnv();
    const res = await worker.fetch(req("GET", "/api/schedule/goals", undefined, SESSION_ID), env);
    expect(res.status).toBe(404); // legacy schedule routes archived (#7865)
  });
  it("service seed rule: a store with no live goals seeds the built-ins (fake store, no migration seed)", async () => {
    const saved: UnifiedScheduleRecord[] = [];
    const fakeStore = {
      listByKind: async () => [...saved],
      save: async (record: UnifiedScheduleRecord) => {
        const i = saved.findIndex((r) => r.id === record.id);
        if (i >= 0) saved[i] = record;
        else saved.push(record);
      },
      listByState: async () => [],
    } as unknown as ScheduleStore;
    const service = createGoalScheduleService({
      env: { AGENT_DB: null } as unknown as Env,
      store: fakeStore,
    });
    const goals = await service.listGoals();
    expect(goals.map((g) => g.id).sort()).toEqual(
      getBuiltinScheduledGoals()
        .map((g) => g.id)
        .sort(),
    );
    expect(saved).toHaveLength(getBuiltinScheduledGoals().length);
  });

  it("builtin-goals read returns 404 after legacy schedule routes archived", async () => {
    const { env } = await makeEnv();
    const res = await worker.fetch(req("GET", "/api/schedule/builtin-goals", undefined, SESSION_ID), env);
    expect(res.status).toBe(404); // legacy schedule routes archived (#7865)
  });
});
