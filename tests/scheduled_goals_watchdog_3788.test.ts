// @vitest-environment node
/**
 * Issue #3788 (parent incident #3781) — schedule watchdog, ScheduledAgent
 * integration.
 *
 * A goal that misses its firing must be detectable from the runs ledger,
 * not just from a panel reading "never": one onCron tick past the
 * expected tick + grace emits the missed-fire ledger record (skipped,
 * "missed-fire: ..."), a Slack alert through the injected poster, and a
 * heartbeat record — exactly once per (goal, expected tick).
 *
 * TDD Red: ScheduledAgent has no watchdog yet (no runScheduleWatchdog,
 * no watchdogSlackPost opt, no heartbeat record).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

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
  ],
  createJob: vi.fn(async (_env: any, req: any) => ({ jobId: "job_1", ...req, status: "pending" })),
}));

import { ScheduledAgent } from "../src/agents/scheduled-agent";
import {
  createFirstSeenStoreD1,
  createWatchdogMarkerDb,
} from "../src/supra/supratik/core/goals";
import { MockD1Database } from "./mock-d1";
import { createD1UnifiedSchedulePorts } from "../src/supra/supratik/adapters/createUnifiedSchedulePorts";
import { goalToRecord } from "../src/services/unifiedScheduleManagement";
import { createJobRunRecordAdapter   } from "@supra/flo/data/ports/createJobRunRecordPorts";
import { buildJobRunRecord } from "../src/supra/supraflo/core/jobRunRecords";
import { makeLedgerStub } from "./ledger-stub";

/**
 * Issue #6503 — the fixture goal is planted in the D1 schedule
 * store, not the DO KV "goals" key (which the agent no longer
 * reads). Planting exactly one goal keeps each tick isolated: an
 * empty store would re-seed all nine built-in goals. (Same pattern
 * as tests/index_list_goals_scheduled_1980.test.ts.)
 */
async function plantGoals(mockD1: MockD1Database, goals: Array<Record<string, unknown>>) {
  const store = createD1UnifiedSchedulePorts({ d1: mockD1 as never }).unifiedSchedules;
  for (const goal of goals) {
    await store.save(goalToRecord(goal as never));
  }
}

/**
 * Issue #7424 — the first-seen map lives in D1 now: seed it through
 * the FirstSeenStore port, not the DO storage double (which the
 * watchdog no longer reads).
 */
async function seedFirstSeen(mockD1: MockD1Database, firstSeen: Record<string, string>) {
  await createFirstSeenStoreD1(createWatchdogMarkerDb(mockD1 as never)).save(firstSeen);
}

async function readFirstSeen(mockD1: MockD1Database) {
  return createFirstSeenStoreD1(createWatchdogMarkerDb(mockD1 as never)).load();
}

function makeStore() {
  const store = new Map<string, unknown>();
  return {
    store,
    ctx: {
      storage: {
        get: async (k: string) => (store.has(k) ? store.get(k) : undefined),
        put: async (k: string, v: unknown) => void store.set(k, v),
      },
    },
  };
}

function makeEnv(mockD1?: MockD1Database) {
  // Issue #6101 (step 9) — the KV "jobRunRecords" key is retired:
  // the watchdog's missed-fire + heartbeat rows land only through
  // the ledger post, so every env binds a fresh ledger stub as
  // ORCHESTRATOR_AGENT. The stub rides on the env as `ledgerStub`
  // (test-only handle: seed/inspect its `runs`).
  const ledger = makeLedgerStub();
  return {
    PAYMENTS_AGENT: {
      idFromName: () => "payments-default",
      get: () => ({ budgetCheck: async () => ({ allowed: true }) }),
    },
    SLACK_WEBHOOK_URL: "https://hooks.slack.com/services/T/test",
    MISSED_SCHEDULE_GRACE_MINUTES: "0.01",
    ORCHESTRATOR_AGENT: ledger.namespace,
    ledgerStub: ledger,
    ...(mockD1 ? { AGENT_DB: mockD1 } : {}),
  } as any;
}

/** Cron for one hour ago (UTC), so the tick is past but the goal is not due now. */
function hourAgoCron(minute: number): string {
  const prevHour = (new Date().getUTCHours() + 23) % 24;
  return `${minute} ${prevHour} * * *`;
}

