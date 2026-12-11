/**
 * Issue #6935 slice 5 (D2): the deterministic options endpoints —
 * catalog GET + config GET — are served Worker-side through
 * handleEtradeOptionsRoutes, with NO OrchestratorAgent forward in the
 * path. Config POST and the other options legs (llm-ideas, compare,
 * recommend, strategies, screen, unified) still forward to the agent
 * entry: config POST because the runtime overrides live in the agent
 * isolate with the screening engines, the rest because their DO state
 * has no D1 home yet (§6.1 fallback / §6.2).
 *
 * Pinned here (worker.fetch harness, same pattern as the session-gate
 * test): the env binds AGENT_DB (MockD1Database) and NO
 * ORCHESTRATOR_AGENT namespace at all for the Worker-served GETs, so
 * any forward would throw; the forwarding legs are pinned with a
 * recording fake agent stub instead.
 */
import { describe, it, expect, vi } from "vitest";
import { makeFakeSessionStore } from "./fake-session-store";
import { MockD1Database } from "./mock-d1";
import { seedD1Session } from "./d1-session-seed";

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

const SESSION_ID = "0d9a3120-1c2b-4e3f-8a5b-31200000000c";

async function makeEnv() {
  const { namespace: sessionStoreNs } = makeFakeSessionStore();
  const d1 = new MockD1Database();
  await seedD1Session(d1 as unknown as D1Database, SESSION_ID, {
    githubLogin: "octocat-options-d1",
  });
  // No ORCHESTRATOR_AGENT binding on purpose: the Worker-served GETs
  // must never reach the forward.
  const env = {
    AGENT_DB: d1 as unknown as D1Database,
    SESSION_STORE: sessionStoreNs,
  } as unknown as Env;
  return env;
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

// A recording fake agent namespace: dispatch resolves idFromName ->
// get -> stub.fetch. Records every forwarded request so the test can
// prove a leg still forwards instead of being Worker-served.
function makeForwardingEnv() {
  const seen: { url: string; method: string }[] = [];
  return {
    seen,
    namespace: {
      idFromName: (name: string) => name,
      get: () => ({
        fetch: async (request: Request) => {
          seen.push({ url: request.url, method: request.method });
          return new Response(JSON.stringify({ ok: true, forwarded: true }), {
            headers: { "Content-Type": "application/json" },
          });
        },
      }),
    },
  };
}

describe("deterministic options endpoints, Worker-side (#6935 slice 5)", () => {
  it("catalog GET (api spelling) returns the registered catalog with no agent stub", async () => {
    const env = await makeEnv();
    const load = await worker.fetch(
      req("POST", "/api/catalog/definitions/load", { kind: "options", activate: true }, SESSION_ID),
      env,
    );
    expect(load.status).toBe(200);
    const res = await worker.fetch(req("GET", "/api/trading/options/catalog", undefined, SESSION_ID), env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; strategies: unknown[] };
    expect(body.success).toBe(true);
    expect(Array.isArray(body.strategies)).toBe(true);
    expect(body.strategies.length).toBeGreaterThan(0);
  });

  it("catalog GET (bare spelling) returns the same catalogue", async () => {
    const env = await makeEnv();
    const load = await worker.fetch(
      req("POST", "/api/catalog/definitions/load", { kind: "options", activate: true }, SESSION_ID),
      env,
    );
    expect(load.status).toBe(200);
    const res = await worker.fetch(req("GET", "/trading/options/catalog", undefined, SESSION_ID), env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; strategies: unknown[] };
    expect(body.success).toBe(true);
    expect(body.strategies.length).toBeGreaterThan(0);
  });

  it("config GET (api spelling) reads with no agent stub, environment resolves paper", async () => {
    const env = await makeEnv();
    const res = await worker.fetch(req("GET", "/api/trading/options/config", undefined, SESSION_ID), env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; environment: string; config: Record<string, unknown> };
    expect(body.success).toBe(true);
    // Worker-side resolution has no broker-env key in the D1 MCP
    // store, so it always resolves "paper" today (display-only edge:
    // a persisted-"live" user still sees "paper" here).
    expect(body.environment).toBe("paper");
    expect(body.config).toBeTruthy();
    expect(typeof body.config).toBe("object");
  });

  it("config GET (bare spelling) returns the same config", async () => {
    const env = await makeEnv();
    const res = await worker.fetch(req("GET", "/trading/options/config", undefined, SESSION_ID), env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; environment: string };
    expect(body.success).toBe(true);
    expect(body.environment).toBe("paper");
  });

  it("unauthenticated catalog/config GETs → 401", async () => {
    const env = await makeEnv();
    for (const path of ["/api/trading/options/catalog", "/api/trading/options/config"]) {
      const res = await worker.fetch(req("GET", path), env);
      expect(res.status, path).toBe(401);
    }
  });

  it("config POST still forwards to the agent entry (runtime overrides live in the agent isolate)", async () => {
    const base = await makeEnv();
    const { seen, namespace } = makeForwardingEnv();
    const env = { ...base, ORCHESTRATOR_AGENT: namespace } as unknown as Env;
    const res = await worker.fetch(
      req("POST", "/api/trading/options/config", { set: { screener: { maxCandidates: 5 } } }, SESSION_ID),
      env,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { forwarded?: boolean };
    expect(body.forwarded).toBe(true);
    expect(seen).toHaveLength(1);
    // The forward strips /api before dispatching to the agent entry.
    expect(seen[0].url).toContain("/trading/options/config");
  });

  it("llm-ideas is NOT Worker-served: it still forwards to the agent entry", async () => {
    const base = await makeEnv();
    const { seen, namespace } = makeForwardingEnv();
    const env = { ...base, ORCHESTRATOR_AGENT: namespace } as unknown as Env;
    const res = await worker.fetch(req("GET", "/api/trading/options/llm-ideas", undefined, SESSION_ID), env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { forwarded?: boolean };
    expect(body.forwarded).toBe(true);
    expect(seen).toHaveLength(1);
    // The forward strips /api before dispatching to the agent entry.
    expect(seen[0].url).toContain("/trading/options/llm-ideas");
  });
});
