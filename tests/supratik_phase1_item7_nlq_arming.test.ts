// @vitest-environment node
/**
 * Issue #3121 (SupraTik phase 1, item 7) — the NLQ arming re-point,
 * LAST (NLQ lowest priority).
 *
 * What this pins:
 *  1. ScheduledAgent's NLQ scheduling port arms LOCALLY: a schedule
 *     through the port lands on this host's SDK scheduler (the
 *     stubbed `schedule`), and no fetch goes to the orchestrator.
 *  2. ScheduledAgent's full-shape executor deps
 *     (`agentScheduleExecutorDepsForDo`) create a goal with DIRECT
 *     local calls: the harness env carries NO SCHEDULED_AGENT
 *     namespace at all, so a door hop would throw — the goal lands
 *     in the D1 store and the ledger row records the action.
 *  3. ScheduledAgent's asyncJobsContext wires the REAL NLQ ports
 *     (the item-5 fail-closed stubs are gone); routeRequest still
 *     throws (not NLQ, not moved).
 *  4. ScheduledAgent's nlqPortsContext ensureTables creates
 *     mas_reports (the NLQ screen read-back table, via the ORM
 *     schema ensure) and returns this host's sql.
 *  5. The orchestrator's NLQ scheduling port arms REMOTELY: a
 *     schedule through it calls the ScheduledAgent stub's `schedule`
 *     and never the orchestrator's own SDK method.
 *  6. The orchestrator's capability builder uses remote inputs: an
 *     sdk list reads the remote host's alarms, an sdk create arms
 *     through the remote stub and writes the D1 record, and a goal
 *     list rides the D1 goal service (issue #7320 slice 2 moved
 *     goal CRUD off the ScheduledAgent door; only trigger still
 *     rides the door, because firing stays on the DO).
 *  7. Source pins: the orchestrator's nlqPortsContext binds the
 *     remote stub (not `this.schedule`); ScheduledAgent owns the
 *     NLQ binding + the full-shape builder.
 *
 * Harness: the item-5 pattern — mocked `agents` /
 * `@cloudflare/ai-chat` bases, real agents over in-memory SQLite +
 * MockD1, SDK schedule methods stubbed on the instance, the
 * cross-host stubs in-process (item-2 pattern).
 */
