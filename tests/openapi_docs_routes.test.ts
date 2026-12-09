import { describe, it, expect, afterEach, vi } from "vitest";
import { makeFakeSessionStore } from "./fake-session-store";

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
 * #1024 Phase 1 — OpenAPI + Scalar docs routes (#6801: Swagger retired).
 * Provisional gating (the docs-exposure design decision is still open):
 * BOTH routes require an authenticated session — unauthenticated → 401.
 * This is the safe spike default, not the final design decision.
 */
const NOW = Date.now();
const SESSION = "0d9a3120-1c2b-4e3f-8a5b-312000000009";

async function makeEnv() {
  const { namespace } = makeFakeSessionStore();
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
    SESSION_STORE: namespace,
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

describe("GET /openapi.json (spike)", () => {
  it("unauthenticated → 401", async () => {
    const res = await worker.fetch(req("/openapi.json"), await makeEnv());
    expect(res.status).toBe(401);
  });

  it("authenticated → 200 with the generated spec as JSON", async () => {
    const res = await worker.fetch(req("/openapi.json", { cookie: SESSION }), await makeEnv());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    const body = (await res.json()) as Record<string, unknown>;
    expect(typeof body.openapi).toBe("string");
    expect((body.paths as Record<string, unknown>)["/api/me"]).toBeDefined();
  });

  it("non-GET → 405 for an authenticated session", async () => {
    const res = await worker.fetch(req("/openapi.json", { method: "POST", cookie: SESSION }), await makeEnv());
    expect(res.status).toBe(405);
  });
});

describe("GET /api/docs (Scalar, issue #6801 — Swagger retired)", () => {
  it("unauthenticated → 401", async () => {
    const res = await worker.fetch(req("/api/docs"), await makeEnv());
    expect(res.status).toBe(401);
  });

  it("authenticated → 200 HTML serving Scalar listing the platform surface", async () => {
    const res = await worker.fetch(req("/api/docs", { cookie: SESSION }), await makeEnv());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    const html = await res.text();
    expect(html).toContain("createApiReference");
    expect(html).toContain("<title>ai-search-agent API</title>");
    // Platform surface, not just the hunt: the pilot, a stock route,
    // and the hunt's routes are all in the embedded document.
    for (const p of ["/api/me", "/api/market-data/screen", "/api/opportunity-hunt/run"]) {
      expect(html).toContain(p);
    }
    expect(html.toLowerCase()).not.toContain("swagger");
  });

  it("non-GET → 405 for an authenticated session", async () => {
    const res = await worker.fetch(req("/api/docs", { method: "POST", cookie: SESSION }), await makeEnv());
    expect(res.status).toBe(405);
  });
});
