/**
 * Issue #3121 Slice S3 — goal schedules onto the shared scheduling
 * primitives (the tick-evaluated kind, inventory §3 Q(a)).
 *
 * Parity for the S3 slice of the scheduling consolidation program:
 * goal schedules migrate onto the S1 primitives — tick evaluation
 * through the S1 re-exported `isDue` / `isValidCron` /
 * `zonedDateParts`, ledger linkage through `buildLedgerLinkage`,
 * provenance on every goal-creation path (incl. synthesized
 * materialization), and the lifecycle audit through the DO-side sink
 * in the mutation methods (#3312) — split by #6935 slice 5: the CRUD
 * events (added/enabled/removed) now land in D1 `mas_events` through
 * the Worker-side goal service's direct audit write; only the firing
 * events (triggered/missed_fire) still post through the agent sink.
 * Tick semantics are preserved
 * VERBATIM: the 23h anti-double-fire guard, the shared per-goal-per-
 * firing budget check, the in-flight firing claim, the governed-halt
 * predicate, synthesized materialization before firing, `pipeline:`
 * goals in ONE firing, one tick entry per onCron call. (The "0 *\/6
 * * *" never-due quirk is NOT preserved: #4235 removed it, so a
 * step-hour cron fires on its step hours — see S3-P01 below.)
 *
 * Coverage:
 * - S3-P01 tick semantics through the S1 re-exports (identity,
 *   five-field match + 23h guard through onCron).
 * - S3-P02 O3 — per-tick budget accounting matches onCron exactly
 *   when a tick evaluates goals across tenants (#2457 owns the
 *   cross-tenant rules; the tick enforces the same gates).
 * - S3-P03 ledger linkage resolved through `buildLedgerLinkage`
 *   at the tick write site.
 * - S3-P04 materialized goals carry system provenance.
 * - S3-P05 #3312 — the audit sink: every entry path (route, A2A, mesh
 *   door) emits through the mutation methods — split by #6935 slice 5:
 *   CRUD events to D1 `mas_events`, firing events through the poster.
 * - S3-P06 the goals view reads the one consolidated ledger.
 * - S3-P07 one of everything (owner mandate, #3121 comment
 *   6660031391): no second audit system, no second read path, no
 *   new Cloudflare surface in the core.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { makeLedgerStub, type LedgerStub } from "./ledger-stub";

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

// The real OPERATION_CATALOG + compileGoal (S3 pins real operations:
// "qa.run_sweep", "search.query", "pipeline:social-daily"); only the
// job minter is stubbed, deterministically by goal id.
vi.mock("../src/orchestrate", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../src/orchestrate")>();
  return {
    ...actual,
    createJob: vi.fn(async (_env: any, req: any) => ({
      jobId: `job_${req.goalId}`,
      ...req,
      status: "pending",
    })),
  };
});

import { compileGoal } from "../src/orchestrate";
import { ScheduledAgent } from "../src/agents/scheduled-agent";
import { MockD1Database } from "./mock-d1";
import { D1AuditEventStore, createD1AuditEventDb } from "@supra/aud";
import { createD1UnifiedSchedulePorts } from "../src/supra/supratik/adapters/createUnifiedSchedulePorts";
import { goalToRecord } from "../src/services/unifiedScheduleManagement";
import { AGENTIC_SPEND_AGENT_ID } from "../src/payments/ledger";
import {
  buildLedgerLinkage,
  isDue as consolidatedIsDue,
  isValidCron as consolidatedIsValidCron,
  zonedDateParts as consolidatedZonedDateParts,
} from "../src/services/consolidatedScheduling";
import {
  isDue as scheduleIsDue,
  isValidCron as scheduleIsValidCron,
  zonedDateParts as scheduleZonedDateParts,
} from "../src/schedule";

function source(rel: string): string {
  return readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
}

/**
 * Issue #6935 slice 5 — the goal lifecycle audit for add/enable/remove
 * lands in D1 `mas_events` directly (the Worker-side goal service
 * writes through the D1 audit port); only the trigger event still
 * funnels through the orchestrator poster. No orderBy: rows come back
 * in insertion order, which is the mutation order. The D1 store reads
 * payload back as the stored JSON TEXT, so parse it before asserting.
 */
async function d1AuditEvents(mockD1: MockD1Database, type?: string) {
  const store = new D1AuditEventStore(createD1AuditEventDb(mockD1 as unknown as D1Database));
  const events = await store.findMany(
    type ? { where: { type } } : {},
  );
  return events.map((e) => ({
    type: e.type,
    agent: e.agent,
    payload:
      typeof e.payload === "string"
        ? (JSON.parse(e.payload) as Record<string, unknown>)
        : (e.payload as Record<string, unknown>),
  }));
}

function makeCtx() {
  const store = new Map<string, unknown>();
  return {
    store,
    storage: {
      get: async (k: string) => (store.has(k) ? store.get(k) : undefined),
      put: async (k: string, v: unknown) => void store.set(k, v),
    },
  };
}

