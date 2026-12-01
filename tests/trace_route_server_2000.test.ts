/**
 * Phase 5 Slice 3 (issue #2000) — server wiring for the trace
 * surfacing route. Proves the /api/traces block in server.ts
 * actually dispatches (a fallthrough would answer differently):
 * unauthenticated → 401, authenticated + malformed traceId → 400.
 * The 200 path (AGENT_DB bound) is covered by the pure handler +
 * reader tests in trace_route_2000.test.ts — as is the 503 branch
 * (the reader reporting the store unbound, trace_route_2000.test.ts:87).
 *
 * #6989: the "authenticated + AGENT_DB unbound → 503" case this
 * file used to pin is unreachable via HTTP now — sessions live on
 * D1, so requireAuth throws the AGENT_DB config error before the
 * route's 503 branch is reached, and the worker surfaces it as
 * 500. The redefined test below pins that 500 instead.
 */
import { describe, it, expect, vi } from "vitest";
import { makeFakeSessionStore } from "./fake-session-store";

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

const SESSION_ID = "0d9a3120-1c2b-4e3f-8a5b-312000000003";
const TRACE_ID = "a".repeat(32);

async function makeEnv() {
  const { namespace: sessionStoreNs } = makeFakeSessionStore();
  // #6989: the session authenticates from D1 — the DO fake's
  // session rows are never read. The DO namespace stays bound:
  // memberships still live there (their slice follows).
  const d1 = new MockD1Database();
  await seedD1Session(d1, SESSION_ID, {
    githubLogin: "octocat-trace",
    githubName: "Octocat",
  });
  return { AGENT_DB: d1, SESSION_STORE: sessionStoreNs } as unknown as Env;
}

function makeUnboundEnv() {
  const { namespace: sessionStoreNs } = makeFakeSessionStore();
  return { SESSION_STORE: sessionStoreNs } as unknown as Env;
}

const req = (traceId: string | null, cookie?: string) =>
  new Request(
    `https://agent.test/api/traces${traceId === null ? "" : `?traceId=${traceId}`}`,
    { headers: cookie ? { Cookie: `session_id=${cookie}` } : {} },
  );

describe("GET /api/traces server wiring (slice 3)", () => {
  it("unauthenticated → 401", async () => {
    const res = await worker.fetch(req(TRACE_ID), await makeEnv());
    expect(res.status).toBe(401);
  });

  it("authenticated + AGENT_DB unbound → 500 (auth cannot complete, #6989)", async () => {
    // #6989: sessions live on D1, so an authenticated request with
    // AGENT_DB unbound throws the config error inside requireAuth
    // before the route's own 503 branch (readTrace null) is ever
    // reached; the worker surfaces the throw as 500. The 503
    // branch itself is covered at handler level
    // (trace_route_2000.test.ts: "503 when the reader reports the
    // store unbound"). A fallthrough would answer 404, not 500,
    // so this still proves the block dispatches.
    const res = await worker.fetch(req(TRACE_ID, SESSION_ID), makeUnboundEnv());
    expect(res.status).toBe(500);
  });

  it("authenticated + malformed traceId → 400", async () => {
    const res = await worker.fetch(req("not-a-trace-id", SESSION_ID), await makeEnv());
    expect(res.status).toBe(400);
  });

  it("authenticated + missing traceId → 400", async () => {
    const res = await worker.fetch(req(null, SESSION_ID), await makeEnv());
    expect(res.status).toBe(400);
  });
});
