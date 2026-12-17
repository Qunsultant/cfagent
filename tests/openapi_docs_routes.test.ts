import { describe, it, expect, afterEach, vi } from "vitest";

// Same worker-fetch harness pattern as tests/iaaa_admin_overview_route.test.ts.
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

/**
 * #7706 — legacy /openapi.json + /api/docs retired outright (no bridge,
 * no redirect, no alias). The designated surface is
 * /api/v2/openapi.json + Scalar /api/v2/docs (supravia-SW-8).
 * Retired paths answer a clean 404 with or without a session.
 */
const NOW = Date.now();
const SESSION = "0d9a3120-1c2b-4e3f-8a5b-312000000009";

async function makeEnv() {
  // #6989: sessions live on D1 now — seed the fixed session id there
  // (the DO fake's session rows are never read) and bind AGENT_DB.
  const d1 = new MockD1Database();
  await seedD1Session(d1 as unknown as D1Database, SESSION, {
    githubLogin: "spike-user",
    githubName: "Spike User",
    githubAvatar: "",
    createdAt: NOW,
    internalUserId: "33333333-3333-4333-8333-333333333333",
    providerIssuer: "https://github.com",
    providerSubject: "12345",
    authTimeMs: NOW,
    lastActivityMs: NOW,
    sessionVersion: 1,
  });
  const env: any = {
    AGENT_DB: d1 as unknown as D1Database,
    ORCHESTRATOR_AGENT: {
      idFromName: (name: string) => name,
      get: () => ({ fetch: async () => Response.json({ ok: true }) }),
    },
    APP_NAME: "Test Agent",
    APP_BASE_URL: "https://agent.test",
    IAAA_WIRING_ENABLED: "1",
    IAAA_ENABLED_PROVIDERS: "github",
  };
  return env as Env;
}

const req = (path: string, opts: { method?: string; cookie?: string } = {}) =>
  new Request(`https://agent.openaimp.com${path}`, {
    method: opts.method || "GET",
    // Issue #7387: model a real same-origin browser — Origin +
    // Sec-Fetch-Site on mutations, no token header (retired).
    headers: opts.cookie
      ? {
          Cookie: `session_id=${opts.cookie}`,
          Origin: "https://agent.openaimp.com",
          "Sec-Fetch-Site": "same-origin",
        }
      : {},
  });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("legacy docs surfaces retired (#7706)", () => {
  it("GET /openapi.json → 404 unauthenticated", async () => {
    const res = await worker.fetch(req("/openapi.json"), await makeEnv());
    expect(res.status).toBe(404);
  });

  it("GET /openapi.json → 404 authenticated (no spec served)", async () => {
    const res = await worker.fetch(req("/openapi.json", { cookie: SESSION }), await makeEnv());
    expect(res.status).toBe(404);
  });

  it("GET /api/docs → 404 unauthenticated", async () => {
    const res = await worker.fetch(req("/api/docs"), await makeEnv());
    expect(res.status).toBe(404);
  });

  it("GET /api/docs → 404 authenticated (no Scalar served)", async () => {
    const res = await worker.fetch(req("/api/docs", { cookie: SESSION }), await makeEnv());
    expect(res.status).toBe(404);
  });
});
