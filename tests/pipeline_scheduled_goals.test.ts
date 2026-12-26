/**
 * #1224 — pipeline goals at the ScheduledAgent level.
 *
 * A goal whose operation names a pipeline (pipeline:social-daily)
 * runs ordered stages back-to-back in ONE firing through the
 * pipeline executor — not the single-operation path. One budget
 * check covers the whole pipeline; one tick entry records it.
 * Manual triggerGoal runs the full pipeline the same way as a cron
 * firing. The existing daily-social-post goal (social.publish) and
 * single-operation goals are unchanged.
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
    {
      agent: "social",
      binding: "SCHEDULED_AGENT",
      operations: ["social.publish", "pipeline:social-daily"],
      blurb: "",
    },
  ],
  createJob: vi.fn(async (_env: any, req: any) => ({ jobId: "job_1", ...req, status: "pending" })),
}));

import { ScheduledAgent } from "../src/agents/scheduled-agent";
import { createJob } from "../src/orchestrate";
import {
  createSocialBriefStoreFromEnv,
  createSocialStoresFromEnv,
} from "../src/supra/suprapub/adapters/d1SocialAdapter";
import { MockD1Database } from "./mock-d1";
import { createD1UnifiedSchedulePorts } from "../src/supra/supratik/adapters/createUnifiedSchedulePorts";
import { goalToRecord } from "../src/services/unifiedScheduleManagement";
import { makeLedgerStub } from "./ledger-stub";

// Monday 2026-10-26 09:00 EDT = 13:00Z.
const MON_0900 = "2026-10-26T13:00:00Z";

function pipelineGoal(overrides: Record<string, unknown> = {}) {
  return {
    id: "social-daily-pipeline",
    name: "Social daily pipeline",
    cron: "0 9 * * 1-5",
    timeZone: "America/New_York",
    operation: "pipeline:social-daily",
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
    _goals: store,
  };
}

/** A D1 double with injectable social-table faults + a brief-read count (#7385). */
class SocialFaultD1 extends MockD1Database {
  failDraftPuts = false;
  failBriefGets = false;
  briefGetCount = 0;
  override prepare(sql: string) {
    if (/from\s+"?social_briefs"?/i.test(sql)) {
      this.briefGetCount++;
      if (this.failBriefGets) throw new Error("brief store down");
    }
    if (this.failDraftPuts && /insert\s+into\s+"?social_drafts"?/i.test(sql)) {
      throw new Error("draft store down");
    }
    return super.prepare(sql);
  }
}

/** A D1 double whose job_run_records INSERT throws — the record write fails while every other statement (goals reads, migration ensures) works. */
class FailingJobRunRecordD1 extends MockD1Database {
  override prepare(sql: string) {
    // S1 (#6115): migration 0109 re-creates job_run_records with a
    // copy-INSERT (`INSERT INTO ... SELECT ... FROM
    // job_run_records_legacy`) — that is a migration step, not the
    // record write this double fails. Only the VALUES-form record
    // insert throws; the copy passes through.
    if (/insert\s+into\s+"?job_run_records"?[^;]*\bvalues\b/i.test(sql)) {
      throw new Error("injected D1 failure on job_run_records insert");
    }
    return super.prepare(sql);
  }
}

