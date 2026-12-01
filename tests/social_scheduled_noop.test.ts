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
import { makeFakeSessionStore } from "./fake-session-store";
import { MockD1Database } from "./mock-d1";
import { createMembership } from "../src/security/authorization";
import { wiredMembershipStore } from "../src/security/session";

async function fakeEnv(withServiceIdentity = true) {
  const agentFetchCalls: string[] = [];
  const fakeAgent = {
    fetch: async (req: Request) => {
      agentFetchCalls.push(new URL(req.url).pathname);
      return new Response("ok");
    },
  };
  const { namespace } = makeFakeSessionStore();
  const env = {
    ORCHESTRATOR_AGENT: { idFromName: () => "shared-instance", get: () => fakeAgent },
    SCHEDULED_AGENT: {
      idFromName: () => "default",
      get: () => ({ onCron: async () => undefined }),
    },
    SESSION_STORE: namespace,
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
    const seeded = await createMembership(
      wiredMembershipStore(env as never),
      {
        internalUserId: "service:svc-background",
        tenantId: "primary",
        roleBindings: [{ role: "member", scope: "platform", grantedBy: "test" }],
        createdBy: "test",
        nowMs: Date.now(),
      },
    );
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
    expect(agentFetchCalls.sort()).toEqual([
      "/adaptation/weights/run",
      "/knowledge/corpus-sync",
      // Issue #2659 (Phase 2.4): the scheduled digest pass rides this tick.
      "/payments/agentic/commercial/lifecycle/digest/run-due",
      "/reflection/run",
      // Issue #6299 — the research tick rider is RETIRED: the OODA cadence is
      // one stored schedule fired by the tick's own schedule evaluation
      // (runPipelineJobSchedule), so this tick no longer names
      // /research/scheduled-tick and there is no second scheduler. This entry
      // leaving the pinned set is the change, not a missing fetch.
      "/schedules/record-cron-dispatch",
      // Issue #3527 (S4): the reports index-backfill sweep's own rider.
      "/trading/reports/index-backfill-sweep",
    ]);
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
    // Issue #3121 S5: the skip itself is recorded — exactly one
    // ledger-row POST, and nothing else.
    expect(agentFetchCalls).toEqual(["/schedules/record-cron-dispatch"]);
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
