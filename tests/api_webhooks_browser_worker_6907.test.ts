import { describe, expect, it, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

import worker from "../src/server";
import type { Env } from "../src/types";
import { MockD1Database } from "./mock-d1";
import { seedD1Session } from "./d1-session-seed";

const SESSION_ID = "0d9a6907-1c2b-4e3f-8a5b-000000000001";

describe("#6907 Inbound email & browser transaction-snap run in Worker with zero DO dispatch", () => {
  it("POST /api/trading/email/inbound and POST /api/browser/transaction-snap never dispatch to ORCHESTRATOR_AGENT", async () => {
    const dispatched: string[] = [];
    const d1 = new MockD1Database();
    await seedD1Session(d1 as unknown as D1Database, SESSION_ID, {
      githubLogin: "alice",
      userLogin: "alice",
    });

    const env = {
      AGENT_DB: d1 as unknown as D1Database,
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

    const headers = {
      Cookie: `session_id=${SESSION_ID}; csrf_token=csrf-test-token`,
      "X-CSRF-Token": "csrf-test-token",
      "Content-Type": "application/json",
    };

    const emailRes = await worker.fetch(
      new Request("https://app.example.com/api/trading/email/inbound", {
        method: "POST",
        headers,
        body: JSON.stringify({ subject: "quote AAPL" }),
      }),
      env,
    );
    expect([200, 400, 500, 501, 503]).toContain(emailRes.status);

    const snapRes = await worker.fetch(
      new Request("https://app.example.com/api/browser/transaction-snap", {
        method: "POST",
        headers,
        body: JSON.stringify({ transaction: { symbol: "AAPL" } }),
      }),
      env,
    );
    expect([200, 400, 500, 503]).toContain(snapRes.status);

    expect(dispatched).toHaveLength(0);
  });
});
