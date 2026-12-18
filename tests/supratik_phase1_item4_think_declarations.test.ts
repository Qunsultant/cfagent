// @vitest-environment node
/**
 * Issue #3121 (SupraTik phase 1, item 4) — the Think declarations for
 * observe + copilot moved into ScheduledAgent's getScheduledTasks.
 *
 * What this pins:
 *  1. ScheduledAgent.getScheduledTasks declares the observe task and
 *     the copilot task (alongside the pipeline declarations) when the
 *     instance holds a screener execution context and the copilot
 *     flag is on; with no context, neither is declared; with the
 *     flag off, the copilot task is absent and the flag_off
 *     non-declaration signal is audited.
 *  2. The observe handler records the occurrence on THIS host's
 *     storage (ledger + audit) and never dispatches the scan.
 *  3. The copilot handler dispatches through the execute port: the
 *     firing probe lands on this host's storage, the wrapper records
 *     the D1 ledger row here (live kill-switch), and the execution
 *     args (login + task identity) cross to the orchestrator stub.
 *  4. OrchestratorAgent.getScheduledTasks declares nothing now.
 *  5. The orchestrator's `executeCopilotCycle` entry point writes
 *     the firing probe to ITS storage first (boundary 2 — the one
 *     the status route reads) and then runs the cycle core; a throw
 *     in the core propagates (the entry point is deliberately
 *     non-recording — the caller already recorded).
 *  6. ScheduledAgent.service triggers re-reconcile the declared tasks
 *     (#3899 RC1: a cold start landing after the stored context
 *     exists re-evaluates the declaration).
 *
 * Harness: the item-3 pattern — mocked `agents` / `@cloudflare/
 * ai-chat` bases, real agents over in-memory SQLite + MockD1, SDK
 * schedule methods stubbed on the instance.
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
import { ScheduledAgent } from "../src/agents/scheduled-agent";
import { OrchestratorAgent } from "../src/agents/orchestrator";
import { PortThink } from "../src/actors/thinkAdapter";

// The mocked `agents` base never reaches Think: the real
// `@cloudflare/think` Think class sits between PortThink and the
// SDK Agent, so `super.onStart` in ScheduledAgent.onStart has
// nothing to resolve to under the mocks. Stand in for the SDK
// lifecycle hook on the parent prototype (production resolves it
// through the real Agent).
(PortThink.prototype as unknown as Record<string, unknown>).onStart = async () => {};
import { MockD1Database } from "./mock-d1";
import {
  createD1JobRunRecordDb,
  D1JobRunRecordStore,
} from "../src/data/d1JobRunRecordAdapter";
import {
  STOCK_COPILOT_CYCLE_FIRING_PROBE_KEY,
  STOCK_COPILOT_TASK_ID,
} from "../src/agents/orchestrator/scheduledTasksCopilot";
import {
  STRATEGY_SCAN_OBSERVE_LEDGER_KEY,
  STRATEGY_SCAN_OBSERVE_TASK_ID,
  type StrategyScanObserveOccurrence,
} from "../src/agents/orchestrator/scheduledTasksObserve";
import { TradingPlatformRegistry } from "../src/trading";
import { InMemoryCommercialAdapter } from "../src/data/inMemoryCommercialAdapter";
import { BROKER_ENVIRONMENT_SETTING_KEY } from "../src/trading";

/** Minimal exec-only SqlStorage over in-memory SQLite (cf. item-3 file). */
class SqliteTestStorage {
  readonly sqlite = new DatabaseSync(":memory:");
  exec(query: string, ...params: unknown[]): unknown[] {
    const stmt = this.sqlite.prepare(query);
    if (/^\s*(SELECT|PRAGMA)/i.test(query)) {
      return stmt.all(...(params as never[])) as unknown[];
    }
    stmt.run(...(params as never[]));
    return [];
  }
}

const EXECUTION_CONTEXT_KEY = "screener:execution-context";