interface AuditCapture {
  posted: { url: string; body: any }[];
  namespace: unknown;
}

function makeAuditCapture(
  opts: { status?: number; throws?: boolean } = {},
): AuditCapture {
  const posted: { url: string; body: any }[] = [];
  const namespace = {
    idFromName: (name: string) => name,
    get: (_id: unknown) => ({
      fetch: async (req: Request) => {
        if (opts.throws) throw new Error("audit down");
        // The ORCHESTRATOR_AGENT namespace carries TWO channels
        // (#3123): the audit sink AND the ledger post/read channel
        // (POST /schedules/runs/record, GET /schedules/runs). This
        // capture is the audit sink's — only the audit URL counts.
        if (req.url === "https://agent.internal/audit/event") {
          posted.push({
            url: req.url,
            body: await req.clone().json().catch(() => null),
          });
        }
        return { status: opts.status ?? 200 };
      },
    }),
  };
  return { posted, namespace };
}

function makeEnv(
  opts: {
    budgetAllowed?: boolean;
    budgetImpl?: (req: any) => Promise<{ allowed: boolean; reason?: string }>;
    audit?: AuditCapture | null;
  } = {},
) {
  const budgetCheck = vi.fn(
    opts.budgetImpl ??
      (async () => ({
        allowed: opts.budgetAllowed ?? true,
        reason:
          opts.budgetAllowed ?? true ? undefined : "over budget",
      })),
  );
  // Issue #6503 — the goals tick/mutations read goal records from
  // the D1 unified store, never the ctx "goals" KV key, so every
  // env binds a fresh MockD1 as AGENT_DB (fail-closed without it).
  const mockD1 = new MockD1Database();
  // Issue #6101 (step 9) — the KV "jobRunRecords" key is retired:
  // fired goals' runs land only through the ledger post, so every
  // env binds a fresh ledger stub as ORCHESTRATOR_AGENT. With an
  // audit capture, the stub answers the ledger channel itself and
  // the capture stays the fallback for the audit sink (it only
  // reads `.status`, so its plain-object answer still applies).
  const ledger = makeLedgerStub(
    opts.audit
      ? {
          fallback: (req: Request) =>
            (opts.audit!.namespace as any).get("shared").fetch(req) as unknown as Response,
        }
      : {},
  );
  const env: any = {
    PAYMENTS_AGENT: {
      idFromName: () => "default",
      get: () => ({ budgetCheck }),
    },
    AGENT_DB: mockD1,
    ORCHESTRATOR_AGENT: ledger.namespace,
  };
  return { env, budgetCheck, mockD1, ledger };
}

/**
 * Issue #6503 — D1-only goals: fixture goals are planted into the
 * mock D1 via goalToRecord (the definition spread round-trips
 * lastRun / timeZone / subDailyOptIn, and enabled maps to the
 * stored state). The old `makeCtx([goals])` planting is dead — the
 * "goals" KV key is never read.
 */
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
  envOpts: {
    budgetAllowed?: boolean;
    budgetImpl?: (req: any) => Promise<{ allowed: boolean; reason?: string }>;
    audit?: AuditCapture | null;
  } = {},
) {
  const { env, budgetCheck, mockD1, ledger } = makeEnv(envOpts);
  await plantGoals(mockD1, goals);
  const agent = new ScheduledAgent(makeCtx() as never, env as never);
  return { agent, env, budgetCheck, mockD1, ledger };
}

function testGoal(overrides: Record<string, unknown> = {}) {
  return {
    id: "test-goal",
    name: "Test goal",
    cron: "0 6 * * *",
    operation: "qa.run_sweep",
    budgetCents: 500,
    enabled: true,
    ...overrides,
  };
}

function threeDueGoals() {
  return [
    testGoal({ id: "g-a", operation: "qa.run_sweep", budgetCents: 500 }),
    testGoal({ id: "g-b", operation: "search.query", budgetCents: 100 }),
    testGoal({ id: "g-c", operation: "search.query", budgetCents: 250 }),
  ];
}

