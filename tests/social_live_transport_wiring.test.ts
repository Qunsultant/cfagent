/**
 * #1250 — production executor wiring for the live transport.
 *
 * Pinned here:
 * - onCron with NO injected transport resolves the fetch transport,
 *   so a live publish in production reaches a platform endpoint
 *   (stubbed global fetch here; no real network, placeholder token);
 * - an injected transport still wins over fetch (test paths keep
 *   their fakes; production never receives a fake);
 * - live without a token errors and never falls back to dry-run or
 *   fetch; posting disabled never touches fetch;
 * - the manual triggerGoal path (the real-post test path) resolves
 *   the fetch transport too, since triggerGoal calls onCron with no
 *   overrides.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("agents", () => ({
  routeAgentRequest: async () => null,
  Agent: class MockAgent {
    ctx: any;
    env: any;
    constructor(ctx: any, env: any) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));

vi.mock("../src/orchestrate", () => ({
  OPERATION_CATALOG: [
    { agent: "search", binding: "ORCHESTRATOR_AGENT", operations: ["search.query"], blurb: "" },
    { agent: "social", binding: "SCHEDULED_AGENT", operations: ["social.publish"], blurb: "" },
  ],
  createJob: vi.fn(async (_env: any, req: any) => ({ jobId: "job_1", ...req, status: "pending" })),
}));

import { ScheduledAgent } from "../src/agents/scheduled-agent";
import { createSocialBriefStoreFromEnv, createSocialStoresFromEnv } from "../src/supra/suprapub/adapters/d1SocialAdapter";
import { createMemoryDryRunSink } from "@supra/pub";
import { MockD1Database } from "./mock-d1";
import { makeLedgerStub } from "./ledger-stub";
import { createD1UnifiedSchedulePorts } from "../src/supra/supratik/adapters/createUnifiedSchedulePorts";
import { goalToRecord } from "../src/services/unifiedScheduleManagement";

// Monday 2026-10-26 09:00 EDT = 13:00Z.
const MON_0900 = "2026-10-26T13:00:00Z";
const PLACEHOLDER_TOKEN = "test-placeholder-token";

function socialGoal(overrides: Record<string, unknown> = {}) {
  return {
    id: "daily-social-post",
    name: "Daily social post",
    cron: "0 9 * * 1-5",
    timeZone: "America/New_York",
    operation: "social.publish",
    budgetCents: 1,
    enabled: true,
    ...overrides,
  };
}

// #6503 — the "goals" KV key is dead: goals live in the D1 unified
// store only (fail-closed without AGENT_DB). Fixtures plant via D1.
function makeCtx() {
  const store = new Map<string, unknown>();
  return {
    storage: {
      get: async (k: string) => (store.has(k) ? store.get(k) : undefined),
      put: async (k: string, v: unknown) => void store.set(k, v),
    },
  };
}

function makePayments() {
  return { budgetCheck: async () => ({ allowed: true }) };
}

function makeEnv(d1: MockD1Database, extra: Record<string, unknown> = {}) {
  return {
    // #6503 — goals live in the D1 unified store only (fail-closed
    // without AGENT_DB); the agent never reads the "goals" KV key.
    AGENT_DB: d1,
    ORCHESTRATOR_AGENT: makeLedgerStub().namespace,
    PAYMENTS_AGENT: { idFromName: () => "payments-default", get: () => makePayments() },
    SOCIAL_POSTING_ENABLED: "1",
    SOCIAL_LIVE_PUBLISHING: "1",
    SOCIAL_AUTONOMOUS_CHANNELS: "threads",
    THREADS_ACCESS_TOKEN: PLACEHOLDER_TOKEN,
    ...extra,
  } as any;
}

/** Plant the enabled social goal into `mockD1`, sweeping the seeds. */
async function plantSocialGoal(mockD1: MockD1Database) {
  const store = createD1UnifiedSchedulePorts({ d1: mockD1 as never }).unifiedSchedules;
  await store.save(goalToRecord(socialGoal()));
  // The first store op lazily ensures the schema, and migration
  // 0092's goals seed lands the 9 built-ins — with daily-social-post
  // PAUSED (config enabled: false). The fixture enables it; the other
  // eight are swept so the tick sees ONLY the enabled social goal
  // (same pattern as the #6503 G3 goals-tick file).
  for (const row of await store.listByKind("goal")) {
    if (row.id !== "daily-social-post") await store.remove(row.id);
  }
}

/** One agent over a fresh D1 with the enabled social goal planted. */
async function socialAgent(d1: MockD1Database) {
  const env = makeEnv(d1);
  await plantSocialGoal(env.AGENT_DB as MockD1Database);
  const agent = new (ScheduledAgent as any)(makeCtx(), env);
  return { agent, env };
}