import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("@cloudflare/ai-chat", () => ({
  AIChatAgent: class MockAIChatAgent {
    ctx: any;
    env: any;
    constructor(ctx: any, env: any) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));
vi.mock("agents", () => ({
  routeAgentRequest: async () => null,
  Agent: class MockAgent {
    ctx: any;
    env: any;
    constructor(ctx: any, env: any) {
      this.ctx = ctx;
      this.env = env;
    }
    async onStart() {}
    async schedule(_when: unknown, _callback: string, _payload?: unknown, _options?: unknown) {
      return { id: "mock-schedule" };
    }
    async scheduleEvery(_intervalSeconds: number, _callback: string, _payload?: unknown) {
      return { id: "mock-schedule" };
    }
  },
}));

import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { ScheduledAgent } from "../src/agents/scheduled-agent";
import { OrchestratorWorkerHost as OrchestratorAgent } from "../src/supra/supravia/adapters/orchestratorWorkerHost";
import { PortThink } from "../src/actors/thinkAdapter";

// The mocked `agents` base never reaches Think: the real
// `@cloudflare/think` Think class sits between PortThink and the
// SDK Agent, so `super.onStart` in ScheduledAgent.onStart has
// nothing to resolve to under the mocks. Stand in for the SDK
// lifecycle hook on the parent prototype (production resolves it
// through the real Agent).
(PortThink.prototype as unknown as Record<string, unknown>).onStart = async () => {};
import { MockD1Database } from "./mock-d1";
import { createD1JobRunRecordDb, D1JobRunRecordStore   } from "@supra/flo/data/adapters/d1JobRunRecordAdapter";
import { createD1UnifiedSchedulePorts } from "../src/supra/supratik/adapters/createUnifiedSchedulePorts";
import { executeAgentScheduleAction } from "../src/services/agentScheduleCapability";

/** Minimal exec-only SqlStorage over in-memory SQLite (cf. item-5 file). */
class SqliteTestStorage {
  readonly sqlite = new DatabaseSync(":memory:");
  exec(query: string, ...params: unknown[]): unknown[] {
    const stmt = this.sqlite.prepare(query);
    if (/^\s*(SELECT|PRAGMA)/i.test(query)) {
      return stmt.all(...(params as never[])) as unknown[];
    }
    // The queue adapters read `rowsWritten` off the exec result
    // (claim / reap guards) — a bare [] would make every guarded
    // write read as 0 rows and silently no-op.
    const info = stmt.run(...(params as never[]));
    const out = [] as unknown[] & { rowsWritten?: number };
    out.rowsWritten = Number(info.changes);
    return out;
  }
}

function makeScheduledHarness() {
  const store = new Map<string, unknown>();
  const sql = new SqliteTestStorage();
  const ctx = {
    id: "scheduled-default",
    storage: {
      get: async (k: string) => (store.has(k) ? store.get(k) : undefined),
      put: async (k: string, v: unknown) => void store.set(k, v),
      delete: async (k: string) => void store.delete(k),
      sql,
    },
  };
  const alarms: Array<Record<string, unknown>> = [];
  const forwarded: Request[] = [];
  const d1 = new MockD1Database();
  // NOTE: no SCHEDULED_AGENT namespace in this env on purpose —
  // the direct-call goals path must work without any door binding
  // (a door hop would throw "DO namespace binding is not
  // configured"). The ORCHESTRATOR_AGENT fetch stub stands in for
  // the audit funnel (best-effort posts from the audit adapter).
  const env = {
    AGENT_DB: d1,
    ORCHESTRATOR_AGENT: {
      idFromName: (name: string) => name,
      get: () => ({
        fetch: async (req: Request) => {
          forwarded.push(req);
          return new Response(JSON.stringify({ ok: true }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        },
      }),
    },
    IAAA_PDP_ENABLED: "0",
    // A configured budget threshold, so a 500-cent goal create
    // does not trip the fail-closed "no threshold configured"
    // approval (the 3122 harness's CONFIG does the same).
    AGENT_SCHEDULE_BUDGET_THRESHOLD_CENTS: "10000",
  } as any;
  const agent = new ScheduledAgent(ctx as any, env);
  (agent as any).listSchedules = vi.fn(async () => [...alarms]);
  (agent as any).getScheduleById = vi.fn(async (id: string) => alarms.find((a) => a.id === id));
  (agent as any).cancelSchedule = vi.fn(async (id: string) => {
    const i = alarms.findIndex((a) => a.id === id);
    if (i < 0) return false;
    alarms.splice(i, 1);
    return true;
  });
  const scheduleCalls: Array<{ when: unknown; callback: string; payload: unknown }> = [];
  (agent as any).schedule = vi.fn(async (when: unknown, callback: string, payload?: unknown) => {
    scheduleCalls.push({ when, callback, payload });
    const id = `alarm-armed-${callback}`;
    alarms.push({ id, callback, payload });
    return { id, callback, payload };
  });
  (agent as any).scheduleEvery = vi.fn(
    async (intervalSeconds: number, callback: string, payload?: unknown) => {
      const id = `alarm-armed-${callback}`;
      alarms.push({ id, callback, payload, intervalSeconds });
      return { id, callback, payload, intervalSeconds };
    },
  );
  (agent as any).internal_reconcileScheduledTasks = vi.fn(async () => {});
  const audits: Array<[string, string, Record<string, unknown>]> = [];
  (agent as any).audit = (type: string, agentName: string, payload: Record<string, unknown>) => {
    audits.push([type, agentName, payload]);
  };
  return { agent, store, sql, d1, alarms, forwarded, scheduleCalls, audits };
}

function makeOrchestratorHarness() {
  const store = new Map<string, unknown>();
  const sql = new SqliteTestStorage();
  const ctx = {
    id: { toString: () => "orchestrator-test" },
    storage: {
      get: async (k: string) => (store.has(k) ? store.get(k) : undefined),
      put: async (k: string, v: unknown) => void store.set(k, v),
      delete: async (k: string) => void store.delete(k),
      sql,
    },
  } as any;
  const d1 = new MockD1Database();
  // The fake ScheduledAgent stub: the SDK scheduler surface (the
  // remote arming target) + the door surface (goal ops + pipeline
  // status, already remote). Every call is recorded.
  const remoteScheduleCalls: Array<{ when: unknown; callback: string; payload: unknown }> = [];
  const remoteAlarms: Array<Record<string, unknown>> = [
    { id: "remote-alarm-1", callback: "autonomousMarketScreen", payload: { userLogin: "owner" } },
  ];
  const doorGoals = [{ id: "door-goal-1", name: "Door goal", operation: "resource.rollup_daily" }];
  const scheduledStub = {
    schedule: vi.fn(async (when: unknown, callback: string, payload?: unknown) => {
      remoteScheduleCalls.push({ when, callback, payload });
      const id = `remote-alarm-${callback}`;
      remoteAlarms.push({ id, callback, payload });
      return { id, callback, payload };
    }),
    scheduleEvery: vi.fn(async (intervalSeconds: number, callback: string, payload?: unknown) => {
      remoteScheduleCalls.push({ when: intervalSeconds, callback, payload });
      const id = `remote-alarm-${callback}`;
      remoteAlarms.push({ id, callback, payload, intervalSeconds });
      return { id, callback, payload, intervalSeconds };
    }),
    cancelSchedule: vi.fn(async (id: string) => {
      const i = remoteAlarms.findIndex((a) => a.id === id);
      if (i < 0) return false;
      remoteAlarms.splice(i, 1);
      return true;
    }),
    listSchedules: vi.fn(async () => [...remoteAlarms]),
    getScheduleById: vi.fn(async (id: string) => remoteAlarms.find((a) => a.id === id)),
    listGoals: vi.fn(async () => [...doorGoals]),
    addGoal: vi.fn(async (goal: unknown) => goal),
    removeGoal: vi.fn(async () => true),
    setGoalEnabled: vi.fn(async () => true),
    triggerGoal: vi.fn(async () => ({ ok: true })),
    getPipelineJobStatus: vi.fn(async () => ({ definition: null })),
  };
  const env = {
    AGENT_DB: d1,
    SCHEDULED_AGENT: {
      idFromName: (name: string) => name,
      get: () => scheduledStub,
    },
    ORCHESTRATOR_AGENT: {
      idFromName: (name: string) => name,
      get: () => ({
        fetch: async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
      }),
    },
    IAAA_PDP_ENABLED: "0",
    // Same configured budget threshold as the scheduler harness
    // (see the comment there).
    AGENT_SCHEDULE_BUDGET_THRESHOLD_CENTS: "10000",
    // The start-paused control defaults to paused (a created
    // schedule arms nothing until resumed); turn it off so the
    // sdk create below arms through the remote stub.
    AGENT_SCHEDULE_START_PAUSED: "0",
  } as any;
  const agent: any = Object.create(OrchestratorAgent.prototype);
  agent.ctx = ctx;
  agent.env = env;
  agent.broadcast = vi.fn();
  const ownScheduleCalls: Array<{ when: unknown; callback: string }> = [];
  agent.listSchedules = vi.fn(async () => []);
  agent.getScheduleById = vi.fn(async () => undefined);
  agent.cancelSchedule = vi.fn(async () => true);
  agent.schedule = vi.fn(async (when: unknown, callback: string) => {
    ownScheduleCalls.push({ when, callback });
    return { id: "orch-sched-stub" };
  });
  agent.scheduleEvery = vi.fn(async () => ({ id: "orch-sched-every-stub" }));
  agent.audit = vi.fn();
  return {
    agent,
    store,
    sql,
    d1,
    scheduledStub,
    remoteScheduleCalls,
    remoteAlarms,
    ownScheduleCalls,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

const PRINCIPAL = { login: "owner", agentId: "agent-1" };

describe("SupraTik phase 1 item 7 — NLQ arming re-point (#3121)", () => {
  it("ScheduledAgent's NLQ scheduling port arms locally, with no orchestrator fetch", async () => {
    const { agent, forwarded, scheduleCalls } = makeScheduledHarness();
    const port = (agent as any).nlqSchedulingPort();
    const armed = await port.schedule(new Date(Date.now() + 3_600_000), "autonomousMarketScreen", {
      userLogin: "owner",
    });
    expect(armed.id).toBeTruthy(); // #7838 D1 alarm id
    expect(scheduleCalls).toHaveLength(0); // #7838 D1 arm, no SDK schedule
    const listed = (await port.listSchedules()).filter((s: any) => s.id === armed.id);
    expect(listed).toHaveLength(1);
    expect(listed[0].id).toBe(armed.id);
    expect(await port.cancelSchedule(armed.id)).toBe(true);
    expect((await port.listSchedules()).filter((s: any) => s.id === armed.id)).toHaveLength(0);
    expect(forwarded).toHaveLength(0);
  });

  it("ScheduledAgent's full-shape deps create a goal with direct local calls — no door binding", async () => {
    const { agent, d1 } = makeScheduledHarness();
    const deps = (agent as any).agentScheduleExecutorDepsForDo();
    // The PDP is orthogonal to item 7 (pinned in the IAAA + 3122
    // suites): the harness overrides it with an allow-all, exactly
    // as the 3122 store-integration harness does, so this test pins
    // the adapters + the builder, not authorization.
    deps.pdp = async () => ({ enforced: true as const, allowed: true as const });
    // The full shape (unlike the goals-only loop-tool deps): sdk +
    // goals + stages are all present.
    expect(deps.stores.sdk).toBeDefined();
    expect(deps.stores.goals).toBeDefined();
    expect(deps.stores.stages).toBeDefined();
    const out = await executeAgentScheduleAction(
      deps as never,
      {
        action: "create",
        kind: "goal",
        principal: PRINCIPAL,
        tenantId: "primary",
        operation: "resource.rollup_daily",
        goal: {
          id: "item7-test-goal",
          name: "Item 7 test goal",
          cron: "0 7 * * *",
          operation: "resource.rollup_daily",
          budgetCents: 500,
        },
      } as never,
    );
    expect(out.ok).toBe(true);
    // The goal landed in the D1 store via the direct local call —
    // no SCHEDULED_AGENT namespace exists in this env, so a door
    // hop would have thrown "DO namespace binding is not configured".
    const goals = await (agent as any).getGoals();
    expect(goals.map((g: { id: string }) => g.id)).toContain("item7-test-goal");
    // The action recorded its ledger row in D1.
    const rows = await new D1JobRunRecordStore(createD1JobRunRecordDb(d1 as never)).listRecent(10);
    expect(rows.some((r) => r.operation === "agent.schedule.create")).toBe(true);
  });

  it("ScheduledAgent's asyncJobsContext wires the real NLQ ports; routeRequest still throws", async () => {
    const { agent, scheduleCalls } = makeScheduledHarness();
    const ctx = (agent as any).asyncJobsContext();
    const port = ctx.nlqSchedulingPort();
    const armed = await port.schedule(new Date(Date.now() + 3_600_000), "sendScheduledReminder", {
      userLogin: "owner",
    });
    expect(armed.id).toBeTruthy(); // #7838 D1 alarm id
    expect(scheduleCalls).toHaveLength(0); // #7838 D1 arm, no SDK schedule
    const screenPort = ctx.copilotStockScreenPort();
    expect(typeof screenPort.runScreen).toBe("function");
    expect(() => ctx.routeRequest()).toThrow("async-job port is not wired on this host");
  });

  it("ScheduledAgent's nlqPortsContext ensureTables does not create mas_reports (#7893 D1 only)", async () => {
    const { agent, sql } = makeScheduledHarness();
    const returned = (agent as any).nlqPortsContext().ensureTables();
    expect(returned).toBe(sql);
    const rows = sql.exec(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='mas_reports'",
    ) as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(0); // reports live in D1 agent_reports, no DO mas_reports ensure
  });

  it("the orchestrator's NLQ scheduling port arms remotely, never on its own SDK", async () => {
    const { agent, scheduledStub, remoteScheduleCalls, ownScheduleCalls } =
      makeOrchestratorHarness();
    const port = agent.nlqSchedulingPort();
    const armed = await port.schedule(new Date(Date.now() + 3_600_000), "autonomousMarketScreen", {
      userLogin: "owner",
    });
    expect(armed.id).toBe("remote-alarm-autonomousMarketScreen");
    expect(scheduledStub.schedule).toHaveBeenCalledTimes(1);
    expect(remoteScheduleCalls).toHaveLength(1);
    expect(remoteScheduleCalls[0]).toMatchObject({ callback: "autonomousMarketScreen" });
    // The orchestrator's own SDK schedule was never called.
    expect(ownScheduleCalls).toHaveLength(0);
    const listed = await port.listSchedules();
    expect(listed.map((s: { id: string }) => s.id)).toContain("remote-alarm-1");
  });

  it("the orchestrator's capability builder reads/arms remotely; goal list rides the D1 service, not the door", async () => {
    const { agent, d1, scheduledStub, remoteScheduleCalls } = makeOrchestratorHarness();
    const deps = agent.agentScheduleExecutorDeps();
    // Same PDP override as the goal-create test above (see the
    // comment there): authorization is orthogonal to item 7.
    deps.pdp = async () => ({ enforced: true as const, allowed: true as const });
    // Sdk list unions the remote host's live alarms.
    const listed = await executeAgentScheduleAction(
      deps as never,
      {
        action: "list",
        kind: "sdk",
        principal: PRINCIPAL,
        tenantId: "primary",
      } as never,
    );
    expect(listed.ok).toBe(true);
    expect(
      ((listed as { schedule?: Array<{ id: string }> }).schedule ?? []).map((s) => s.id),
    ).toContain("remote-alarm-1");
    // Sdk create arms through the remote stub (monthly interval:
    // at the default monthly floor, so the floor check passes)
    // and writes the D1 record.
    const created = await executeAgentScheduleAction(
      deps as never,
      {
        action: "create",
        kind: "sdk",
        principal: PRINCIPAL,
        tenantId: "primary",
        callback: "autonomousMarketScreen",
        timing: { type: "interval", intervalSeconds: 3_000_000 },
        payload: { userLogin: "owner" },
      } as never,
    );
    expect(created.ok).toBe(true);
    // An interval timing arms via scheduleEvery (not schedule).
    expect(scheduledStub.scheduleEvery).toHaveBeenCalledTimes(1);
    expect(scheduledStub.schedule).not.toHaveBeenCalled();
    expect(remoteScheduleCalls[0]).toMatchObject({ callback: "autonomousMarketScreen" });
    const records = await createD1UnifiedSchedulePorts({ d1: d1 as never }).unifiedSchedules.list();
    expect(records.some((r) => r.callback === "autonomousMarketScreen")).toBe(true);
    // Goal list rides the D1 goal service now (issue #7320 slice 2):
    // no door call, and the empty store seeds the built-in goals
    // from config — the door's fixture goal is not in the answer.
    const goals = await executeAgentScheduleAction(
      deps as never,
      {
        action: "list",
        kind: "goal",
        principal: PRINCIPAL,
        tenantId: "primary",
      } as never,
    );
    expect(goals.ok).toBe(true);
    expect(scheduledStub.listGoals).not.toHaveBeenCalled();
    const goalIds = ((goals as { schedule?: Array<{ id: string }> }).schedule ?? []).map(
      (s) => s.id,
    );
    expect(goalIds).not.toContain("door-goal-1");
    expect(goalIds.length).toBeGreaterThan(0);
  });

  it("source pins: the arming binding lives on ScheduledAgent; the orchestrator's is remote", () => {
    const orch = readFileSync("src/supra/supravia/adapters/orchestratorWorkerHost.ts", "utf8");
    const sched = readFileSync("src/agents/scheduled-agent.ts", "utf8");
    // The orchestrator's nlqPortsContext binds the remote stub.
    expect(orch).toContain("const schedule = this.scheduledAgentSchedule();");
    expect(orch).toContain("schedule.schedule(when, callback, payload, options)");
    // The capability's alarms + runCallback resolve remotely.
    expect(orch).toContain("makeScheduleAlarmsPort(this.scheduledAgentSchedule(),");
    expect(orch).toContain("makeRunScheduleCallback(this.scheduledAgentCallbacks())");
    // #7606: the NLQ binding + full-shape builder live in the
    // SupraTik doors, not the agent file.
    const nlqDoor = readFileSync("src/supra/supratik/doors/nlq.ts", "utf8");
    expect(nlqDoor).toContain("nlqPortsContext(this: ScheduledAgentRuntime): CopilotPortsDeps {");
    expect(nlqDoor).toContain(
      "agentScheduleExecutorDepsForDo(this: ScheduledAgentRuntime): AgentScheduleExecutorDeps {",
    );
    expect(nlqDoor).toContain("goals: this.goalScheduleAdapter(),");
    expect(sched).not.toContain("nlqPortsContext");
    // The async-job NLQ stubs are gone.
    expect(sched).not.toContain("the NLQ ports move in item 7.");
  });
});