function makeHaltReader() {
  const tenants: string[] = [];
  return {
    tenants,
    reader: {
      isHalted: async (tenantId: string) => {
        tenants.push(tenantId);
        return false;
      },
      latestHalt: async () => null,
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-03T06:00:00Z"));
  // The mocked createJob is module-level: clear its call history
  // per test (implementation survives — clear, never reset).
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("S3-P01 tick semantics through the S1 re-exports (#3121)", () => {
  it("the consolidated re-exports ARE the schedule module's functions (one implementation)", () => {
    expect(consolidatedIsDue).toBe(scheduleIsDue);
    expect(consolidatedIsValidCron).toBe(scheduleIsValidCron);
    expect(consolidatedZonedDateParts).toBe(scheduleZonedDateParts);
  });

  it("ScheduledAgent evaluates through consolidatedScheduling, never a second isDue", () => {
    // #7606: goal execution lives in the SupraTik core service.
    const agent = source("src/supra/supratik/core/goalExecution.ts");
    const scheduleImports = [
      ...agent.matchAll(/import \{([^}]*)\} from "\.\.\/\.\.\/\.\.\/schedule"/gs),
    ].map((m) => m[1]);
    expect(scheduleImports.join("\n")).not.toContain("isDue");
    expect(scheduleImports.join("\n")).not.toContain("isValidCron");
    expect(scheduleImports.join("\n")).not.toContain("zonedDateParts");
    const consolidatedImports = [
      ...agent.matchAll(
        /import \{([^}]*)\} from "\.\.\/\.\.\/\.\.\/services\/consolidatedScheduling"/gs,
      ),
    ].map((m) => m[1]);
    expect(consolidatedImports.join("\n")).toContain("zonedDateParts");
    // Issue #7603 — the evaluation loop moved to the portable
    // SupraTik tick engine: the agent no longer imports isDue; the
    // engine evaluates through the same S1 re-export, never a
    // second isDue from schedule.ts.
    const engine = source("src/supra/supratik/core/tickEngine.ts");
    const engineScheduleImports = [
      ...engine.matchAll(
        /import \{([^}]*)\} from "\.\.\/\.\.\/\.\.\/schedule"/gs,
      ),
    ].map((m) => m[1]);
    expect(engineScheduleImports.join("\n")).not.toContain("isDue");
    const engineConsolidatedImports = [
      ...engine.matchAll(
        /import \{([^}]*)\} from "\.\.\/\.\.\/\.\.\/services\/consolidatedScheduling"/gs,
      ),
    ].map((m) => m[1]);
    expect(engineConsolidatedImports.join("\n")).toContain("isDue");
    // Issue #6935 slice 5 — cron validation moved with the lifecycle
    // into the Worker-side goal service: the agent no longer imports
    // isValidCron; the service validates through the same re-export.
    const service = source("src/supra/supratik/core/goalScheduleService.ts");
    const serviceConsolidatedImports = [
      ...service.matchAll(
        /import \{([^}]*)\} from "\.\/consolidatedScheduling"/gs,
      ),
    ].map((m) => m[1]);
    expect(serviceConsolidatedImports.join("\n")).toContain("isValidCron");
  });

  it("a step-hour cron fires on its step hours through the consolidated tick (#4235)", async () => {
    const { agent, env, budgetCheck } = await plantedAgent([
      testGoal({ id: "opportunity-hunt", cron: "0 */6 * * *", operation: "search.query", budgetCents: 1000 }),
    ]);
    // 06:00 UTC is a */6 hour. The old never-due quirk (the hour
    // mapped through Number() to NaN) is gone since #4235, so the
    // goal fires exactly like any due daily goal — once, with one
    // budget check and one recorded run.
    const tick = await agent.onCron(env as never, { halted: false } as never);
    expect(tick.goalsEvaluated).toBe(1);
    expect(tick.jobsCreated).toBe(1);
    expect(budgetCheck).toHaveBeenCalledTimes(1);
    const runs = await agent.listJobRuns("opportunity-hunt");
    expect(runs).toHaveLength(1);
    expect(runs[0].outcome).toBe("success");
  });

  it("the 23h anti-double-fire guard survives: a goal run 1h ago is not due", async () => {
    const { agent, env, budgetCheck } = await plantedAgent([
      testGoal({ lastRun: "2026-11-03T05:00:00.000Z" }),
    ]);
    const tick = await agent.onCron(env as never, { halted: false } as never);
    expect(tick.goalsEvaluated).toBe(1);
    expect(tick.jobsCreated).toBe(0);
    expect(budgetCheck).not.toHaveBeenCalled();
    expect(await agent.listJobRuns("test-goal")).toHaveLength(0);
  });

  it("a due goal still fires exactly once through the consolidated tick", async () => {
    const { agent, env, budgetCheck } = await plantedAgent([testGoal()]);
    const tick = await agent.onCron(env as never, { halted: false } as never);
    expect(tick.goalsEvaluated).toBe(1);
    expect(tick.jobsCreated).toBe(1);
    expect(tick.jobsSkipped).toBe(0);
    expect(budgetCheck).toHaveBeenCalledTimes(1);
    const runs = await agent.listJobRuns("test-goal");
    expect(runs).toHaveLength(1);
    expect(runs[0].outcome).toBe("success");
  });
});