function makeEnv(budgetSpy: { calls: number }, extra: Record<string, unknown> = {}) {
  return {
    // #6503 — goals live in the D1 unified store only (fail-closed
    // without AGENT_DB); the agent never reads the "goals" KV key.
    AGENT_DB: new MockD1Database(),
    // #6101 step 9 — the KV "jobRunRecords" key is retired: fired
    // goals' records land via the ledger post on ORCHESTRATOR_AGENT
    // (the shared stub), and listJobRuns reads them back from it.
    // A fresh stub per env; the agent posts through this.env's.
    ORCHESTRATOR_AGENT: makeLedgerStub().namespace,
    PAYMENTS_AGENT: {
      idFromName: () => "payments-default",
      get: () => ({
        budgetCheck: async () => {
          budgetSpy.calls++;
          return { allowed: true };
        },
      }),
    },
    SOCIAL_POSTING_ENABLED: "1",
    // Phase 3 (#6550): SOCIAL_AUTONOMOUS_CHANNELS lives in
    // environment.config.json ("threads" in production), so a bare env
    // no longer resolves the code default ["threads", "x"]. This
    // pipeline pins the two-autonomous-channel shape (x + threads),
    // so the list is set explicitly here.
    SOCIAL_AUTONOMOUS_CHANNELS: "threads,x",
    ...extra,
  } as any;
}

async function seedBrief(db: MockD1Database, date: string, text: string) {
  await createSocialBriefStoreFromEnv({ AGENT_DB: db } as never)!.putBrief(date, text);
}

function draftCount(db: MockD1Database): number {
  const row = db.sqlite.prepare("SELECT COUNT(*) AS n FROM social_drafts").get() as { n: number };
  return row.n;
}

/** Plant `goals` into `mockD1`, sweeping migration-0092's seeds. */
async function plantGoals(mockD1: MockD1Database, goals: any[]) {
  const store = createD1UnifiedSchedulePorts({ d1: mockD1 as never }).unifiedSchedules;
  for (const goal of goals) await store.save(goalToRecord(goal));
  // The first store op lazily ensures the schema, and migration
  // 0092's goals seed lands the 9 built-in goals — sweep them, so
  // the tick sees ONLY the fixture goals (same pattern as the
  // #6503 G3 goals-tick file).
  const keep = new Set(goals.map((goal) => String(goal.id)));
  for (const row of await store.listByKind("goal")) {
    if (!keep.has(row.id)) await store.remove(row.id);
  }
}

