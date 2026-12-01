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

const SESSION_ID = "0d9a6905-1c2b-4e3f-8a5b-000000000001";

describe("#6905 Pre-core.ts D1 reads & /api/schedules Worker execution", () => {
  it("GET /api/schedules and GET /api/ledger/runs do not dispatch to ORCHESTRATOR_AGENT or SCHEDULED_AGENT", async () => {
    const dispatched: string[] = [];
    const { namespace: sessionStoreNs } = makeFakeSessionStore();
    // #6989: sessions live on D1 now — seed the fixed session id there
    // (the DO fake's session rows are never read) and bind AGENT_DB.
    const d1 = new MockD1Database();
    await seedD1Session(d1 as unknown as D1Database, SESSION_ID, { githubLogin: "alice", userLogin: "alice" });

    const doStub = (label: string) => ({
      idFromName: (name: string) => `${label}:${name}`,
      get: (id: string) => ({
        fetch: async (req: Request) => {
          dispatched.push(`${id}:${new URL(req.url).pathname}`);
          return Response.json({ ok: true, runs: [] });
        },
      }),
    });

    const env = {
      AGENT_DB: d1 as unknown as D1Database,
      SESSION_STORE: sessionStoreNs,
      ORCHESTRATOR_AGENT: doStub("ORCH"),
      SCHEDULED_AGENT: doStub("SCHED"),
    } as unknown as Env;

    const req = (path: string) =>
      new Request(`https://app.example.com${path}`, {
        headers: {
          Cookie: `session_id=${SESSION_ID}; csrf_token=csrf-test-token`,
          "X-CSRF-Token": "csrf-test-token",
        },
      });

    const schedRes = await worker.fetch(req("/api/schedules"), env);
    expect([200, 500, 503]).toContain(schedRes.status);

    const ledgerRes = await worker.fetch(req("/api/ledger/runs"), env);
    expect(ledgerRes.status).toBe(200);

    expect(dispatched).toHaveLength(0);
  });
});
