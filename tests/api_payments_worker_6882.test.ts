import { describe, expect, it, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));
import worker from "../src/server";
import type { Env } from "../src/types";
import { makeFakeSessionStore } from "./fake-session-store";
import { MockD1Database } from "./mock-d1";
import { seedD1Session } from "./d1-session-seed";
const SESSION_ID = "0d9a6853-1c2b-4e3f-8a5b-000000000001";

async function createTestEnv(): Promise<{ env: Env; forwarded: string[] }> {
  const forwarded: string[] = [];
  const doNamespace = {
    idFromName: (name: string) => ({ name }),
    get: () => ({
      fetch: async (req: Request) => {
        forwarded.push(new URL(req.url).pathname);
        return Response.json({ ok: true });
      },
    }),
  };

  const { namespace: sessionStoreNs } = makeFakeSessionStore();
  // #6989: sessions live on D1 now — seed the fixed session id there
  // (the DO fake's session rows are never read) and bind AGENT_DB.
  const d1 = new MockD1Database();
  await seedD1Session(d1 as unknown as D1Database, SESSION_ID, { githubLogin: "alice", userLogin: "alice" });
  const env = {
    AGENT_DB: d1 as unknown as D1Database,
    SESSION_STORE: sessionStoreNs,
    ORCHESTRATOR_AGENT: doNamespace,
    SERVICE_API_TOKEN: "test-token-6882",
    SERVICE_API_TOKEN_USER: "alice",
  } as unknown as Env;

  return { env, forwarded };
}

function authedReq(path: string, method = "GET"): Request {
  return new Request(`https://app.example.com${path}`, {
    method,
    headers: {
      Cookie: `session_id=${SESSION_ID}; csrf_token=csrf-test-token`,
      "X-CSRF-Token": "csrf-test-token",
      "Content-Type": "application/json",
    },
  });
}

describe("Worker Payments / AgenticPayments / Premium API routes (#6882)", () => {
  it("rejects unauthenticated requests before DO forwarding", async () => {
    const { env, forwarded } = await createTestEnv();
    const res = await worker.fetch(new Request("https://app.example.com/api/payments/gateways"), env);
    expect(res.status).toBe(401);
    expect(forwarded).toHaveLength(0);
  });

  it("handles GET /api/payments/gateways and GET /api/payments/agentic/wallet in Worker with zero DO forwards", async () => {
    const { env, forwarded } = await createTestEnv();

    const gwRes = await worker.fetch(authedReq("/api/payments/gateways"), env);
    expect(gwRes.status).toBe(200);
    const gwBody = (await gwRes.json()) as { userDid: string };
    expect(typeof gwBody.userDid).toBe("string");

    const walletRes = await worker.fetch(authedReq("/api/payments/agentic/wallet"), env);
    expect(walletRes.status).toBe(200);

    expect(forwarded).toHaveLength(0);
  });
});