function missedGoal(overrides: Record<string, unknown> = {}) {
  return {
    id: "daily-qa-sweep",
    name: "Daily QA sweep",
    cron: hourAgoCron(0),
    operation: "search.query",
    budgetCents: 500,
    enabled: true,
    ...overrides,
  };
}

describe("ScheduledAgent schedule watchdog (#3788)", () => {
  it("flags a goal that never fired: ledger record + Slack alert + heartbeat", async () => {
    const { ctx } = makeStore();
    const mockD1 = new MockD1Database();
    await plantGoals(mockD1, [missedGoal()]);
    const agent = new (ScheduledAgent as any)(ctx, makeEnv(mockD1));
    await seedFirstSeen(mockD1, {
      "daily-qa-sweep": new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    });
    // The watchdog reads the poster's args through postSlackText; capture
    // the rendered text via the posted JSON body instead.
    const bodies: string[] = [];
    const capturingPost = vi.fn(async (_url: string, _headers: unknown, body: string) => {
      bodies.push(body);
      return { status: 200 };
    });
    await agent.onCron({ watchdogSlackPost: capturingPost });

    const runs = await agent.listJobRuns("daily-qa-sweep");
    expect(runs).toHaveLength(1);
    expect(runs[0].outcome).toBe("skipped");
    expect(runs[0].detail).toMatch(/^missed-fire: expected /);
    expect(runs[0].detail).toContain("(last run: never)");

    expect(capturingPost).toHaveBeenCalledTimes(1);
    expect(bodies[0]).toContain("daily-qa-sweep");
    expect(bodies[0]).toContain("missed");

    const heartbeat = await agent.listJobRuns("schedule-watchdog-heartbeat");
    expect(heartbeat).toHaveLength(1);
    expect(heartbeat[0].outcome).toBe("success");
    // Issue #6503 — the D1 store seeds all seven built-in goals on
    // first use (migration 92, `seed.d1.unified_schedules.insert_builtin_goals`
    // in d1Catalogue), so the watchdog examines 6 enabled goals, not
    // just the planted one: daily-qa-sweep + the five other enabled
    // built-ins (daily-social-post is disabled; the two
    // index-refresh goals are retired, #6799). The pre-D1
    // `examined=1` pinned a DO store holding only the fixture goal.
    // Only daily-qa-sweep misses: the other five are first seen on
    // this tick, so no past tick is ever attributed to them.
    // `missed=1` is unchanged.
    expect(heartbeat[0].detail).toContain("examined=6");
    expect(heartbeat[0].detail).toContain("missed=1");
  });

  it("flags a #1819 resource goal the same way (resource-daily-rollup)", async () => {
    const { ctx } = makeStore();
    const mockD1 = new MockD1Database();
    await plantGoals(mockD1, [
      missedGoal({
        id: "resource-daily-rollup",
        name: "SessionQuota daily resource rollup",
        cron: hourAgoCron(30),
        timeZone: "UTC",
        operation: "resource.rollup_daily",
        budgetCents: 1,
      }),
    ]);
    const agent = new (ScheduledAgent as any)(ctx, makeEnv(mockD1));
    await seedFirstSeen(mockD1, {
      "resource-daily-rollup": new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    });
    const capturingPost = vi.fn(async () => ({ status: 200 }));
    await agent.onCron({ watchdogSlackPost: capturingPost });

    const runs = await agent.listJobRuns("resource-daily-rollup");
    expect(runs).toHaveLength(1);
    expect(runs[0].outcome).toBe("skipped");
    expect(runs[0].detail).toMatch(/^missed-fire: expected /);
    expect(capturingPost).toHaveBeenCalledTimes(1);
  });

  it("does not flag a goal that ran at/after its expected tick", async () => {
    const { ctx } = makeStore();
    const mockD1 = new MockD1Database();
    const goal = missedGoal();
    await plantGoals(mockD1, [goal]);
    const env = makeEnv(mockD1);
    const agent = new (ScheduledAgent as any)(ctx, env);
    await seedFirstSeen(mockD1, {
      "daily-qa-sweep": new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    });
    // A run 30 minutes ago covers the hour-ago tick. Issue #6926:
    // the run ledger is D1 now, so the run is seeded into the D1
    // job_run_records table — the ledger stub's rows are pre-cutover
    // history, unread by the watchdog's D1-only read.
    const ledgerStore = createJobRunRecordAdapter(env)!;
    await ledgerStore.record(
      buildJobRunRecord({
        // S1 (#6115): the seeded run carries the production-default
        // attribution (tenant "primary", platform "cfagent").
        tenantId: "primary",
        platformId: "cfagent",
        system: "scheduled-agent-goal",
        jobId: "daily-qa-sweep",
        operation: "search.query",
        started: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
        finished: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
        outcome: "success",
        triggeredBy: "scheduled",
        trigger: "scheduled",
        scheduleId: "daily-qa-sweep",
        asyncJobId: null,
        workflowId: null,
      }),
    );
    const capturingPost = vi.fn(async () => ({ status: 200 }));
    await agent.onCron({ watchdogSlackPost: capturingPost });

    expect(await agent.listJobRuns("daily-qa-sweep")).toHaveLength(1);
    expect(capturingPost).not.toHaveBeenCalled();
    const heartbeat = await agent.listJobRuns("schedule-watchdog-heartbeat");
    expect(heartbeat).toHaveLength(1);
    expect(heartbeat[0].detail).toContain("missed=0");
  });

  it("never flags a disabled goal", async () => {
    const { ctx } = makeStore();
    const mockD1 = new MockD1Database();
    await plantGoals(mockD1, [missedGoal({ enabled: false })]);
    const agent = new (ScheduledAgent as any)(ctx, makeEnv(mockD1));
    await seedFirstSeen(mockD1, {
      "daily-qa-sweep": new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    });
    const capturingPost = vi.fn(async () => ({ status: 200 }));
    await agent.onCron({ watchdogSlackPost: capturingPost });
    expect(await agent.listJobRuns("daily-qa-sweep")).toHaveLength(0);
    expect(capturingPost).not.toHaveBeenCalled();
  });

  it("does not flag on first sight: the first tick stamps first-seen only", async () => {
    const { ctx } = makeStore();
    const mockD1 = new MockD1Database();
    await plantGoals(mockD1, [missedGoal()]);
    const agent = new (ScheduledAgent as any)(ctx, makeEnv(mockD1));
    // No first-seen entry seeded: the goal is observed for the first
    // time on this tick, so a tick before that cannot be attributed.
    const capturingPost = vi.fn(async () => ({ status: 200 }));
    await agent.onCron({ watchdogSlackPost: capturingPost });
    expect(await agent.listJobRuns("daily-qa-sweep")).toHaveLength(0);
    expect(capturingPost).not.toHaveBeenCalled();
    const firstSeen = await readFirstSeen(mockD1);
    expect(typeof firstSeen["daily-qa-sweep"]).toBe("string");
  });

  it("alerts exactly once per (goal, expected tick) across ticks", async () => {
    const { ctx } = makeStore();
    const mockD1 = new MockD1Database();
    await plantGoals(mockD1, [missedGoal()]);
    const agent = new (ScheduledAgent as any)(ctx, makeEnv(mockD1));
    await seedFirstSeen(mockD1, {
      "daily-qa-sweep": new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    });
    const capturingPost = vi.fn(async () => ({ status: 200 }));
    await agent.onCron({ watchdogSlackPost: capturingPost });
    await agent.onCron({ watchdogSlackPost: capturingPost });

    const runs = await agent.listJobRuns("daily-qa-sweep");
    expect(runs).toHaveLength(1);
    expect(capturingPost).toHaveBeenCalledTimes(1);
    // The heartbeat proves the second tick ran (the tick path is alive).
    expect(await agent.listJobRuns("schedule-watchdog-heartbeat")).toHaveLength(2);
  });

  it("never stamps lastRun: the alert branch stays unstamped", async () => {
    const { ctx } = makeStore();
    const mockD1 = new MockD1Database();
    await plantGoals(mockD1, [missedGoal()]);
    const agent = new (ScheduledAgent as any)(ctx, makeEnv(mockD1));
    await seedFirstSeen(mockD1, {
      "daily-qa-sweep": new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    });
    const capturingPost = vi.fn(async () => ({ status: 200 }));
    await agent.onCron({ watchdogSlackPost: capturingPost });
    const goals = await agent.listGoals();
    expect(goals[0].lastRun).toBeUndefined();
  });
});
