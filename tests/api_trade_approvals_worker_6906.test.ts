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

const SESSION_ID = "0d9a6906-1c2b-4e3f-8a5b-000000000001";

describe("#6906 Trade approval routes execute in Worker with zero DO dispatch", () => {
  it("GET /api/trading/email/approve and GET /trade/approve never dispatch to ORCHESTRATOR_AGENT", async () => {
    const redirectSpy = vi
      .spyOn(Response, "redirect")
      .mockImplementation((targetUrl: any, status?: any) => {
        const s = typeof status === "number" ? status : 302;
        return new Response(null, { status: s, headers: { Location: String(targetUrl) } });
      });

    try {
      const dispatched: string[] = [];
      const { namespace: sessionStoreNs } = makeFakeSessionStore();
      // #6989: sessions live on D1 now — seed the fixed session id there
      // (the DO fake's session rows are never read) and bind AGENT_DB.
      const d1 = new MockD1Database();
      await seedD1Session(d1 as unknown as D1Database, SESSION_ID, { githubLogin: "alice", userLogin: "alice" });

      const env = {
        AGENT_DB: d1 as unknown as D1Database,
        SESSION_STORE: sessionStoreNs,
        ORCHESTRATOR_AGENT: {
          idFromName: (name: string) => name,
          get: (id: string) => ({
            fetch: async (req: Request) => {
              dispatched.push(`${id}:${new URL(req.url).pathname}`);
              return Response.json({ ok: true });
            },
          }),
        },
      } as unknown as Env;

      const emailRes = await worker.fetch(
        new Request("https://app.example.com/api/trading/email/approve?token=invalid-token"),
        env,
      );
      expect(emailRes.status).toBe(200);

      const approveRes = await worker.fetch(
        new Request("https://app.example.com/trade/approve?orderId=ord_test_1", {
          headers: {
            Cookie: `session_id=${SESSION_ID}; csrf_token=csrf-test-token`,
            "X-CSRF-Token": "csrf-test-token",
          },
        }),
        env,
      );
      expect(approveRes.status).toBe(302);
      expect(dispatched).toHaveLength(0);
    } finally {
      redirectSpy.mockRestore();
    }
  });
});
