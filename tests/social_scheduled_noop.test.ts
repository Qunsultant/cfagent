import { describe, it, expect, vi } from "vitest";

// Same pattern as tests/api_me_internal_user_id.test.ts: src/server.ts
// re-exports agent classes whose real module graph pulls in
// `cloudflare:` protocol imports the node test loader cannot resolve.
vi.mock("@cloudflare/ai-chat", () => {
  return {
    AIChatAgent: class MockAIChatAgent {
      ctx: unknown;
      env: unknown;
      constructor(ctx: unknown, env: unknown) {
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
  return { withX402: (cls: unknown) => cls };
});

import worker from "../src/server";
import { MockD1Database } from "./mock-d1";
import { createMembership } from "@supra/sec/authz/authorization";
import { wiredMembershipStore } from "@supra/sec";

async function fakeEnv(withServiceIdentity = true) {
  const agentFetchCalls: string[] = [];
  const fakeAgent = {
    fetch: async (req: Request) => {
      agentFetchCalls.push(new URL(req.url).pathname);
      return new Response("ok");
    },
  };
  const env = {
    // #8559: no stub namespace bound at all — any stub fetch
    // would throw; agentFetchCalls stays empty by construction.
    SCHEDULED_AGENT: {
      idFromName: () => "default",
      get: () => ({ onCron: async () => undefined, runServiceTriggers: async () => undefined }),
    },
    // #7036: the scheduled gate reads the service membership from
    // D1 via wiredMembershipStore — an unbound AGENT_DB throws
    // (#6989). Bind a mock D1 (no DO is touched).
    AGENT_DB: new MockD1Database(),
    // #1185: the identity-bearing dispatches require the configured
    // service identity; without it they are skipped (fail closed).
    ...(withServiceIdentity ? { SERVICE_USER_LOGIN: "svc-background" } : {}),
  };
  // #2331 slice 2: the */30 tick and its dispatches run only while the
  // service user holds a live platform-tier member binding.
  // #7036: memberships live on D1 now — seed the binding there
  // (the DO fake's membership rows are never read).
  if (withServiceIdentity) {
    const seeded = await createMembership(wiredMembershipStore(env as never), {
        internalUserId: "service:svc-background",
        tenantId: "primary",
        roleBindings: [{ role: "member", scope: "platform", grantedBy: "test" }],
        createdBy: "test",
        nowMs: Date.now(),
    });
    if (!seeded.ok) throw new Error(seeded.error);
  }
  return { env, agentFetchCalls };
}

describe("worker scheduled() social dispatch (Phase 5b slice 1)", () => {
  it("runs the */30 tick with default env without throwing and without extra agent fetches", async () => {
    const { env, agentFetchCalls } = await fakeEnv();
    const waited: Array<Promise<unknown>> = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => void waited.push(p) };
    await worker.scheduled({ cron: "*/30 * * * *" }, env as never, ctx as never);
    await Promise.all(waited);
    // The established dispatches ride this tick: research,
    // reflection, strategy-weight adjustment, and (issue #1169
    // S4-4) the weekly corpus sync — plus the ScheduledAgent
    // onCron call (mocked here). Social posting adds no dispatch
    // of its own since Phase 5b slice 1 retired the parallel
    // social tick: posting is a ScheduledAgent goal evaluated
    // inside onCron, not a server.ts block.
    // Issue #3527 (S4): the weekly reports index-backfill sweep
    // rides this tick on its own dispatch (unbundled from the
    // corpus sync, which it used to ride as a leg) — the set
    // grows by exactly that one path; the invariant (no social
    // dispatch, no unlisted fetch) is unchanged.
    // Issue #3121 S5: the tick records its own dispatch — one
    // ledger-row POST to the record route joins the pinned set;
    // the invariant (no social dispatch, no unlisted fetch) is
    // unchanged.
    // #8559: every rider/record leg dispatches in the Worker
    // (direct doors, D1 record, named corpus blocker) — the
    // stub namespace is never fetched.
    expect(agentFetchCalls).toEqual([]);
  });

  it("skips the identity-bearing dispatches when no service identity is configured (#1185)", async () => {
    const { env, agentFetchCalls } = await fakeEnv(false);
    const waited: Array<Promise<unknown>> = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => void waited.push(p) };
    await worker.scheduled({ cron: "*/30 * * * *" }, env as never, ctx as never);
    await Promise.all(waited);
    // Fail closed: with no configured service identity, the tick and
    // the dispatches are skipped (#2331 slice 2 gates the tick too) —
    // no dispatch carries a fabricated identity, and nothing throws.
    // #8559: the record leg writes D1 direct and is refused
    // (logged) with no service identity — no stub fetch at all.
    expect(agentFetchCalls).toEqual([]);
  });

  it("runs no social work on crons other than */30", async () => {
    const { env, agentFetchCalls } = await fakeEnv();
    const waited: Array<Promise<unknown>> = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => void waited.push(p) };
    // An unrelated cron hits neither the */30 branch (where onCron
    // runs) nor any dispatch: no agent fetches at all.
    await worker.scheduled({ cron: "0 5 * * *" }, env as never, ctx as never);
    await Promise.all(waited);
    expect(agentFetchCalls).toEqual([]);
  });
});