function makeScheduledHarness(opts: {
  context?: Record<string, unknown>;
  copilotFlag?: string;
} = {}) {
  const store = new Map<string, unknown>();
  if (opts.context) store.set(EXECUTION_CONTEXT_KEY, opts.context);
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
  const d1 = new MockD1Database();
  const audits: Array<[string, string, Record<string, unknown>]> = [];
  const env = {
    AGENT_DB: d1,
    STOCK_COPILOT_PAPER_ENABLED: opts.copilotFlag ?? "1",
    ORCHESTRATOR_AGENT: {
      idFromName: (name: string) => name,
      get: () => ({
        fetch: async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
      }),
    },
    IAAA_PDP_ENABLED: "0",
  } as any;
  const agent = new ScheduledAgent(ctx as any, env);
  (agent as any).listSchedules = vi.fn(async () => []);
  (agent as any).schedule = vi.fn(async () => ({ id: "mock-schedule" }));
  (agent as any).scheduleEvery = vi.fn(async () => ({ id: "mock-schedule" }));
  (agent as any).audit = (
    type: string,
    agentName: string,
    payload: Record<string, unknown>,
  ) => {
    audits.push([type, agentName, payload]);
  };
  return { agent, store, sql, d1, audits, env };
}

function copilotTaskCtx(scheduledFor: number) {
  return {
    taskId: STOCK_COPILOT_TASK_ID,
    scheduledFor,
    scheduledForDate: new Date(scheduledFor),
    occurrenceKey: "item4-occ-1",
    idempotencyKey: "item4-idem-1",
    schedule: "every 30 minutes",
    scheduleKind: "interval" as const,
  };
}

function observeTaskCtx() {
  // :35 UTC — the observe task's phase pin.
  const scheduledFor = Date.UTC(2026, 10, 8, 6, 35);
  return {
    taskId: STRATEGY_SCAN_OBSERVE_TASK_ID,
    scheduledFor,
    scheduledForDate: new Date(scheduledFor),
    occurrenceKey: "occ-0001",
    idempotencyKey: "idem-0001",
    schedule: "every 1 hour",
    scheduleKind: "interval" as const,
  };
}

