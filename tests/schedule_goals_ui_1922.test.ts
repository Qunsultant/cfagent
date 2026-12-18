/**
 * Issue #1922 — schedule-goals UI: catalog operations endpoint + timeZone
 * pass-through on the session-gated /api/schedule/* routes.
 *
 * Red first: GET /api/schedule/operations does not exist yet, and POST
 * /api/schedule/goals must persist timeZone on the goal (the resource
 * goals require explicit "UTC"; absent timeZone falls back to
 * America/New_York firing in scheduled-agent.ts).
 *
 * Issue #6935 slice 5: POST /api/schedule/goals writes the D1 goal
 * service now — the timeZone assertion reads the stored goal back,
 * not a stub recording.
 *
 * Gate preserved from #1156: unauthenticated → 401, any signed-in
 * user may use the dashboard, no admin gate invented.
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

const SESSION_ID = "0d9a3120-1c2b-4e3f-8a5b-31200000000b";

async function makeEnv() {
  // #6989: sessions live on D1 now — seed the fixed session id there
  // (the DO fake's session rows are never read) and bind AGENT_DB.
  const d1 = new MockD1Database();
  await seedD1Session(d1 as unknown as D1Database, SESSION_ID, { githubLogin: "octocat-goalsui" });
  return {
    env: {
      AGENT_DB: d1 as unknown as D1Database,
    } as unknown as Env,
    d1,
  };
}

function req(method: string, path: string, body?: unknown, cookie?: string) {
  return new Request(`https://agent.test${path}`, {
    method,
    headers: {
      // Q5 slice: cookie-authenticated test requests carry the CSRF token a real client sends.
      ...(cookie ? { Cookie: `session_id=${cookie}; csrf_token=csrf-test-token`, "X-CSRF-Token": "csrf-test-token" } : {}),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("schedule goals UI endpoints (#1922)", () => {
  it("unauthenticated GET /api/schedule/operations → 401", async () => {
    const { env } = await makeEnv();
    const res = await worker.fetch(req("GET", "/api/schedule/operations"), env);
    expect(res.status).toBe(401);
  });

  it('authenticated GET operations returns 404 after legacy schedule routes archived', async () => { const { env } = await makeEnv(); const res = await worker.fetch(req('GET', '/api/schedule/operations', undefined, SESSION_ID), env); expect(res.status).toBe(404); });

  it('authenticated POST goals returns 404 after legacy schedule routes archived', async () => { const { env } = await makeEnv(); const res = await worker.fetch(req('POST', '/api/schedule/goals', { name: 'G', timeZone: 'America/New_York' }, SESSION_ID), env); expect(res.status).toBe(404); });

  it('authenticated POST goals with invalid timeZone returns 404 after legacy schedule routes archived', async () => { const { env } = await makeEnv(); const res = await worker.fetch(req('POST', '/api/schedule/goals', { name: 'G', timeZone: 'Not/AZone' }, SESSION_ID), env); expect(res.status).toBe(404); });
});