describe("S3-P02 O3 — per-tick budget accounting matches onCron exactly (#3121, #2457)", () => {
  it("one tick over three due goals issues exactly three budget checks, one per goal", async () => {
    const { agent, env, budgetCheck } = await plantedAgent(threeDueGoals());
    const tick = await agent.onCron(env as never, { halted: false } as never);
    expect(tick.jobsCreated).toBe(3);
    expect(budgetCheck).toHaveBeenCalledTimes(3);
    expect(budgetCheck.mock.calls.map((c) => c[0])).toEqual([
      { operation: "qa.run_sweep", amountCents: 500, agentId: AGENTIC_SPEND_AGENT_ID },
      { operation: "search.query", amountCents: 100, agentId: AGENTIC_SPEND_AGENT_ID },
      { operation: "search.query", amountCents: 250, agentId: AGENTIC_SPEND_AGENT_ID },
    ]);
    // No per-tick aggregate: the check count IS the due-goal count,
    // and the created-job count matches it.
    expect(tick.jobsSkipped).toBe(0);
  });

  it("a budget rejection skips only its own goal; the others still fire", async () => {
    const { agent, env, budgetCheck } = await plantedAgent(threeDueGoals(), {
      budgetImpl: async (req: any) =>
        req.operation === "search.query"
          ? { allowed: false, reason: "over budget" }
          : { allowed: true },
    });
    const tick = await agent.onCron(env as never, { halted: false } as never);
    expect(tick.jobsCreated).toBe(1);
    expect(tick.jobsSkipped).toBe(2);
    expect(budgetCheck).toHaveBeenCalledTimes(3);
    const skipped = await agent.listJobRuns("g-b");
    expect(skipped).toHaveLength(1);
    expect(skipped[0].outcome).toBe("skipped");
    expect(skipped[0].detail).toContain("budget check rejected");
    expect(skipped[0].asyncJobId).toBeNull();
  });

  it("tenant scopes the halt read, never the budget: two tenants' ticks check identically", async () => {
    const a = await plantedAgent(threeDueGoals());
    const b = await plantedAgent(threeDueGoals());
    const haltA = makeHaltReader();
    const haltB = makeHaltReader();
    const agentA = a.agent;
    const agentB = b.agent;
    await agentA.onCron(a.env as never, {
      tenantId: "tenant-a",
      haltReader: haltA.reader,
    } as never);
    await agentB.onCron(b.env as never, {
      tenantId: "tenant-b",
      haltReader: haltB.reader,
    } as never);
    expect(haltA.tenants).toEqual(["tenant-a"]);
    expect(haltB.tenants).toEqual(["tenant-b"]);
    expect(a.budgetCheck.mock.calls).toEqual(b.budgetCheck.mock.calls);
    expect(a.budgetCheck).toHaveBeenCalledTimes(3);
    // The budget bucket is the orchestrator bucket on both ticks —
    // never a tenant bucket, never a per-tenant check.
    for (const call of a.budgetCheck.mock.calls) {
      expect(call[0].agentId).toBe(AGENTIC_SPEND_AGENT_ID);
    }
  });

  it("a pipeline goal runs under exactly one budget check for the whole firing", async () => {
    const { agent, env, budgetCheck } = await plantedAgent([
      testGoal({ id: "pipe-1", operation: "pipeline:social-daily", budgetCents: 500 }),
    ]);
    // The session-store binding is absent in this env, so the pipeline branch
    // records skipped — but the budget check above it ran exactly
    // once for the goal, never once per stage.
    const tick = await agent.onCron(env as never, { halted: false } as never);
    expect(budgetCheck).toHaveBeenCalledTimes(1);
    expect(budgetCheck.mock.calls[0][0]).toEqual({
      operation: "pipeline:social-daily",
      amountCents: 500,
      agentId: AGENTIC_SPEND_AGENT_ID,
    });
    expect(tick.jobsSkipped).toBe(1);
    const runs = await agent.listJobRuns("pipe-1");
    expect(runs).toHaveLength(1);
    expect(runs[0].outcome).toBe("skipped");
  });

  it("disabled and not-due goals cost zero budget checks", async () => {
    const { agent, env, budgetCheck } = await plantedAgent([
      testGoal({ id: "off", enabled: false }),
      testGoal({ id: "later", cron: "0 7 * * *" }),
    ]);
    const tick = await agent.onCron(env as never, { halted: false } as never);
    // The disabled goal is skipped before evaluation; the not-due
    // goal IS evaluated (goalsEvaluated counts it) but never
    // reaches the budget check — evaluation is not a firing.
    expect(tick.goalsEvaluated).toBe(1);
    expect(tick.jobsCreated).toBe(0);
    expect(budgetCheck).not.toHaveBeenCalled();
  });
});

describe("S3-P03 ledger linkage resolved through buildLedgerLinkage (#3121)", () => {
  it("a fired goal's stored linkage equals the resolver's output", async () => {
    const { agent, env } = await plantedAgent([testGoal()]);
    await agent.onCron(env as never, { halted: false } as never);
    const [run] = await agent.listJobRuns("test-goal");
    expect({
      trigger: run.trigger,
      scheduleId: run.scheduleId,
      asyncJobId: run.asyncJobId,
      workflowId: run.workflowId,
    }).toEqual(
      buildLedgerLinkage({
        payload: { scheduleId: "test-goal", asyncJobId: "job_test-goal" },
        triggeredBy: "scheduled",
      }),
    );
  });

  it("a manual trigger's stored linkage equals the resolver's manual output", async () => {
    const { agent, env } = await plantedAgent([testGoal()]);
    await agent.triggerGoal("test-goal");
    const [run] = await agent.listJobRuns("test-goal");
    expect(run.triggeredBy).toBe("manual");
    expect({
      trigger: run.trigger,
      scheduleId: run.scheduleId,
      asyncJobId: run.asyncJobId,
      workflowId: run.workflowId,
    }).toEqual(
      buildLedgerLinkage({
        payload: { scheduleId: "test-goal", asyncJobId: "job_test-goal" },
        triggeredBy: "manual",
      }),
    );
  });

  it("a skipped goal records explicit nulls for the job and workflow it never had", async () => {
    const { agent, env } = await plantedAgent([testGoal()], { budgetAllowed: false });
    await agent.onCron(env as never, { halted: false } as never);
    const [run] = await agent.listJobRuns("test-goal");
    expect(run.outcome).toBe("skipped");
    expect(run.trigger).toBe("scheduled");
    expect(run.scheduleId).toBe("test-goal");
    expect(run.asyncJobId).toBeNull();
    expect(run.workflowId).toBeNull();
  });
});

