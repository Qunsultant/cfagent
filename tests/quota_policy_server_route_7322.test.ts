// @vitest-environment node
/**
 * Issue #7322 §17.3 — the quota-policy route through the production
 * server path (worker.fetch), with REAL auth (no workerApiDispatch
 * mock — the direct-handler file covers the mocked-auth contract).
 * Proves the route is registered in core.ts and answers through the
 * /api prefix stripping, and that the write path stores through the
 * same D1 settings store the gate reads.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

import worker from "../src/server";
import type { Env } from "../src/types";
import { makeFakeSessionStore } from "./fake-session-store";
import { MockD1Database as SharedMockD1 } from "./mock-d1";
import { seedD1Session } from "./d1-session-seed";

const PATH = "/api/trading/settings/quota-policy";
const SESSION_ID = "0d9a6853-1c2b-4e3f-8a5b-000000000002";

async function createServerEnv(): Promise<Env> {
  const doNamespace = {
    idFromName: (name: string) => ({ name }),
    get: () => ({
      fetch: async () => Response.json({ ok: true }),
    }),
  };
  const { namespace: sessionStoreNs } = makeFakeSessionStore();
  const sessionD1 = new SharedMockD1();
  await seedD1Session(sessionD1 as unknown as D1Database, SESSION_ID, {
    githubLogin: "alice",
    userLogin: "alice",
  });
  return {
    SESSION_STORE: sessionStoreNs,
    ORCHESTRATOR_AGENT: doNamespace,
    AGENT_DB: sessionD1,
    SERVICE_API_TOKEN: "service-token-test",
    SERVICE_API_TOKEN_USER: "alice",
  } as unknown as Env;
}

function authedReq(path: string, method = "GET", body?: unknown): Request {
  return new Request(`https://app.example.com${path}`, {
    method,
    headers: {
      Cookie: `session_id=${SESSION_ID}; csrf_token=csrf-test-token`,
      "X-CSRF-Token": "csrf-test-token",
      "Content-Type": "application/json",
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe("Issue #7322 — quota-policy route through worker.fetch (§17.3)", () => {
  it("GET /api/trading/settings/quota-policy answers 200 with defaults", async () => {
    const env = await createServerEnv();
    const res = await worker.fetch(authedReq(PATH), env);
    expect(res.status).toBe(200);
    const json = (await res.json()) as any;
    expect(json.defaults["quota.daily"]).toBe("10");
    expect(json.settings).toEqual({});
  });

  it("POST through worker.fetch stores a key the next GET returns (write/read round-trip)", async () => {
    const env = await createServerEnv();
    const post = await worker.fetch(
      authedReq(PATH, "POST", { settings: { "quota.daily": "25" } }),
      env,
    );
    expect(post.status).toBe(200);
    const get = await worker.fetch(authedReq(PATH), env);
    expect(((await get.json()) as any).settings["quota.daily"]).toBe("25");
  });

  it("unauthenticated worker.fetch fails closed with 401", async () => {
    const env = await createServerEnv();
    const res = await worker.fetch(new Request(`https://app.example.com${PATH}`), env);
    expect(res.status).toBe(401);
  });
});
