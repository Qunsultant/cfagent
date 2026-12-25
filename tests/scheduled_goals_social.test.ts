/**
 * #1077 Phase 5b slice 1: social posting as a ScheduledAgent goal.
 *
 * Pinned here:
 * - a due "social.publish" goal runs the executor (never createJob)
 *   against the durable D1-backed social stores (#7385);
 * - noBrief / error leave lastRun untouched, so the goal stays due;
 * - approval end-to-end across two invocations with durable stores;
 * - non-social goals still go through createJob unchanged;
 * - addGoal accepts ranges/lists + timeZone, rejects bad timeZones;
 * - a missing AGENT_DB binding fails closed, goal left due.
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
import { MockD1Database } from "./mock-d1";
import { makeLedgerStub } from "./ledger-stub";
import { createD1UnifiedSchedulePorts } from "../src/supra/supratik/adapters/createUnifiedSchedulePorts";
import { goalToRecord } from "../src/services/unifiedScheduleManagement";
import { createJob } from "../src/orchestrate";
import { createSocialStoresFromEnv } from "../src/supra/suprapub/adapters/d1SocialAdapter";
import { approveDraft } from "@supra/pub/delivery";
import { createMemoryDryRunSink } from "@supra/pub";

// Monday 2026-10-26 09:00 EDT = 13:00Z; Saturday 2026-10-24 09:00 EDT.
const MON_0900 = "2026-10-26T13:00:00Z";
const SAT_0900 = "2026-10-24T13:00:00Z";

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

function makeEnv(extra: Record<string, unknown> = {}) {
  return {
    // #6503 — goals live in the D1 unified store only (fail-closed
    // without AGENT_DB); the agent never reads the "goals" KV key.
    AGENT_DB: new MockD1Database(),
    ORCHESTRATOR_AGENT: makeLedgerStub().namespace,
    PAYMENTS_AGENT: { idFromName: () => "payments-default", get: () => makePayments() },
    SOCIAL_POSTING_ENABLED: "1",
    // Phase 3 (#6550): SOCIAL_AUTONOMOUS_CHANNELS lives in
    // environment.config.json ("threads" in production), so a bare env
    // no longer resolves the code default ["threads", "x"]. This test
    // pins the x draft dry-run-posted, so the list is set explicitly.
    SOCIAL_AUTONOMOUS_CHANNELS: "threads,x",
    ...extra,
  } as any;
}

/** The D1 social stores over the same AGENT_DB the agent runs on. */
function socialStores(env: any) {
  return createSocialStoresFromEnv(env)!;
}

/** Rows across the D1 social tables (drafts + pending + briefs). */
function socialRowCount(env: any): number {
  const sqlite = (env.AGENT_DB as MockD1Database).sqlite;
  const row = sqlite
    .prepare(
      "SELECT (SELECT COUNT(*) FROM social_drafts) + " +
        "(SELECT COUNT(*) FROM social_pending_approvals) + " +
        "(SELECT COUNT(*) FROM social_briefs) AS n",
    )
    .get() as { n: number };
  return row.n;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(MON_0900));
  vi.mocked(createJob).mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

/** Plant `goals` into `mockD1`, sweeping migration-0092's seeds. */
async function plantGoals(mockD1: MockD1Database, goals: any[]) {
  const store = createD1UnifiedSchedulePorts({ d1: mockD1 as never }).unifiedSchedules;
  for (const goal of goals) await store.save(goalToRecord(goal));
  // The first store op lazily ensures the schema, and migration
  // 0092's goals seed lands the 9 built-ins — with daily-social-post
  // PAUSED (config enabled: false). The fixture enables it; the other
  // eight are swept so the tick sees ONLY the fixture goals (same
  // pattern as the #6503 G3 goals-tick file).
  const keep = new Set(goals.map((goal) => String(goal.id)));
  for (const row of await store.listByKind("goal")) {
    if (!keep.has(row.id)) await store.remove(row.id);
  }
}