async function latestLedgerRow(d1: MockD1Database, jobId: string) {
  return new D1JobRunRecordStore(createD1JobRunRecordDb(d1 as never)).latestByJob(jobId);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SupraTik phase 1 item 4 — Think declarations on ScheduledAgent (#3121)", () => {
  it("getScheduledTasks declares observe + copilot when the context is stored and the flag is on", async () => {
    const { agent } = makeScheduledHarness({
      context: { userLogin: "venus", environment: "PROD" },
    });
    const tasks = await agent.getScheduledTasks();
    expect(tasks[STRATEGY_SCAN_OBSERVE_TASK_ID]).toBeDefined();
    expect(tasks[STRATEGY_SCAN_OBSERVE_TASK_ID].schedule).toBe("every 1 hour");
    expect(typeof tasks[STRATEGY_SCAN_OBSERVE_TASK_ID].handler).toBe("function");
    expect(tasks[STOCK_COPILOT_TASK_ID]).toBeDefined();
    expect(typeof tasks[STOCK_COPILOT_TASK_ID].handler).toBe("function");
  });

  it("getScheduledTasks declares neither without a stored screener context", async () => {
    const { agent } = makeScheduledHarness({});
    const tasks = await agent.getScheduledTasks();
    expect(tasks[STRATEGY_SCAN_OBSERVE_TASK_ID]).toBeUndefined();
    expect(tasks[STOCK_COPILOT_TASK_ID]).toBeUndefined();
  });

  it("flag off: the copilot task is absent and the flag_off signal is audited", async () => {
    const { agent, audits } = makeScheduledHarness({
      context: { userLogin: "venus", environment: "PROD" },
      copilotFlag: "0",
    });
    const tasks = await agent.getScheduledTasks();
    expect(tasks[STRATEGY_SCAN_OBSERVE_TASK_ID]).toBeDefined();
    expect(tasks[STOCK_COPILOT_TASK_ID]).toBeUndefined();
    expect(audits.map(([type]) => type)).toContain("stock_copilot.not_declared");
    expect(
      audits.find(([type]) => type === "stock_copilot.not_declared")?.[2],
    ).toMatchObject({ code: "flag_off" });
  });

  it("the observe handler records the occurrence on this host and never dispatches", async () => {
    const { agent, store, audits } = makeScheduledHarness({
      context: { userLogin: "venus", environment: "PROD" },
      copilotFlag: "0",
    });
    const tasks = await agent.getScheduledTasks();
    const task = tasks[STRATEGY_SCAN_OBSERVE_TASK_ID];
    if (!("handler" in task) || typeof task.handler !== "function") {
      throw new Error("expected handler-form observe task");
    }
    await task.handler(observeTaskCtx());
    expect((agent as any).schedule).not.toHaveBeenCalled();
    expect((agent as any).scheduleEvery).not.toHaveBeenCalled();
    const ledger = store.get(
      STRATEGY_SCAN_OBSERVE_LEDGER_KEY,
    ) as StrategyScanObserveOccurrence[];
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({
      taskId: STRATEGY_SCAN_OBSERVE_TASK_ID,
      occurrenceKey: "occ-0001",
      idempotencyKey: "idem-0001",
      phaseMinuteUtc: 35,
    });
    expect(audits.map(([type]) => type)).toContain("schedule.observe_occurrence");
    expect(
      audits.find(([type]) => type === "schedule.observe_occurrence")?.[2],
    ).toMatchObject({ userLogin: "venus", occurrenceKey: "occ-0001" });
  });

  it("the copilot handler runs the cycle directly on this host and records the ledger row here", async () => {
    const { agent, d1 } = makeScheduledHarness({
      context: { userLogin: "owner", environment: "TEST" },
    });
    const execute = vi.fn(async () => ({
      outcome: "success" as const,
      descriptor: "cycle complete: no trade",
    }));
    // Issue #7215 — the handler's execute port is the direct
    // executor now, not the orchestrator RPC. (The probe write is
    // the direct executor's own contract — see the next test.)
    (agent as any).executeCopilotCycleDirect = execute;
    const tasks = await agent.getScheduledTasks();
    const task = tasks[STOCK_COPILOT_TASK_ID];
    if (!("handler" in task) || typeof task.handler !== "function") {
      throw new Error("expected handler-form copilot task");
    }
    const scheduledFor = Date.now();
    await task.handler(copilotTaskCtx(scheduledFor));
    // The cycle ran in process with the resolved login + task
    // identity — nothing crossed to an orchestrator stub.
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledWith({
      userLogin: "owner",
      taskId: STOCK_COPILOT_TASK_ID,
      scheduledFor,
      occurrenceKey: "item4-occ-1",
      idempotencyKey: "item4-idem-1",
    });
    // The wrapper recorded the run in the D1 ledger from this host.
    const row = await latestLedgerRow(d1, STOCK_COPILOT_TASK_ID);
    expect(row).not.toBeNull();
    expect(row!.outcome).toBe("success");
  });

  it("executeCopilotCycleDirect writes the probe on this host first, then runs the core", async () => {
    const { agent, store } = makeScheduledHarness({
      context: { userLogin: "owner", environment: "TEST" },
    });
    // The core runs against this host's settings (the #4001 shape):
    // selection resolves from the settings map, then the platform
    // construction throws — the throw must propagate (the direct
    // executor is non-recording, like the orchestrator entry point).
    const settings = new Map<string, string>([
      ["stock_copilot:sessions", "pre_market,regular,after_hours,exto"],
      ["stock_copilot:universe", "NASDAQ100"],
      [BROKER_ENVIRONMENT_SETTING_KEY, "TEST"],
    ]);
    (agent as any).readSettingRaw = (key: string) => settings.get(key) ?? null;
    (agent as any).env.STOCK_COPILOT_AROUND_THE_CLOCK = "true";
    vi.spyOn(TradingPlatformRegistry, "getPlatform").mockImplementation(() => {
      throw new Error("Trading platform registry unavailable.");
    });
    const scheduledFor = Date.now();
    await expect(
      (agent as any).executeCopilotCycleDirect({
        userLogin: "owner",
        taskId: STOCK_COPILOT_TASK_ID,
        scheduledFor,
        occurrenceKey: "item4-occ-3",
        idempotencyKey: "item4-idem-3",
      }),
    ).rejects.toThrow("Trading platform registry unavailable.");
    // Boundary 1 — the probe was written on this host's storage
    // BEFORE the core threw, so the status route can see it.
    const probe = store.get(STOCK_COPILOT_CYCLE_FIRING_PROBE_KEY) as
      | Record<string, unknown>
      | undefined;
    expect(probe).toBeDefined();
    expect(probe!.taskId).toBe(STOCK_COPILOT_TASK_ID);
    expect(probe!.scheduledFor).toBe(scheduledFor);
    expect(probe!.occurrenceKey).toBe("item4-occ-3");
  });

  it("OrchestratorAgent.getScheduledTasks declares nothing now", async () => {
    const agent: any = Object.create(OrchestratorAgent.prototype);
    agent.ctx = {
      storage: {
        sql: new SqliteTestStorage(),
        get: async () => ({ userLogin: "venus", environment: "PROD" }),
        put: async () => {},
      },
    };
    agent.env = { STOCK_COPILOT_PAPER_ENABLED: "1" } as any;
    expect(await agent.getScheduledTasks()).toEqual({});
  });

  it("executeCopilotCycle writes the probe on the orchestrator first, then runs the core", async () => {
    const sql = new SqliteTestStorage();
    const kv = new Map<string, unknown>();
    const d1 = new MockD1Database();
    const agent: any = Object.create(OrchestratorAgent.prototype);
    agent.ctx = {
      storage: {
        sql,
        get: async (key: string) => kv.get(key),
        put: async (key: string, value: unknown) => void kv.set(key, value),
      },
    };
    agent.env = {
      AGENT_DB: d1,
      STOCK_COPILOT_PAPER_ENABLED: "1",
      STOCK_COPILOT_AROUND_THE_CLOCK: "true",
    } as any;
    agent.audit = vi.fn();
    // The core runs against a hand-built copilot context (the #4001
    // shape): selection resolves from the settings map + an empty
    // commercial store, then the platform construction throws — the
    // throw must propagate (the entry point is non-recording).
    const settings = new Map<string, string>([
      ["stock_copilot:sessions", "pre_market,regular,after_hours,exto"],
      ["stock_copilot:universe", "NASDAQ100"],
      [BROKER_ENVIRONMENT_SETTING_KEY, "TEST"],
    ]);
    agent.scheduledTasksCopilotContext = () => ({
      env: agent.env,
      agentCtx: agent.ctx,
      getScreenerExecutionContext: async () => ({
        userLogin: "owner",
        environment: "TEST" as const,
      }),
      getOrm: () => undefined,
      readSettingRaw: (key: string) => settings.get(key) ?? null,
      commercial: new InMemoryCommercialAdapter(),
      audit: (type: string, _agent: string, payload: Record<string, unknown>) => {
        agent.audit(type, _agent, payload);
      },
    });
    vi.spyOn(TradingPlatformRegistry, "getPlatform").mockImplementation(() => {
      throw new Error("Trading platform registry unavailable.");
    });
    const scheduledFor = Date.now();
    await expect(
      agent.executeCopilotCycle({
        userLogin: "owner",
        taskId: STOCK_COPILOT_TASK_ID,
        scheduledFor,
        occurrenceKey: "item4-occ-2",
        idempotencyKey: "item4-idem-2",
      }),
    ).rejects.toThrow("Trading platform registry unavailable.");
    // Boundary 2 — the probe was written on the orchestrator's
    // storage BEFORE the core threw, so the status route can see it.
    const probe = kv.get(STOCK_COPILOT_CYCLE_FIRING_PROBE_KEY) as
      | Record<string, unknown>
      | undefined;
    expect(probe).toBeDefined();
    expect(probe!.taskId).toBe(STOCK_COPILOT_TASK_ID);
    expect(probe!.scheduledFor).toBe(scheduledFor);
    expect(probe!.occurrenceKey).toBe("item4-occ-2");
  });

  it("service triggers re-reconcile the declared tasks (#3899 RC1)", async () => {
    const { agent } = makeScheduledHarness({
      context: { userLogin: "venus", environment: "PROD" },
    });
    const reconcile = vi.fn(async () => {});
    (agent as any).internal_reconcileScheduledTasks = reconcile;
    await agent.runServiceTriggers();
    expect(reconcile).toHaveBeenCalledTimes(1);
  });
});
