import { describe, expect, it, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));
import worker from "../src/server";
import type { Env } from "../src/types";

function createTestEnv(): { env: Env; forwarded: string[] } {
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

  const env = {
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
      Authorization: "Bearer test-token-6882",
      "Content-Type": "application/json",
    },
  });
}

describe("Worker Payments / AgenticPayments / Premium API routes (#6882)", () => {
  it("rejects unauthenticated requests before DO forwarding", async () => {
    const { env, forwarded } = createTestEnv();
    const res = await worker.fetch(new Request("https://app.example.com/api/payments/gateways"), env);
    expect(res.status).toBe(401);
    expect(forwarded).toHaveLength(0);
  });

  it("handles GET /api/payments/gateways and GET /api/payments/agentic/wallet in Worker with zero DO forwards", async () => {
    const { env, forwarded } = createTestEnv();

    const gwRes = await worker.fetch(authedReq("/api/payments/gateways"), env);
    expect(gwRes.status).toBe(200);
    const gwBody = (await gwRes.json()) as { userDid: string };
    expect(typeof gwBody.userDid).toBe("string");

    const walletRes = await worker.fetch(authedReq("/api/payments/agentic/wallet"), env);
    expect(walletRes.status).toBe(200);

    expect(forwarded).toHaveLength(0);
  });
});