/** Global fetch stub answering the Threads two-step sequence. */
function stubThreadsFetch() {
  const calls: Array<{ url: string; headers: Record<string, string>; body: string }> = [];
  const stub = vi.fn(async (url: string, init: any) => {
    calls.push({ url, headers: init.headers, body: init.body });
    const payload = url.includes("threads_publish") ? { id: "post-9" } : { id: "container-1" };
    return { status: 200, text: async () => JSON.stringify(payload) };
  });
  vi.stubGlobal("fetch", stub);
  return { stub, calls };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(MON_0900));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("onCron live-transport wiring", () => {
  it("resolves the fetch transport when no transport is injected, and posts live", async () => {
    const d1 = new MockD1Database();
    const agent = (await socialAgent(d1)).agent;
    const { stub, calls } = stubThreadsFetch();
    const sink = createMemoryDryRunSink();
    const tick = await agent.onCron(makeEnv(d1), {
      socialBriefProvider: () => "Test brief.",
      socialDryRunSink: sink,
    });
    expect(tick.jobsCreated).toBe(1);
    expect(tick.errors).toEqual([]);
    expect(stub).toHaveBeenCalled();
    expect(calls[0].url).toBe("https://graph.threads.net/v1.0/me/threads");
    expect(calls[0].headers.Authorization).toBe(`Bearer ${PLACEHOLDER_TOKEN}`);
    expect(calls).toHaveLength(2);
    const draft = (await createSocialStoresFromEnv(makeEnv(d1))!.ledger.getDraft("2026-10-26", "threads"))!;
    expect(draft.status).toBe("posted");
    expect(draft.platformPostId).toBe("post-9");
    expect(sink.records).toEqual([]);
  });

  it("prefers an injected transport over fetch", async () => {
    const d1 = new MockD1Database();
    const agent = (await socialAgent(d1)).agent;
    const { stub } = stubThreadsFetch();
    const injected = {
      post: async () => ({ status: 200, body: { id: "fake-1" } }),
    };
    const tick = await agent.onCron(makeEnv(d1), {
      socialBriefProvider: () => "Test brief.",
      socialTransport: injected,
    });
    expect(tick.jobsCreated).toBe(1);
    expect(tick.errors).toEqual([]);
    expect(stub).not.toHaveBeenCalled();
    const draft = (await createSocialStoresFromEnv(makeEnv(d1))!.ledger.getDraft("2026-10-26", "threads"))!;
    expect(draft.status).toBe("posted");
    expect(draft.platformPostId).toBe("fake-1");
  });

  it("live without a token errors and never falls back to dry-run or fetch", async () => {
    const d1 = new MockD1Database();
    const agent = (await socialAgent(d1)).agent;
    const { stub } = stubThreadsFetch();
    const sink = createMemoryDryRunSink();
    const env = makeEnv(d1, { THREADS_ACCESS_TOKEN: undefined });
    const tick = await agent.onCron(env, {
      socialBriefProvider: () => "Test brief.",
      socialDryRunSink: sink,
    });
    expect(stub).not.toHaveBeenCalled();
    expect(sink.records).toEqual([]);
    expect(tick.errors.some((e: string) => e.includes("threads") && e.includes("missing token"))).toBe(true);
    const draft = (await createSocialStoresFromEnv(makeEnv(d1))!.ledger.getDraft("2026-10-26", "threads"))!;
    expect(draft.status).toBe("draft");
  });

  it("posting disabled never touches fetch", async () => {
    const d1 = new MockD1Database();
    const agent = (await socialAgent(d1)).agent;
    const { stub } = stubThreadsFetch();
    const env = makeEnv(d1, { SOCIAL_POSTING_ENABLED: undefined });
    const tick = await agent.onCron(env, { socialBriefProvider: () => "Test brief." });
    expect(stub).not.toHaveBeenCalled();
    expect(tick.jobsCreated).toBe(0);
    expect(tick.jobsSkipped).toBe(1);
  });

  it("manual triggerGoal resolves the fetch transport too (no overrides)", async () => {
    const d1 = new MockD1Database();
    const briefStore = createSocialBriefStoreFromEnv(makeEnv(d1))!;
    await briefStore.putBrief("2026-10-26", "Trigger brief.");
    const agent = (await socialAgent(d1)).agent;
    const { stub, calls } = stubThreadsFetch();
    const tick = await agent.triggerGoal("daily-social-post", makeEnv(d1));
    expect(tick.jobsCreated).toBe(1);
    expect(tick.errors).toEqual([]);
    expect(stub).toHaveBeenCalled();
    expect(calls[0].url).toBe("https://graph.threads.net/v1.0/me/threads");
    const draft = (await createSocialStoresFromEnv(makeEnv(d1))!.ledger.getDraft("2026-10-26", "threads"))!;
    expect(draft.status).toBe("posted");
    expect(draft.platformPostId).toBe("post-9");
  });
});
