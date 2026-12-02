/**
 * Issue #6799 — the index-refresh goals are RETIRED. The refresh
 * rides the parameterized feed job (group universe jobs + the
 * hydration step), not the goals list: `index-refresh-wikipedia`
 * and `index-refresh-holdings` are removed from
 * config/builtin-scheduled-goals.json, the goal tick branches are
 * gone, and the J6 discrete wrapper is deprecated in place.
 *
 * This file pins the retirement (it replaces the #1980 goal-tick
 * pins, which tested the removed branch — the executor seam, the
 * cadences, the all-failed/stays-due behavior):
 * - DEFAULT_SCHEDULES carries neither goal; neither id is a
 *   built-in anymore.
 * - A planted index-refresh goal ticked on its old cadence writes
 *   NO index list (the tick no longer dispatches the refresh at
 *   all) and reports no holdings-fetcher error — the throwing stub
 *   is gone with the branch.
 * - The refresh itself is pinned where it lives now: the feed
 *   job's hydration + group universe jobs (see
 *   tests/feed_job_index_refresh_6799.test.ts).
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
    {
      agent: "index",
      binding: "SCHEDULED_AGENT",
      operations: ["index.refresh_wikipedia", "index.refresh_holdings"],
      blurb: "",
    },
  ],
  createJob: vi.fn(async (_env: any, req: any) => ({ jobId: "job_1", ...req, status: "pending" })),
}));

import { ScheduledAgent } from "../src/agents/scheduled-agent";
import { MockD1Database } from "./mock-d1";
import { createD1UnifiedSchedulePorts } from "../src/data/createUnifiedSchedulePorts";
import { goalToRecord } from "../src/services/unifiedScheduleManagement";
import { DEFAULT_SCHEDULES } from "../src/schedule";
import { isBuiltinScheduledGoalId } from "../src/config/builtinScheduledGoals";

/**
 * Issue #6503 — the fixture goal is planted in the D1 schedule
 * store, not the DO KV "goals" key (which the agent no longer
 * reads). Planting exactly one goal keeps each tick isolated: an
 * empty store would re-seed all seven built-in goals.
 */
async function plantGoals(mockD1: MockD1Database, goals: Array<Record<string, unknown>>) {
  const store = createD1UnifiedSchedulePorts({ d1: mockD1 as never }).unifiedSchedules;
  for (const goal of goals) {
    await store.save(goalToRecord(goal as never));
  }
}

function makeCtx(initialGoals?: any[]) {
  const store = new Map<string, unknown>();
  if (initialGoals) store.set("goals", initialGoals);
  return {
    storage: {
      get: async (k: string) => (store.has(k) ? store.get(k) : undefined),
      put: async (k: string, v: unknown) => void store.set(k, v),
    },
    _store: store,
  };
}

function makeEnv(mockD1?: MockD1Database) {
  return {
    PAYMENTS_AGENT: {
      idFromName: () => "default",
      get: () => ({ budgetCheck: async () => ({ allowed: true }) }),
    },
    SESSION_STORE: null,
    ...(mockD1 ? { AGENT_DB: mockD1 } : {}),
  };
}

function indexGoal(overrides: Record<string, unknown> = {}) {
  return {
    id: "index-refresh-wikipedia",
    name: "Index-list refresh (Wikipedia)",
    cron: "0 4 * * 0",
    timeZone: "UTC",
    operation: "index.refresh_wikipedia",
    budgetCents: 1,
    enabled: true,
    ...overrides,
  };
}

/** Rows in mas_index_lists on the mock D1 (0 when the table is absent — nothing was written). */
function indexListRowCount(mockD1: MockD1Database): number {
  const table = mockD1.sqlite
    .prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'mas_index_lists'")
    .get() as { n: number };
  if (table.n === 0) return 0;
  const rows = mockD1.sqlite
    .prepare("SELECT count(*) AS n FROM mas_index_lists")
    .get() as { n: number };
  return rows.n;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("index-refresh goals retired (#6799)", () => {
  it("DEFAULT_SCHEDULES carries neither index-refresh goal", () => {
    expect(DEFAULT_SCHEDULES.find((g) => g.id === "index-refresh-wikipedia")).toBeUndefined();
    expect(DEFAULT_SCHEDULES.find((g) => g.id === "index-refresh-holdings")).toBeUndefined();
    expect(DEFAULT_SCHEDULES).toHaveLength(7);
    expect(isBuiltinScheduledGoalId("index-refresh-wikipedia")).toBe(false);
    expect(isBuiltinScheduledGoalId("index-refresh-holdings")).toBe(false);
  });

  it("a planted wikipedia goal ticked on its old cadence writes no index list", async () => {
    // 2026-11-01 is a Sunday — the old weekly 04:00 UTC cadence.
    vi.setSystemTime(new Date("2026-11-01T04:00:00Z"));
    const mockD1 = new MockD1Database();
    await plantGoals(mockD1, [indexGoal()]);
    const ctx = makeCtx();
    const env = makeEnv(mockD1);
    const agent = new ScheduledAgent(ctx as never, env as never);
    const tick = await agent.onCron(env as never, {
      halted: false,
      forceGoalId: "index-refresh-wikipedia",
    } as never);
    // The tick records a run for the planted goal through the
    // generic path (the ledger write fails in this harness — the
    // D1 run ledger is not seeded here — so the error names the
    // goal id); what must NOT appear is the refresh failing on a
    // missing fetcher, and no index list may be written.
    expect(tick.errors.join(" ")).not.toMatch(/holdings fetcher not bound/);
    expect(indexListRowCount(mockD1)).toBe(0);
  });

  it("a planted holdings goal ticked on its old cadence writes no index list and names no missing fetcher", async () => {
    vi.setSystemTime(new Date("2026-11-02T03:00:00Z"));
    const mockD1 = new MockD1Database();
    await plantGoals(mockD1, [
      indexGoal({
        id: "index-refresh-holdings",
        name: "Index-list refresh (ETF holdings)",
        cron: "0 3 * * *",
        operation: "index.refresh_holdings",
        enabled: true,
      }),
    ]);
    const ctx = makeCtx();
    const env = makeEnv(mockD1);
    const agent = new ScheduledAgent(ctx as never, env as never);
    const tick = await agent.onCron(env as never, {
      halted: false,
      forceGoalId: "index-refresh-holdings",
    } as never);
    expect(tick.errors.join(" ")).not.toMatch(/holdings fetcher not bound/);
    expect(indexListRowCount(mockD1)).toBe(0);
  });
});