/** One agent over a fresh D1 with `goals` planted. */
async function plantedAgent(
  goals: any[],
  budgetSpy: { calls: number },
  db: MockD1Database = new SocialFaultD1(),
) {
  const env = makeEnv(budgetSpy, { AGENT_DB: db });
  await plantGoals(db, goals);
  const agent = new ScheduledAgent(makeCtx() as any, env);
  return { agent, env, db };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(MON_0900));
  vi.mocked(createJob).mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("pipeline goals through ScheduledAgent", () => {
  it("runs the full pipeline in one firing: one budget check, one tick, lastRun set", async () => {
    const db = new SocialFaultD1();
    await seedBrief(db, "2026-10-26", "Morning brief.");
    const budgetSpy = { calls: 0 };
    const { agent, env } = await plantedAgent([pipelineGoal()], budgetSpy, db);
    const tick = await agent.onCron(env);
    expect(budgetSpy.calls).toBe(1);
    expect(tick.jobsCreated).toBe(1);
    expect(tick.jobsSkipped).toBe(0);
    expect(tick.errors).toEqual([]);
    const goals = await agent.listGoals();
    expect(goals[0].lastRun).toBe(new Date(MON_0900).toISOString());
    const history = await agent.getTickHistory();
    expect(history).toHaveLength(1);
    const stores = createSocialStoresFromEnv(env)!;
    expect((await stores.ledger.getDraft("2026-10-26", "x"))?.status).toBe("dry-run-posted");
    expect((await stores.ledger.getDraft("2026-10-26", "facebook"))?.status).toBe("draft");
  });

  it("noBrief pipeline run is skipped, lastRun untouched, goal stays due", async () => {
    const db = new SocialFaultD1();
    const budgetSpy = { calls: 0 };
    const { agent, env } = await plantedAgent([pipelineGoal()], budgetSpy, db);
    const tick = await agent.onCron(env);
    expect(tick.jobsCreated).toBe(0);
    expect(tick.jobsSkipped).toBe(1);
    expect(tick.errors).toEqual([]);
    expect((await agent.listGoals())[0].lastRun).toBeUndefined();
    expect(draftCount(db)).toBe(0);
  });

  it("a failed pipeline run records a tick error and stays due for resume", async () => {
    const db = new SocialFaultD1();
    await seedBrief(db, "2026-10-26", "Morning brief.");
    db.failBriefGets = true;
    const budgetSpy = { calls: 0 };
    const { agent, env } = await plantedAgent([pipelineGoal()], budgetSpy, db);
    const tick = await agent.onCron(env);
    expect(tick.jobsCreated).toBe(0);
    expect(tick.jobsSkipped).toBe(1);
    expect(tick.errors.length).toBeGreaterThan(0);
    expect(tick.errors.join(" ")).toMatch(/brief store down/);
    expect((await agent.listGoals())[0].lastRun).toBeUndefined();
  });

  it("re-fire after a mid-pipeline failure resumes at generate without re-reading the brief", async () => {
    const db = new SocialFaultD1();
    await seedBrief(db, "2026-10-26", "Morning brief.");
    db.failDraftPuts = true;
    const budgetSpy = { calls: 0 };
    const { agent, env } = await plantedAgent([pipelineGoal()], budgetSpy, db);
    const first = await agent.onCron(env);
    expect(first.jobsCreated).toBe(0);
    expect(first.errors.length).toBeGreaterThan(0);
    expect((await agent.listGoals())[0].lastRun).toBeUndefined();
    // Feed ran once (one brief get); generate failed on draft puts.
    expect(db.briefGetCount).toBe(1);
    db.failDraftPuts = false;
    const second = await agent.onCron(env);
    expect(second.jobsCreated).toBe(1);
    expect(second.errors).toEqual([]);
    // Resume did NOT re-run feed: still exactly one brief read.
    expect(db.briefGetCount).toBe(1);
    const stores = createSocialStoresFromEnv(env)!;
    expect((await stores.ledger.getDraft("2026-10-26", "x"))?.status).toBe("dry-run-posted");
    expect((await stores.ledger.getDraft("2026-10-26", "facebook"))?.status).toBe("draft");
  });

  it("manual triggerGoal runs the full pipeline the same way as a cron firing", async () => {
    const db = new SocialFaultD1();
    await seedBrief(db, "2026-10-26", "Morning brief.");
    const budgetSpy = { calls: 0 };
    const { agent, env } = await plantedAgent(
      [pipelineGoal({ lastRun: new Date(MON_0900).toISOString() })],
      budgetSpy,
      db,
    );
    // Not due (lastRun is today 09:00): a plain onCron would skip it.
    const skipped = await agent.onCron(env);
    expect(skipped.jobsCreated).toBe(0);
    const tick = await agent.triggerGoal("social-daily-pipeline", env);
    expect(tick.jobsCreated).toBe(1);
    const stores = createSocialStoresFromEnv(env)!;
    expect((await stores.ledger.getDraft("2026-10-26", "x"))?.status).toBe("dry-run-posted");
  });

  it("addGoal accepts pipeline:social-daily and rejects unknown pipelines", async () => {
    const budgetSpy = { calls: 0 };
    // #6503 — no fixture goal to plant: addGoal loads the D1 store
    // (migration-0092's nine built-ins) and appends.
    const agent = new ScheduledAgent(makeCtx() as any, makeEnv(budgetSpy));
    const created = await agent.addGoal({
      id: "my-pipeline",
      name: "My pipeline",
      cron: "0 9 * * 1-5",
      operation: "pipeline:social-daily",
      budgetCents: 1,
      timeZone: "America/New_York",
      // #6861 slice 1: goal creation needs its recorded source.
      actor: "test-user",
    });
    expect(created.operation).toBe("pipeline:social-daily");
    await expect(
      agent.addGoal({
        id: "bad-pipeline",
        name: "Bad pipeline",
        cron: "0 9 * * 1-5",
        operation: "pipeline:unknown",
        budgetCents: 1,
      }),
    ).rejects.toThrow(/Unknown operation/);
  });

  it("an unknown pipeline operation seeded directly fails closed without createJob", async () => {
    const db = new SocialFaultD1();
    await seedBrief(db, "2026-10-26", "Morning brief.");
    const budgetSpy = { calls: 0 };
    const { agent, env } = await plantedAgent(
      [pipelineGoal({ id: "weird", operation: "pipeline:nope" })],
      budgetSpy,
      db,
    );
    const tick = await agent.onCron(env);
    expect(tick.jobsCreated).toBe(0);
    expect(tick.jobsSkipped).toBe(1);
    expect(tick.errors.join(" ")).toMatch(/unknown pipeline/);
    expect(createJob).not.toHaveBeenCalled();
  });

  it("single-operation goals still go through createJob, untouched by the pipeline branch", async () => {
    const db = new SocialFaultD1();
    const budgetSpy = { calls: 0 };
    const { agent, env } = await plantedAgent(
      [
        pipelineGoal({ enabled: false }),
        {
          id: "hunt",
        name: "Hunt",
        // No timeZone → UTC read of all five fields (#4235). 13:00Z
        // matches now.
        cron: "0 13 * * *",
        operation: "search.query",
        budgetCents: 100,
        enabled: true,
      },
      ],
      budgetSpy,
      db,
    );
    const tick = await agent.onCron(env);
    expect(createJob).toHaveBeenCalledTimes(1);
    expect(tick.jobsCreated).toBe(1);
  });

  it("does NOT rewire daily-social-post: it still runs the social.publish path", async () => {
    const db = new SocialFaultD1();
    await seedBrief(db, "2026-10-26", "Morning brief.");
    const budgetSpy = { calls: 0 };
    const { agent, env } = await plantedAgent(
      [
        {
          id: "daily-social-post",
        name: "Daily social post",
        cron: "0 9 * * 1-5",
        timeZone: "America/New_York",
        operation: "social.publish",
        budgetCents: 1,
        enabled: true,
      },
      ],
      budgetSpy,
      db,
    );
    const tick = await agent.onCron(env);
    expect(tick.jobsCreated).toBe(1);
    expect(createJob).not.toHaveBeenCalled();
    const stores = createSocialStoresFromEnv(env)!;
    expect((await stores.ledger.getDraft("2026-10-26", "x"))?.status).toBe("dry-run-posted");
  });

  it("a run whose record does not land is a tick error, not a silent success (issue 6293)", async () => {
    // The firing itself succeeds; only the record fails to land —
    // the D1 write into job_run_records throws, so recordJobRun
    // returns false and the tick names the missing record instead
    // of reporting jobsCreated 1 with no error and no row anywhere.
    // (Before #6926 the same pin failed the ledger post by leaving
    // ORCHESTRATOR_AGENT unbound; the write home is D1 now, so the
    // failure is injected at the D1 insert.)
    const ctx = makeCtx();
    const budgetSpy = { calls: 0 };
    // #6503 — the goal is planted in D1 (the "goals" KV key is dead);
    // the record write fails at the D1 insert (FailingJobRunRecordD1).
    // The brief and the pipeline's social tables live in that same
    // D1 (#7385); only the job_run_records insert is faulted.
    const db = new FailingJobRunRecordD1();
    await seedBrief(db, "2026-10-26", "Morning brief.");
    const env = makeEnv(budgetSpy, { ORCHESTRATOR_AGENT: undefined, AGENT_DB: db });
    await plantGoals(db, [pipelineGoal()]);
    const agent = new ScheduledAgent(ctx as any, env);
    const tick = await agent.onCron(env);
    expect(tick.jobsCreated).toBe(1);
    expect(tick.errors.join(" ")).toMatch(/run record did not land/);
  });
});