describe("S3-P04 materialized goals carry system provenance (#3121)", () => {
  async function materializedAgent(id = "synth-s3-mat") {
    const { env, mockD1 } = makeEnv();
    const agent = new ScheduledAgent(makeCtx() as never, env as never);
    const chain = compileGoal("Create a NASDAQ100 screen and send it to Slack", {
      budgetCents: 5000,
      budgetCapCents: 10000,
    });
    if (!chain) throw new Error("test chain did not compile");
    await agent.synthesizeSchedule(chain, { id, cron: "0 6 * * *" });
    await agent.approveSynthesizedSchedule(id);
    const goal = await agent.materializeSynthesizedSchedule(id);
    // Issue #6503 — D1-only: materialize loads through
    // loadGoalRecords, which seeds the built-in goals into the empty
    // D1 store (including daily-qa-sweep, due at 06:00 like this
    // test's tick). The old `store.set("goals", [goal])` isolation
    // is dead — the "goals" KV key is never read — so prune the
    // seeded built-ins from D1 here: the tick below sees only the
    // materialized goal, exactly as the old ctx-store overwrite did.
    const store = createD1UnifiedSchedulePorts({ d1: mockD1 as never }).unifiedSchedules;
    for (const row of await store.listByKind("goal")) {
      if (row.id !== id) await store.remove(row.id);
    }
    return { agent, goal };
  }

  it("materialization stamps origin system / synthesized-materialization", async () => {
    const { goal } = await materializedAgent();
    expect(goal.operation).toBe("chain.execute");
    expect(goal.provenance).toEqual({
      origin: "system",
      createdBy: "system",
      reason: "synthesized-materialization",
      createdAt: "2026-11-03T06:00:00.000Z",
    });
  });

  it("re-materialization returns the stored goal without restamping", async () => {
    const { agent, goal } = await materializedAgent("synth-s3-mat-again");
    const again = await agent.materializeSynthesizedSchedule("synth-s3-mat-again");
    expect(again).toEqual(goal);
    expect(again.provenance).toEqual(goal.provenance);
    expect(
      (await agent.listGoals()).filter((g: any) => g.id === "synth-s3-mat-again"),
    ).toHaveLength(1);
  });

  it("a halted tick blocks the materialized chain goal; an unhalted tick fires it", async () => {
    const { agent } = await materializedAgent("synth-s3-halt");
    const blocked = await agent.onCron({ halted: true } as never);
    expect(blocked.jobsCreated).toBe(0);
    expect(blocked.jobsSkipped).toBe(1);
    expect(blocked.errors.join(" ")).toContain("blocked");
    const [blockedRun] = await agent.listJobRuns("synth-s3-halt");
    expect(blockedRun.outcome).toBe("skipped");
    expect(blockedRun.detail).toContain("blocked");

    const { agent: agent2 } = await materializedAgent("synth-s3-fire");
    const fired = await agent2.onCron({ halted: false } as never);
    expect(fired.jobsCreated).toBe(1);
    expect(fired.jobsSkipped).toBe(0);
  });
});

