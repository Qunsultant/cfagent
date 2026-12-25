import { describe, it, expect, vi } from "vitest";
import { MockD1Database } from "./mock-d1";
import { seedD1Session } from "./d1-session-seed";

// src/server.ts re-exports the agent classes, whose real module graph
// pulls in `cloudflare:` protocol imports the node test loader cannot
// resolve. Mock the agent SDK entry points with plain stand-ins (same
// pattern as tests/browser_snapshot_auth.test.ts); routeAgentRequest returns
// null so the worker's own route dispatch runs.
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

/**
 * Issue #312 / #8480 — POST /api/chat inherits the sibling /api route
 * posture: requireAuth at the Worker edge (401 without a session),
 * then the direct Worker turn (D1 transcript keyed by login). It must
 * not be queued as an async job (immediate sync) and must not
 * dispatch to a Durable Object.
 */
const LOGIN = "octocat-312";
const SESSION_ID = "0d9a3120-1c2b-4e3f-8a5b-312000000001";

async function makeEnv() {
  // #6989: sessions live on D1 now — seed the fixed session id there
  // and bind AGENT_DB. #8480: no ORCHESTRATOR_AGENT fake — chat runs
  // in the Worker; a DO dispatch would throw on the missing binding.
  const d1 = new MockD1Database();
  await seedD1Session(d1 as unknown as D1Database, SESSION_ID, {
    githubLogin: LOGIN,
    userLogin: LOGIN,
  });
  const env: any = { AGENT_DB: d1 as unknown as D1Database };
  return { env: env as Env, d1 };
}

const req = (
  path: string,
  opts: { method?: string; cookie?: string; headers?: Record<string, string>; body?: unknown } = {},
) =>
  new Request(`https://agent.test${path}`, {
    method: opts.method || "GET",
    headers: {
      // Q5 slice: cookie-authenticated test requests carry the CSRF token a real client sends.
      ...(opts.cookie ? { Cookie: `session_id=${opts.cookie}; csrf_token=csrf-test-token`, "X-CSRF-Token": "csrf-test-token" } : {}),
      ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(opts.headers || {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });

const CHAT_BODY = { messages: [{ role: "user", content: "Hello AI Assistant" }] };

describe("POST /api/chat auth + Worker turn (#312, #8480)", () => {
  it("unauthenticated → 401", async () => {
    const { env } = await makeEnv();
    const res = await worker.fetch(req("/api/chat", { method: "POST", body: CHAT_BODY }), env);
    expect(res.status).toBe(401);
  });

  it("unknown session → 401", async () => {
    const { env } = await makeEnv();
    const res = await worker.fetch(
      req("/api/chat", { method: "POST", cookie: "nope", body: CHAT_BODY }),
      env,
    );
    expect(res.status).toBe(401);
  });

  it("authenticated → Worker turn answers JSON, transcript keyed by login, no DO", async () => {
    const { env, d1 } = await makeEnv();
    const res = await worker.fetch(
      req("/api/chat", { method: "POST", cookie: SESSION_ID, body: CHAT_BODY }),
      env,
    );
    expect(res.status).toBe(200);
    const json: any = await res.json();
    // No AI binding / tenant timeout in the harness: the turn maps
    // to the degraded fallback JSON, exactly as the DO route did.
    expect(typeof json.reply).toBe("string");
    expect(json.streaming).toBe(false);
    const rows = d1.sqlite
      .prepare("SELECT DISTINCT session_id FROM mas_messages")
      .all() as Array<{ session_id: string }>;
    expect(rows.map((r) => r.session_id)).toContain(LOGIN);
  });

  it("GET /api/chat/history requires auth and returns the transcript", async () => {
    const { env } = await makeEnv();
    const unauth = await worker.fetch(req("/api/chat/history"), env);
    expect(unauth.status).toBe(401);
    const res = await worker.fetch(
      req("/api/chat/history", { cookie: SESSION_ID }),
      env,
    );
    expect(res.status).toBe(200);
    const json: any = await res.json();
    expect(Array.isArray(json.messages)).toBe(true);
  });
});
