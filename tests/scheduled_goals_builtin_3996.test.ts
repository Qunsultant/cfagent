/**
 * Issue #3996 — built-in scheduled goals read endpoint:
 * GET /api/schedule/builtin-goals returns the canonical
 * built-in goals config definitions from the server (single source
 * of truth — the client must not carry a second copy of the values).
 *
 * Red first: the endpoint does not exist yet.
 *
 * Gate preserved from #1156/#1922: unauthenticated → 401, any
 * signed-in user may read, no admin gate invented.
 */
import { describe, it, expect, vi } from "vitest";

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
import { MockD1Database } from "./mock-d1";
import { seedD1Session } from "./d1-session-seed";

const SESSION_ID = "0d9a3120-1c2b-4e3f-8a5b-31200000000c";

async function makeEnv() {
  // #6989: sessions live on D1 now — seed the fixed session id there
  // (the DO fake's session rows are never read) and bind AGENT_DB.
  const d1 = new MockD1Database();
  await seedD1Session(d1 as unknown as D1Database, SESSION_ID, { githubLogin: "octocat-builtin" });
  const agent = {
    listGoals: async () => [],
    getTickHistory: async () => [],
    addGoal: async (goal: Record<string, unknown>) => goal,
    removeGoal: async () => false,
    setGoalEnabled: async () => false,
    triggerGoal: async () => ({}),
  };
  return {
    env: {
      AGENT_DB: d1 as unknown as D1Database,
      SCHEDULED_AGENT: {
        idFromName: (name: string) => name,
        get: () => agent,
      },
    } as unknown as Env,
  };
}

function req(method: string, path: string, body?: unknown, cookie?: string) {
  return new Request(`https://agent.test${path}`, {
    method,
    headers: {
      ...(cookie ? { Cookie: `session_id=${cookie}; csrf_token=csrf-test-token`, "X-CSRF-Token": "csrf-test-token" } : {}),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("built-in scheduled goals endpoint (#3996)", () => {
  it("unauthenticated GET /api/schedule/builtin-goals → 401", async () => {
    const { env } = await makeEnv();
    const res = await worker.fetch(req("GET", "/api/schedule/builtin-goals"), env);
    expect(res.status).toBe(401);
  });

  it("authenticated GET returns 404 after legacy schedule routes archived (#7865)", async () => {
    const { env } = await makeEnv();
    const res = await worker.fetch(req("GET", "/api/schedule/builtin-goals", undefined, SESSION_ID), env);
    expect(res.status).toBe(404);
  });
});