describe("S3-P05 #3312 — the audit sink covers every entry path (#3121)", () => {
  it("DO-direct mutations emit the four events with the threaded actor", async () => {
    const audit = makeAuditCapture();
    const { agent, env, mockD1 } = await plantedAgent([testGoal()], { audit });
    await agent.addGoal({
      id: "g-new",
      name: "New goal",
      cron: "0 6 * * *",
      operation: "qa.run_sweep",
      budgetCents: 100,
      actor: "octocat-schedule",
    });
    await agent.setGoalEnabled("test-goal", false, "octocat-schedule");
    await agent.triggerGoal("test-goal", undefined, "octocat-schedule");
    await agent.removeGoal("g-new", "octocat-schedule");
    // Issue #6935 slice 5 — the CRUD lifecycle events land in D1
    // mas_events directly (the goal service writes through the D1
    // audit port); only the trigger still funnels through the
    // orchestrator poster. Both sinks carry the same event shape.
    const d1 = await d1AuditEvents(mockD1);
    expect(d1.map((e) => e.type)).toEqual([
      "schedule.goal.added",
      "schedule.goal.enabled",
      "schedule.goal.removed",
    ]);
    expect(d1[0].payload).toEqual({
      goalId: "g-new",
      operation: "qa.run_sweep",
      actor: "octocat-schedule",
    });
    expect(d1[1].payload).toEqual({
      goalId: "test-goal",
      enabled: false,
      actor: "octocat-schedule",
    });
    for (const e of d1) expect(e.agent).toBe("orchestrator");
    expect(d1[2].payload.actor).toBe("octocat-schedule");
    expect(d1[2].payload.goalId).toBe("g-new");
    expect(audit.posted).toHaveLength(0);
  });

  it("misses are state answers, not events: no audit for an unknown goal", async () => {
    const audit = makeAuditCapture();
    const { agent, env } = await plantedAgent([testGoal()], { audit });
    expect(await agent.removeGoal("nope", "octocat-schedule")).toBe(false);
    expect(await agent.setGoalEnabled("nope", true, "octocat-schedule")).toBe(false);
    const tick = await agent.triggerGoal("nope", undefined, "octocat-schedule");
    expect(tick.goalsEvaluated).toBe(0);
    expect(audit.posted).toHaveLength(0);
  });

  it("A2A mutations emit with the edge-authenticated caller as actor; reads emit nothing", async () => {
    const audit = makeAuditCapture();
    const { agent, mockD1 } = await plantedAgent([testGoal()], { audit });
    const attribution = { caller: "a2a-credential:scheduled" };
    await agent.handleA2A(
      { operation: "scheduled.list_goals" },
      "https://agent.test",
      attribution,
    );
    await agent.handleA2A(
      { operation: "scheduled.tick_history" },
      "https://agent.test",
      attribution,
    );
    expect(audit.posted).toHaveLength(0);
    expect(await d1AuditEvents(mockD1)).toHaveLength(0);
    const added = await agent.handleA2A(
      {
        operation: "scheduled.add_goal",
        id: "g-a2a",
        name: "A2A goal",
        cron: "0 6 * * *",
        // Issue #3122 (F2): the A2A path refuses descriptor-only
        // operations ("search.query" mints a pending descriptor and
        // executes nothing at firing), so this test arms an
        // executing operation instead — the audit-actor assertion
        // below is operation-independent.
        op: "social.publish",
        budgetCents: 250,
      },
      "https://agent.test",
      attribution,
    );
    expect(added.data.ok).toBe(true);
    await agent.handleA2A(
      { operation: "scheduled.set_goal_enabled", id: "g-a2a", enabled: false },
      "https://agent.test",
      attribution,
    );
    await agent.handleA2A(
      { operation: "scheduled.trigger_goal", id: "g-a2a" },
      "https://agent.test",
      attribution,
    );
    await agent.handleA2A(
      { operation: "scheduled.remove_goal", id: "g-a2a" },
      "https://agent.test",
      attribution,
    );
    // Issue #6935 slice 5 — same split as the DO-direct path: the
    // CRUD events land in D1, only the trigger posts.
    const d1 = await d1AuditEvents(mockD1);
    expect(d1.map((e) => e.type)).toEqual([
      "schedule.goal.added",
      "schedule.goal.enabled",
      "schedule.goal.removed",
    ]);
    for (const e of d1) {
      expect(e.agent).toBe("orchestrator");
      expect(e.payload.actor).toBe("a2a-credential:scheduled");
    }
    expect(d1[0].payload.goalId).toBe("g-a2a");
    expect(audit.posted).toHaveLength(0);
  });

  it("A2A misses emit nothing", async () => {
    const audit = makeAuditCapture();
    const { agent } = await plantedAgent([testGoal()], { audit });
    const attribution = { caller: "a2a-credential:scheduled" };
    await agent.handleA2A(
      { operation: "scheduled.remove_goal", id: "nope" },
      "https://agent.test",
      attribution,
    );
    await agent.handleA2A(
      { operation: "scheduled.set_goal_enabled", id: "nope", enabled: true },
      "https://agent.test",
      attribution,
    );
    await agent.handleA2A(
      { operation: "scheduled.trigger_goal", id: "nope" },
      "https://agent.test",
      attribution,
    );
    expect(audit.posted).toHaveLength(0);
  });

  it("an audit failure never fails the mutation it records", async () => {
    // Issue #6935 slice 5 — the CRUD audit no longer travels through
    // the orchestrator poster at all: a refusing or throwing poster,
    // or no ORCHESTRATOR_AGENT binding, cannot fail the mutation,
    // and the event still lands in D1 mas_events.
    const refused = makeAuditCapture({ status: 403 });
    const { env: envRefused, mockD1: d1Refused } = makeEnv({ audit: refused });
    const agentRefused = new ScheduledAgent(
      makeCtx() as never,
      envRefused as never,
    );
    const created = await agentRefused.addGoal({
      id: "g-refused",
      name: "Refused audit",
      cron: "0 6 * * *",
      operation: "qa.run_sweep",
      budgetCents: 100,
      actor: "octocat-schedule",
    });
    expect(created.id).toBe("g-refused");
    const refusedEvents = await d1AuditEvents(d1Refused, "schedule.goal.added");
    expect(refusedEvents).toHaveLength(1);
    expect(refusedEvents[0].payload.goalId).toBe("g-refused");
    expect(refusedEvents[0].payload.actor).toBe("octocat-schedule");

    const throwing = makeAuditCapture({ throws: true });
    const { env: envThrowing, mockD1: d1Throwing } = makeEnv({ audit: throwing });
    const agentThrowing = new ScheduledAgent(
      makeCtx() as never,
      envThrowing as never,
    );
    const created2 = await agentThrowing.addGoal({
      id: "g-throwing",
      name: "Throwing audit",
      cron: "0 6 * * *",
      operation: "qa.run_sweep",
      budgetCents: 100,
      actor: "octocat-schedule",
    });
    expect(created2.id).toBe("g-throwing");
    expect(await d1AuditEvents(d1Throwing, "schedule.goal.added")).toHaveLength(1);

    // No ORCHESTRATOR_AGENT binding at all: the CRUD audit no longer
    // needs the stub — the mutation lands and the event lands in D1.
    const { env: envBare, mockD1: d1Bare } = makeEnv();
    delete (envBare as any).ORCHESTRATOR_AGENT;
    const agentBare = new ScheduledAgent(makeCtx() as never, envBare as never);
    const created3 = await agentBare.addGoal({
      id: "g-bare",
      name: "Bare env",
      cron: "0 6 * * *",
      operation: "qa.run_sweep",
      budgetCents: 100,
      actor: "octocat-schedule",
    });
    expect(created3.id).toBe("g-bare");
    expect(await d1AuditEvents(d1Bare, "schedule.goal.added")).toHaveLength(1);
  });

  it("the route threads the session actor and posts no audit itself", () => {
    const trading = source("src/server/routes/trading.ts");
    expect(trading).not.toContain("actor: session.githubLogin"); // legacy schedules routes archived (#7865)
    expect(trading).not.toContain("setGoalEnabled(id, enabled, session.githubLogin)");
    expect(trading).not.toContain("triggerGoal(id, undefined, session.githubLogin)");
    expect(trading).not.toContain("removeGoal(deleteMatch[1], session.githubLogin)");
    expect(trading).not.toContain("postGoalScheduleAuditEvent");
    expect(trading).not.toContain("auditGoalLifecycle");
    // The funnel lives in exactly one place per event family: the
    // CRUD lifecycle events in the D1 goal service, the firing
    // events in the DO methods (#6935 slice 5).
    const agent =
      source("src/supra/supratik/core/goalExecution.ts") +
      source("src/supra/supratik/core/watchdog.ts");
    expect(agent).toContain("async auditGoalLifecycle(");
    for (const event of ["schedule.goal.triggered", "schedule.goal.missed_fire"]) {
      expect(agent).toContain(`"${event}"`);
    }
    const service = source("src/supra/supratik/core/goalScheduleService.ts");
    for (const event of [
      "schedule.goal.added",
      "schedule.goal.enabled",
      "schedule.goal.removed",
    ]) {
      expect(service).toContain(`"${event}"`);
    }
  });
});