/** One agent over a fresh D1 with `goals` planted. */
async function plantedAgent(goals: any[]) {
  const env = makeEnv();
  await plantGoals(env.AGENT_DB as MockD1Database, goals);
  const agent = new (ScheduledAgent as any)(makeCtx(), env);
  return { agent, env };
}

describe("onCron social.publish goals", () => {
  it("fires a due social goal through the executor with durable stores, never createJob", async () => {
    const { agent, env } = await plantedAgent([socialGoal()]);
    const sink = createMemoryDryRunSink();
    const tick = await agent.onCron(env, {
      socialBriefProvider: () => "Morning brief.",
      socialDryRunSink: sink,
    });
    expect(tick.jobsCreated).toBe(1);
    expect(tick.errors).toEqual([]);
    expect(createJob).not.toHaveBeenCalled();
    const goals = await agent.listGoals();
    expect(goals[0].lastRun).toBe(new Date(MON_0900).toISOString());
    // Drafts landed in the durable D1 social tables.
    expect((await socialStores(env).ledger.getDraft("2026-10-26", "x"))?.status).toBe("dry-run-posted");
    expect((await socialStores(env).ledger.getDraft("2026-10-26", "facebook"))?.status).toBe("draft");
    expect(
      (await socialStores(env).approvals.listPending("2026-10-26")).map((p) => p.channel),
    ).toContain("facebook");
    expect(sink.records.map((r) => r.channel).sort()).toEqual(["threads", "x"]);
  });

  it("leaves lastRun untouched on noBrief, so the goal stays due and retries", async () => {
    const { agent, env } = await plantedAgent([socialGoal()]);
    const first = await agent.onCron(env, { socialBriefProvider: () => null });
    expect(first.jobsCreated).toBe(0);
    expect(first.jobsSkipped).toBe(1);
    expect((await agent.listGoals())[0].lastRun).toBeUndefined();
    expect(socialRowCount(env)).toBe(0);
    // Still due on the next tick: retries instead of going silent.
    const second = await agent.onCron(env, { socialBriefProvider: () => null });
    expect(second.jobsSkipped).toBe(1);
  });

  it("records an executor error and leaves the goal due", async () => {
    const { agent, env } = await plantedAgent([socialGoal()]);
    const tick = await agent.onCron(env, {
      socialBriefProvider: () => {
        throw new Error("brief exploded");
      },
    });
    expect(tick.errors.some((e: string) => e.includes("daily-social-post") && e.includes("brief exploded"))).toBe(true);
    expect(tick.jobsSkipped).toBe(1);
    expect((await agent.listGoals())[0].lastRun).toBeUndefined();
  });

  it("approval end-to-end across two invocations with durable stores", async () => {
    const { agent, env } = await plantedAgent([socialGoal()]);
    const sink = createMemoryDryRunSink();
    const opts = { socialBriefProvider: () => "Morning brief.", socialDryRunSink: sink };
    await agent.onCron(env, opts);
    expect((await socialStores(env).ledger.getDraft("2026-10-26", "facebook"))?.status).toBe("draft");
    // Approve through the durable stores, exactly as an operator action would.
    const { ledger, approvals } = socialStores(env);
    const approved = await approveDraft(ledger, approvals, "2026-10-26", "facebook", "owner", Date.parse(MON_0900));
    expect(approved.ok).toBe(true);
    // Second invocation: the goal is still due (lastRun was set by the
    // first run, so clear it to simulate the next day's window — the
    // draft itself is what must not republish).
    const goals = await agent.listGoals();
    goals[0].lastRun = undefined;
    // #6503 — listGoals returns fresh objects deserialized from D1,
    // so the mutation above touches only the copy: persist it with
    // the no-snapshot saveGoals (re-list + diff + save the change).
    await (agent as any).saveGoals(goals);
    const second = await agent.onCron(env, opts);
    expect(second.jobsCreated).toBe(1);
    expect((await socialStores(env).ledger.getDraft("2026-10-26", "facebook"))?.status).toBe("dry-run-posted");
    expect(sink.records.map((r) => r.channel)).toContain("facebook");
    expect(
      (await socialStores(env).approvals.listPending("2026-10-26")).map((p) => p.channel),
    ).not.toContain("facebook");
  });

  it("does not fire a weekday goal on Saturday", async () => {
    vi.setSystemTime(new Date(SAT_0900));
    const { agent, env } = await plantedAgent([socialGoal()]);
    const tick = await agent.onCron(env, {
      socialBriefProvider: () => "Morning brief.",
    });
    expect(tick.jobsCreated).toBe(0);
    expect((await agent.listGoals())[0].lastRun).toBeUndefined();
    expect(socialRowCount(env)).toBe(0);
  });

  it("fails closed without an AGENT_DB binding, goal left due", async () => {
    const { agent, env } = await plantedAgent([socialGoal()]);
    // Goals load from the agent's own env; the tick env carries no
    // AGENT_DB, so the D1 social stores resolve null and the goal
    // fails closed instead of drafting into nowhere (#7385).
    const tick = await agent.onCron(
      { ...env, AGENT_DB: undefined },
      { socialBriefProvider: () => "Morning brief." },
    );
    expect(tick.jobsSkipped).toBe(1);
    expect(tick.errors.some((e: string) => e.includes("AGENT_DB binding unavailable"))).toBe(true);
    expect((await agent.listGoals())[0].lastRun).toBeUndefined();
  });

  it("non-social goals still go through createJob unchanged", async () => {
    const searchGoal = {
      id: "midday-search",
      name: "Midday search",
      cron: "0 13 * * *",
      operation: "search.query",
      budgetCents: 100,
      enabled: true,
    };
    const { agent, env } = await plantedAgent([searchGoal, socialGoal({ enabled: false })]);
    const tick = await agent.onCron(env, {
      socialBriefProvider: () => "Morning brief.",
    });
    expect(createJob).toHaveBeenCalledTimes(1);
    expect(createJob).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ goalId: "midday-search", operation: "search.query" }),
    );
    expect(tick.jobsCreated).toBe(1);
  });
});

