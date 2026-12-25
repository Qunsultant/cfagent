/**
 * #1077 Phase 5b slice 2: the production brief comes from the durable
 * brief store. onCron reads the firing date's brief from the D1
 * social_briefs table (#7385; no overrides in production); a test
 * override still wins for tests.
 * Absent/corrupt briefs keep the existing noBrief behavior: the goal
 * stays due and retries on the next tick, never drafting, never
 * inventing content.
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
    { agent: "social", binding: "SCHEDULED_AGENT", operations: ["social.publish"], blurb: "" },
  ],
  createJob: vi.fn(async (_env: any, req: any) => ({ jobId: "job_1", ...req, status: "pending" })),
}));

import { ScheduledAgent } from "../src/agents/scheduled-agent";
import { createJob } from "../src/orchestrate";
import { MockD1Database } from "./mock-d1";
import { makeLedgerStub } from "./ledger-stub";
import { createD1UnifiedSchedulePorts } from "../src/supra/supratik/adapters/createUnifiedSchedulePorts";
import { goalToRecord } from "../src/services/unifiedScheduleManagement";
import {
  createSocialBriefStoreFromEnv,
  createSocialStoresFromEnv,
} from "../src/supra/suprapub/adapters/d1SocialAdapter";

// Monday 2026-10-26 09:00 EDT = 13:00Z.
const MON_0900 = "2026-10-26T13:00:00Z";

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
async function socialAgent(db?: MockD1Database) {
  const env = makeEnv(db ? { AGENT_DB: db } : {});
  await plantSocialGoal(env.AGENT_DB as MockD1Database);
  const agent = new (ScheduledAgent as any)(makeCtx(), env);
  return { agent, env };
}

function makePayments() {
  return { budgetCheck: async () => ({ allowed: true }) };
}

/** A D1 double whose social_briefs reads throw — the brief-store transport failure. */
class FailingBriefD1 extends MockD1Database {
  override prepare(sql: string) {
    if (/from\s+"?social_briefs"?/i.test(sql)) {
      throw new Error("brief store down");
    }
    return super.prepare(sql);
  }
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
    // no longer resolves the code default ["threads", "x"]. These
    // tests pin the two-autonomous-channel shape (x + threads), so
    // the list is set explicitly here.
    SOCIAL_AUTONOMOUS_CHANNELS: "threads,x",
    ...extra,
  } as any;
}

/** Seed a brief through the production D1 brief store. */
async function seedBrief(env: any, date: string, text: string) {
  await createSocialBriefStoreFromEnv(env)!.putBrief(date, text);
}

/** Plant a raw social_briefs row, bypassing the store's validation. */
function rawBriefRow(env: any, date: string, text: string) {
  (env.AGENT_DB as MockD1Database).sqlite
    .prepare("INSERT INTO social_briefs (date, text, updated_at_ms) VALUES (?, ?, 0)")
    .run(date, text);
}

function tableCount(env: any, table: string): number {
  const row = (env.AGENT_DB as MockD1Database).sqlite
    .prepare(`SELECT COUNT(*) AS n FROM ${table}`)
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

describe("onCron social brief from the durable store", () => {
  it("fires from the stored firing-date brief with no overrides", async () => {
    const { agent, env } = await socialAgent();
    await seedBrief(env, "2026-10-26", "Stored morning brief.");
    const tick = await agent.onCron(env);
    expect(tick.jobsCreated).toBe(1);
    expect(tick.errors).toEqual([]);
    expect(createJob).not.toHaveBeenCalled();
    expect((await agent.listGoals())[0].lastRun).toBe(new Date(MON_0900).toISOString());
    const ledger = createSocialStoresFromEnv(env)!.ledger;
    expect((await ledger.getDraft("2026-10-26", "x"))?.status).toBe("dry-run-posted");
    expect((await ledger.getDraft("2026-10-26", "x"))?.text).toBe("Stored morning brief.");
    expect((await ledger.getDraft("2026-10-26", "facebook"))?.status).toBe("draft");
  });

  it("absent brief stays due with no overrides: no drafts, no lastRun", async () => {
    const { agent, env } = await socialAgent();
    const tick = await agent.onCron(env);
    expect(tick.jobsCreated).toBe(0);
    expect(tick.jobsSkipped).toBe(1);
    expect((await agent.listGoals())[0].lastRun).toBeUndefined();
    expect(tableCount(env, "social_drafts")).toBe(0);
  });

  it("a brief stored for another date is not used for this firing", async () => {
    const { agent, env } = await socialAgent();
    await seedBrief(env, "2026-10-27", "Tomorrow's brief.");
    const tick = await agent.onCron(env);
    expect(tick.jobsCreated).toBe(0);
    expect((await agent.listGoals())[0].lastRun).toBeUndefined();
    expect(tableCount(env, "social_briefs")).toBe(1);
    expect(tableCount(env, "social_drafts")).toBe(0);
  });

  it("an empty stored brief reads as absent: stays due, never drafts", async () => {
    // The D1 brief is a plain text column — there is no JSON envelope
    // left to corrupt (#7385). The malformed-row case that remains is
    // an empty text planted past the store's validation: it must read
    // as noBrief, never as content to draft from.
    const { agent, env } = await socialAgent();
    rawBriefRow(env, "2026-10-26", "");
    const tick = await agent.onCron(env);
    expect(tick.jobsCreated).toBe(0);
    expect(tick.jobsSkipped).toBe(1);
    expect((await agent.listGoals())[0].lastRun).toBeUndefined();
  });

  it("a test override brief still wins over the store", async () => {
    const { agent, env } = await socialAgent();
    await seedBrief(env, "2026-10-26", "Stored brief.");
    const tick = await agent.onCron(env, {
      socialBriefProvider: () => "Override brief.",
    });
    expect(tick.jobsCreated).toBe(1);
    const ledger = createSocialStoresFromEnv(env)!.ledger;
    expect((await ledger.getDraft("2026-10-26", "x"))?.text).toBe("Override brief.");
  });

  it("a brief-store transport failure records an error and leaves the goal due", async () => {
    const { agent, env } = await socialAgent(new FailingBriefD1());
    const tick = await agent.onCron(env);
    expect(tick.errors.some((e: string) => e.includes("daily-social-post"))).toBe(true);
    expect(tick.jobsSkipped).toBe(1);
    expect((await agent.listGoals())[0].lastRun).toBeUndefined();
  });
});