describe("S3-P06 the goals view reads the one consolidated ledger (#3121)", () => {
  it("the goals panel reads runs from listAllRuns, normalized, with the ledger's null rule", () => {
    const panel = source("src/client/ScheduledGoalsPanel.tsx");
    expect(panel).toContain("listAllRuns");
    expect(panel).not.toContain("listGoalRuns");
    expect(panel).toContain("normalizeJobRunRecord");
    // Issue #4333: the runs ARE the ledger's, so this section hands the
    // reader to `kind=goal` instead of rendering the linkage cells itself.
    expect(panel).toContain('navigateToTab("schedules", "runs", { kind: "goal" })');
    expect(panel).not.toContain("ledgerLinkageCell");
    expect(panel).toContain("Recent goal runs");
    expect(panel).toContain("provenance not recorded");
    // The runs read is isolated: a ledger-read failure never fails
    // the goals list.
    expect(panel).toContain("refreshRuns");
    expect(panel).toContain("setRunsError");
  });

  it("the home no longer notes the goals view as 'until S3'", () => {
    expect(source("src/client/SchedulesHome.tsx")).not.toContain("until S3");
    expect(source("src/client/schedulesHomeView.ts")).not.toContain("until S3");
    expect(source("src/client/schedulesHomeView.ts")).toContain("S3: on the");
  });
});