describe("addGoal social schedules", () => {
  it("accepts ranges/lists and stores a valid timeZone", async () => {
    const agent = new (ScheduledAgent as any)(makeCtx(), makeEnv());
    const goal = await agent.addGoal({
      id: "social-weekdays",
      name: "Social weekdays",
      cron: "0 9 * * 1-5",
      timeZone: "America/New_York",
      operation: "social.publish",
      budgetCents: 1,
      // #6861 slice 1: goal creation needs its recorded source.
      actor: "test-user",
    });
    expect(goal.cron).toBe("0 9 * * 1-5");
    expect(goal.timeZone).toBe("America/New_York");
    const listed = await agent.addGoal({
      id: "social-mixed",
      name: "Social mixed",
      cron: "0,30 9 * * 1,3,5",
      // Issue #4235 — this cron runs twice a day (09:00 + 09:30),
      // so it is sub-daily and carries the explicit opt-in; the
      // ranges/lists acceptance this test pins is unchanged.
      subDailyOptIn: true,
      operation: "social.publish",
      budgetCents: 1,
      // #6861 slice 1: goal creation needs its recorded source.
      actor: "test-user",
    });
    expect(listed.cron).toBe("0,30 9 * * 1,3,5");
    expect(listed.timeZone).toBeUndefined();
  });

  it("rejects an invalid timeZone and still rejects unknown operations", async () => {
    const agent = new (ScheduledAgent as any)(makeCtx(), makeEnv());
    await expect(
      agent.addGoal({
        id: "bad-zone",
        name: "Bad zone",
        cron: "0 9 * * 1-5",
        timeZone: "Mars/Olympus",
        operation: "social.publish",
        budgetCents: 1,
      }),
    ).rejects.toThrow(/Invalid timeZone/);
    await expect(
      agent.addGoal({
        id: "bad-op",
        name: "Bad op",
        cron: "0 9 * * 1-5",
        operation: "nope.nope",
        budgetCents: 1,
      }),
    ).rejects.toThrow(/Unknown operation/);
  });
});