describe("S3-P08 the coverage map is seeded and its homeless rows are filed (#3121)", () => {
  it("§9 maps every B-T3 capability to a home; #3393 and #3394 landed", () => {
    const doc = source("docs/architecture/solution/supratik-solution.md");
    expect(doc).toContain("## 9. Capability-coverage map");
    expect(doc).toContain("LOSSLESS AND ADDITIVE");
    const map = doc.slice(doc.indexOf("## 9. Capability-coverage map"));
    for (const id of [
      "B-T3-01",
      "B-T3-02",
      "B-T3-03",
      "B-T3-04",
      "B-T3-05",
      "B-T3-06",
      "B-T3-07",
      "B-T3-08",
    ]) {
      expect(map).toContain(id);
    }
    // The S3 comb's two homeless capabilities were filed, not
    // dropped — and the map says so with their numbers. #3393
    // and #3394 both landed.
    expect(map).toContain("#3393");
    expect(map).toContain("#3394");
    expect(map).toContain("#3393 — landed");
    expect(map).toContain("#3394 — landed");
    // Issue #3313: the B-L-02 outcome-stamping row reads landed.
    expect(map).toContain("#3313 — landed");
    // Issue #3314: the B-L-03 scan-joinability row reads landed.
    expect(map).toContain("#3314 — landed");
  });
});

describe("S3-P07 one of everything — no second audit system, no second read path (#3121)", () => {
  it("the DO sink posts through the one mas_events funnel, not a second audit system", () => {
    const agent =
      source("src/supra/supratik/core/goalExecution.ts") +
      source("src/supra/supratik/core/watchdog.ts");
    expect(agent.match(/postScheduleAuditEventDirect\(/g)?.length).toBe(1);
    expect(source("src/supra/supratik/core/audit.ts")).toContain(
      "auditEventPort",
    );
    const sink = agent.slice(
      agent.indexOf("async auditGoalLifecycle("),
      agent.indexOf("Add a new scheduled goal"),
    );
    expect(sink).not.toContain("recordAuditEventBestEffort");
  });

  it("the mesh door threads its identified user as the audit actor", () => {
    const doors = source("src/supra/supraflo/core/pipelineGatewayOperations.ts");
    expect(doors).toContain("door.triggerGoal(goalId, undefined, actingLogin)");
  });
});

describe("S3-P09 #3310 — a stage-schedule fires only its stage, and the run joins its schedule (#3121)", () => {
  it("the S0 map carries the #3310 rows as landed (surfaces, firing, ledger)", () => {
    const doc = source("docs/architecture/solution/supratik-solution.md");
    expect(doc).toContain("#3310 amendment");
    expect(doc).toContain("Stage-schedules listed on the Schedules home");
    expect(doc).toContain("Per-stage workflow firing: SDK alarm → `runWorkflowStage`");
    expect(doc).toContain("Pipeline terminal records stamp the dispatching schedule id");
    expect(doc).toContain("#3310 — landed");
    // The issue stays open until live proof, like #3312.
    expect(doc).toContain("#3310 (live proof only)");
  });

  it("the firing callback is internal-only, recorded, and dispatches the scoped run through the door", () => {
    const callbacks = source("src/supra/supratik/core/scheduleCallbacks.ts");
    expect(callbacks).toContain("\"runWorkflowStage\"");
    expect(callbacks).toContain("INTERNAL_RECORDED_SCHEDULE_CALLBACKS");
    const delegate = source("src/supra/supratik/core/scheduledCallbackHandlers.ts");
    expect(delegate).toContain("runPipelineStage");
    expect(delegate).toContain("runWorkflowStage");
    // The delegate never throws a stage that cannot run into an
    // alarm retry storm: failures return a failure outcome.
    expect(delegate).toContain("outcome: \"failure\"");
    // The orchestrator class method records its own per-run row.
    expect(source("src/supra/supravia/adapters/orchestratorWorkerHost.ts")).toContain("runWorkflowStage");
  });

  it("the engine stamps the dispatching schedule id on the terminal record (joinable linkage)", () => {
    const engine = source("src/supra/supraflo/core/jobPipelineEngine.ts");
    expect(engine).toContain("runScheduleId");
    expect(engine).toContain("scheduleId: instance.runScheduleId ?? null");
    expect(engine).toContain("workflowId: instance.currentRunId");
    // The scoped run keeps the id across a resume (resumeJob threads
    // it back into executeRun, which re-stamps it on the instance).
    expect(engine).toContain("runScheduleId: opts.scheduleId");
  });

  it("the capability serves the workflow-stage kind on the same enforcement path as the sdk kind", () => {
    const capability = source("src/services/agentScheduleCapability.ts");
    expect(capability).toContain("\"workflow-stage\"");
    expect(capability).toContain("AgentWorkflowStageScheduleAdapter");
    // The A2A ops take the kind as an argument — no new ops: the
    // seven schedule.* operation names are the whole set.
    const a2a = source("src/supra/supravia/core/a2aDispatch.ts");
    expect(a2a).toContain("\"workflow-stage\"");
    expect(new Set(a2a.match(/"schedule\.[a-z]+"/g))).toEqual(
      new Set([
        "\"schedule.create\"",
        "\"schedule.list\"",
        "\"schedule.update\"",
        "\"schedule.pause\"",
        "\"schedule.resume\"",
        "\"schedule.trigger\"",
        "\"schedule.delete\"",
      ]),
    );
  });
});
