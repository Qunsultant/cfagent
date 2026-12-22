/**
 * Issue #3121 (SupraTik phase 1, item 2) — the alarm port + callback
 * dispatch bound to ScheduledAgent.
 *
 * What this pins (issue #7215 — the direct dispatch):
 *  1. Each moved callback method records exactly one D1 run row on
 *     this host (the wrapper's kill-switch / paused gate / ledger row)
 *     and then runs the domain execution DIRECTLY, in process, through
 *     the SupraTik seam (core modules, mocked here) — never through
 *     the orchestrator `executeScheduleCallback` RPC. The RPC mock
 *     stands only for the executions that still ride it.
 *  2. `runPipelineJobSchedule` stays direct (calls `runPipelineJob`,
 *     never RPCs) — unchanged.
 *  3. `retention` runs the entry point directly now (mocked here);
 *     the stub fetch to the orchestrator's trigger-retention route
 *     is gone — no request is forwarded at all.
 *  4. The binding guard gates the four account-scoped callbacks
 *     before any execution: a refusal records a skipped run and never
 *     executes. (The guard module is mocked here; the guard's own
 *     broker validation is covered by the account-binding suites.)
 *  5. The options duplicate-minute-slot suppression lives on this
 *     host now: a second firing in the same minute records a skip
 *     and never RPCs.
 *  6. The sweeps return their result objects: the async-job sweep
 *     sums the local leg (mocked) with the remote leg (RPC envelope);
 *     the ledger sweep still returns across the RPC envelope.
 *  7. The executions that still ride the RPC — autonomousOptionsAnalysis
 *     (#7217 blocker), expireStaleOrderDraft / sendScheduledReminder
 *     (host-DO tables), the executeAsyncJob remote leg and
 *     sweepStaleLedgerTasks (R2-dispatch blocker) — keep calling it.
 *
 * Harness: the item-1 pattern — mocked `agents` base, a real
 * ScheduledAgent over an in-memory SQLite SqlStorage + MockD1, SDK
 * schedule methods stubbed on the instance, and a recording
 * ORCHESTRATOR_AGENT namespace standing in for the shared instance.
 */
import { describe, it, expect, vi } from "vitest";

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
vi.mock("../src/services/scheduledTasks", () => ({
  ScheduledTasksService: vi.fn(),
}));
vi.mock("../src/supra/suprasec/core/audit/storageRetention", () => ({
  runStorageRetention: vi.fn(),
}));
vi.mock("@supra/aud", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@supra/aud")>()),
  verifyStoredAuditChainAndAlert: vi.fn(() => ({
    valid: true,
    brokenIndex: null,
    reason: null,
    alertRecorded: false,
  })),
  verifyStoredAuditChainAndAlertD1: vi.fn(async () => ({
    valid: true,
    brokenIndex: null,
    reason: null,
    alertRecorded: false,
  })),
}));
vi.mock("../src/supra/suprasec/core/identity/etradeOAuth", () => ({
  getStoredTokens: vi.fn(),
  isTokenExpiredEt: vi.fn(() => false),
  etradeIdentityFromLogin: vi.fn(async () => ({})),
}));

// The SupraTik seam is mocked: the dispatch tests pin that the host
// calls the direct module functions (and never the RPC) for the moved
// callbacks, not the domain work itself — the module functions' own
// behavior is covered by their suites. Every other barrel export
// stays real (importOriginal).
const mockExecuteResearchScheduleRun = vi.hoisted(() => vi.fn());
const mockRunWorkflowStage = vi.hoisted(() => vi.fn());
const mockAutoRenewETradeTokens = vi.hoisted(() => vi.fn());
const mockAutonomousMarketScreen = vi.hoisted(() => vi.fn());
const mockAutonomousGoalScreen = vi.hoisted(() => vi.fn());
const mockAutonomousStrategyDiscovery = vi.hoisted(() => vi.fn());
const mockCollectIvHistory = vi.hoisted(() => vi.fn());
const mockRunRetentionDirect = vi.hoisted(() => vi.fn());
const mockIsAsyncJobLocal = vi.hoisted(() => vi.fn());
const mockSweepStaleAsyncJobsOnHost = vi.hoisted(() => vi.fn());
vi.mock("../src/supra/supratik/core/callbacks", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../src/supra/supratik/core/callbacks")>();
  return {
    ...actual,
    runWorkflowStage: mockRunWorkflowStage,
    autoRenewETradeTokens: mockAutoRenewETradeTokens,
    autonomousMarketScreen: mockAutonomousMarketScreen,
    autonomousGoalScreen: mockAutonomousGoalScreen,
    autonomousStrategyDiscovery: mockAutonomousStrategyDiscovery,
    collectIvHistory: mockCollectIvHistory,
  };
});
vi.mock("../src/supra/supratik/core/research", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../src/supra/supratik/core/research")>();
  return { ...actual, executeResearchScheduleRun: mockExecuteResearchScheduleRun };
});
vi.mock("../src/supra/supratik/core/retention", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../src/supra/supratik/core/retention")>();
  return { ...actual, runRetentionDirect: mockRunRetentionDirect };
});
vi.mock("../src/supra/supratik/core/jobs", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../src/supra/supratik/core/jobs")>();
  return {
    ...actual,
    isAsyncJobLocal: mockIsAsyncJobLocal,
    sweepStaleAsyncJobsOnHost: mockSweepStaleAsyncJobsOnHost,
  };
});
// The retention provisioning gate is mocked on: the dispatch tests
// pin the entry-point call, not the membership check.
vi.mock("../src/supra/suprasec/core/authz/serviceDispatch", () => ({
  isPlatformServiceProvisioned: vi.fn(async () => true),
}));

// The binding guard is mocked (see the item-1 file): the dispatch
// tests pin the record + RPC, not the broker validation.
const mockEnforceScheduleBinding = vi.hoisted(() => vi.fn());
vi.mock("../src/agents/orchestrator/scheduleBindingGuard", () => ({
  enforceScheduleBinding: mockEnforceScheduleBinding,
  outcomeWithBinding: (outcome: any, binding: any) => ({
    ...outcome,
    brokerId: binding.brokerId,
    mode: binding.mode,
    ...(binding.modeSource ? { modeSource: binding.modeSource } : {}),
  }),
}));

import { DatabaseSync } from "node:sqlite";
import { ScheduledAgent } from "../src/agents/scheduled-agent";
import { MockD1Database } from "./mock-d1";
import {
  createD1JobRunRecordDb,
  D1JobRunRecordStore,
} from "../src/data/d1JobRunRecordAdapter";

/** Minimal exec-only SqlStorage over in-memory SQLite (cf. item-1 file). */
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

function makeAgentHarness(extraEnv: Record<string, unknown> = {}) {
  const store = new Map<string, unknown>();
  const sql = new SqliteTestStorage();
  const ctx = {
    id: "scheduled-default",
    storage: {
      get: async (k: string) => (store.has(k) ? store.get(k) : undefined),
      put: async (k: string, v: unknown) => void store.set(k, v),
      sql,
    },
  };
  const forwarded: Request[] = [];
  const executeScheduleCallback = vi.fn(
    async (_callback: string, _payload?: unknown) => ({
      outcome: { outcome: "success", descriptor: "mocked execution" },
    }),
  );
  const orchestratorNamespace = {
    idFromName: (name: string) => name,
    get: (_id: unknown) => ({
      fetch: async (req: Request) => {
        forwarded.push(req);
        return new Response(JSON.stringify({ ok: true, delegated: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
      executeScheduleCallback,
    }),
  };
  const d1 = new MockD1Database();
  d1.sqlite.prepare("UPDATE unified_schedules SET state = 'active' WHERE kind = 'internal'").run(); // #7654 seeded paused
  const env = {
    AGENT_DB: d1,
    ORCHESTRATOR_AGENT: orchestratorNamespace,
    IAAA_PDP_ENABLED: "0",
    ...extraEnv,
  } as any;
  mockEnforceScheduleBinding.mockResolvedValue({
    ok: true,
    tuple: { broker: "etrade", mode: "paper", accountType: "cash", accountId: "acct-1" },
  });
  mockExecuteResearchScheduleRun.mockResolvedValue({
    outcome: "success",
    descriptor: "mocked research run",
  });
  mockRunWorkflowStage.mockResolvedValue({
    outcome: "success",
    descriptor: "mocked workflow stage",
  });
  mockAutoRenewETradeTokens.mockResolvedValue(undefined);
  mockAutonomousMarketScreen.mockResolvedValue({
    outcome: "success",
    descriptor: "mocked market screen",
  });
  mockAutonomousGoalScreen.mockResolvedValue({
    outcome: "success",
    descriptor: "mocked goal screen",
  });
  mockAutonomousStrategyDiscovery.mockResolvedValue({
    outcome: "success",
    descriptor: "mocked strategy discovery",
  });
  mockCollectIvHistory.mockResolvedValue(undefined);
  mockRunRetentionDirect.mockResolvedValue(undefined);
  mockIsAsyncJobLocal.mockReturnValue(false);
  mockSweepStaleAsyncJobsOnHost.mockResolvedValue({ examined: 0, alerted: 0, reaped: 0 });
  const agent = new ScheduledAgent(ctx as any, env);
  (agent as any).listSchedules = vi.fn(async () => []);
  (agent as any).cancelSchedule = vi.fn(async () => true);
  (agent as any).getScheduleById = vi.fn(async () => undefined);
  (agent as any).schedule = vi.fn(async () => ({ id: "sched-stub-1" }));
  (agent as any).scheduleEvery = vi.fn(async () => ({ id: "sched-every-stub-1" }));
  return { agent, store, sql, forwarded, executeScheduleCallback, d1 };
}

async function listRunRows(d1: MockD1Database) {
  const store = new D1JobRunRecordStore(createD1JobRunRecordDb(d1 as never));
  return store.listRecent(10);
}

describe("SupraTik phase 1 item 2 — callback dispatch on ScheduledAgent (#3121)", () => {
  it("runPipelineJobSchedule records once and calls runPipelineJob directly — no execute RPC", async () => {
    const { agent, executeScheduleCallback, d1 } = makeAgentHarness();
    const runPipelineJob = vi.fn(async () => ({ jobId: "job-1", runId: "run-1", state: "ok" }));
    (agent as any).runPipelineJob = runPipelineJob;
    await agent.runPipelineJobSchedule(
      { jobId: "job-1", userLogin: "octocat", trigger: "scheduled" },
      { id: "sched-pipeline-1" },
    );
    expect(runPipelineJob).toHaveBeenCalledTimes(1);
    expect(runPipelineJob).toHaveBeenCalledWith("job-1", { userLogin: "octocat" });
    expect(executeScheduleCallback).not.toHaveBeenCalled();
    const rows = await listRunRows(d1);
    expect(rows).toHaveLength(1);
    expect(rows[0].operation).toBe("runPipelineJobSchedule");
    expect(rows[0].outcome).toBe("success");
  });

  it("runPipelineJobSchedule without a jobId throws before recording", async () => {
    const { agent, executeScheduleCallback, d1 } = makeAgentHarness();
    (agent as any).runPipelineJob = vi.fn();
    await expect(agent.runPipelineJobSchedule({ userLogin: "octocat" }, { id: "sched-pipeline-2" })).rejects.toThrow(
      /schedule callback payload is invalid/,
    );
    expect(executeScheduleCallback).not.toHaveBeenCalled();
    expect(await listRunRows(d1)).toHaveLength(0);
  });

  it("runResearchSchedule without a login records a skip and never RPCs", async () => {
    const { agent, executeScheduleCallback, d1 } = makeAgentHarness();
    await agent.runResearchSchedule({ jobId: "nightly-research" }, { id: "sched-research-1" });
    expect(executeScheduleCallback).not.toHaveBeenCalled();
    const rows = await listRunRows(d1);
    expect(rows).toHaveLength(1);
    expect(rows[0].operation).toBe("runResearchSchedule");
    expect(rows[0].outcome).toBe("skipped");
    expect(rows[0].detail).toMatch(/unowned scheduled research run/);
  });

  it("runResearchSchedule with a login resolves it into the direct module call — no RPC", async () => {
    const { agent, executeScheduleCallback, d1 } = makeAgentHarness();
    await agent.runResearchSchedule(
      { userLogin: "octocat", jobId: "nightly-research", trigger: "scheduled" },
      { id: "sched-research-2" },
    );
    expect(executeScheduleCallback).not.toHaveBeenCalled();
    expect(mockExecuteResearchScheduleRun).toHaveBeenCalledTimes(1);
    expect(mockExecuteResearchScheduleRun).toHaveBeenCalledWith(
      undefined,
      undefined,
      expect.anything(),
      expect.objectContaining({ userLogin: "octocat", jobId: "nightly-research" }),
    );
    const rows = await listRunRows(d1);
    expect(rows).toHaveLength(1);
    expect(rows[0].outcome).toBe("success");
  });

  it("autonomousMarketScreen records the guard's binding on the run row", async () => {
    const { agent, executeScheduleCallback, d1 } = makeAgentHarness();
    await agent.autonomousMarketScreen({ userLogin: "octocat", universe: "NASDAQ100" }, { id: "sched-screen-1" });
    expect(executeScheduleCallback).not.toHaveBeenCalled();
    expect(mockAutonomousMarketScreen).toHaveBeenCalledTimes(1);
    expect(mockAutonomousMarketScreen).toHaveBeenCalledWith(
      undefined,
      undefined,
      expect.anything(),
      expect.objectContaining({ userLogin: "octocat" }),
    );
    const rows = await listRunRows(d1);
    expect(rows).toHaveLength(1);
    expect(rows[0].operation).toBe("autonomousMarketScreen");
    expect(rows[0].outcome).toBe("success");
    expect((rows[0] as any).brokerId).toBe("etrade");
    expect((rows[0] as any).mode).toBe("paper");
  });

  it("a guard refusal records a skip and never executes (market screen)", async () => {
    const { agent, executeScheduleCallback, d1 } = makeAgentHarness();
    mockEnforceScheduleBinding.mockResolvedValueOnce({
      ok: false,
      code: "FAILURE_ACCOUNT_BINDING_MISSING",
      error: "Schedule payload carries no owner login.",
      resolved: { brokerId: "etrade", mode: "paper" },
    });
    await agent.autonomousMarketScreen({ universe: "NASDAQ100" }, { id: "sched-screen-2" });
    expect(executeScheduleCallback).not.toHaveBeenCalled();
    const rows = await listRunRows(d1);
    expect(rows).toHaveLength(1);
    expect(rows[0].outcome).toBe("skipped");
    expect(rows[0].detail).toMatch(/FAILURE_ACCOUNT_BINDING_MISSING/);
  });

  it("autonomousGoalScreen and autonomousStrategyDiscovery run directly — no RPC", async () => {
    const { agent, executeScheduleCallback, d1 } = makeAgentHarness();
    await agent.autonomousGoalScreen({ userLogin: "octocat", goalKind: "momentum" }, { id: "sched-goal-1" });
    await agent.autonomousStrategyDiscovery({ userLogin: "octocat" }, { id: "sched-discovery-1" });
    expect(executeScheduleCallback).not.toHaveBeenCalled();
    expect(mockAutonomousGoalScreen).toHaveBeenCalledTimes(1);
    expect(mockAutonomousGoalScreen).toHaveBeenCalledWith(
      undefined,
      undefined,
      expect.anything(),
      expect.objectContaining({ userLogin: "octocat" }),
    );
    expect(mockAutonomousStrategyDiscovery).toHaveBeenCalledTimes(1);
    expect(mockAutonomousStrategyDiscovery).toHaveBeenCalledWith(
      undefined,
      undefined,
      expect.anything(),
      expect.objectContaining({ userLogin: "octocat" }),
    );
    const rows = await listRunRows(d1);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.operation).sort()).toEqual([
      "autonomousGoalScreen",
      "autonomousStrategyDiscovery",
    ]);
  });

  it("autonomousOptionsAnalysis suppresses a duplicate firing in the same minute", async () => {
    const { agent, executeScheduleCallback, d1 } = makeAgentHarness();
    const payload = { userLogin: "octocat", thesis: "bullish", trigger: "scheduled" as const };
    await agent.autonomousOptionsAnalysis(payload, { id: "sched-options-1" });
    await agent.autonomousOptionsAnalysis(payload, { id: "sched-options-1" });
    expect(executeScheduleCallback).toHaveBeenCalledTimes(1);
    expect(executeScheduleCallback).toHaveBeenCalledWith(
      "autonomousOptionsAnalysis",
      expect.objectContaining({ userLogin: "octocat", thesis: "bullish" }),
    );
    const rows = await listRunRows(d1);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.outcome).sort()).toEqual(["skipped", "success"]);
    expect(rows.find((r) => r.outcome === "skipped")?.detail).toMatch(/duplicate minute slot/);
  });

  it("autonomousOptionsAnalysis without a login skips before the guard and never RPCs", async () => {
    const { agent, executeScheduleCallback, d1 } = makeAgentHarness();
    await agent.autonomousOptionsAnalysis({ thesis: "bullish", trigger: "scheduled" }, { id: "sched-options-2" });
    expect(executeScheduleCallback).not.toHaveBeenCalled();
    const rows = await listRunRows(d1);
    expect(rows).toHaveLength(1);
    expect(rows[0].outcome).toBe("skipped");
    expect(rows[0].detail).toMatch(/unowned scheduled options screen/);
  });

  it("autoRenewETradeTokens, collectIvHistory run directly; expireStaleOrderDraft, sendScheduledReminder, executeAsyncJob (remote) still RPC — all record success with their descriptors", async () => {
    const { agent, executeScheduleCallback, d1 } = makeAgentHarness();
    await agent.autoRenewETradeTokens({ userLogin: "octocat" }, { id: "sched-renew-1" });
    await agent.collectIvHistory({ userLogin: "octocat" }, { id: "sched-iv-1" });
    await agent.expireStaleOrderDraft({ orderId: "order-1", userLogin: "octocat" }, { id: "sched-expire-1" });
    await agent.sendScheduledReminder(
      { reminderId: "rem-1", message: "hello", userLogin: "octocat" },
      { id: "sched-reminder-1" },
    );
    await agent.executeAsyncJob({ jobId: "job-async-1" }, { id: "sched-async-1" });
    // Direct: token renewal + IV collection. Still RPC: the two
    // host-DO-table callbacks + the async-job remote leg.
    expect(mockAutoRenewETradeTokens).toHaveBeenCalledTimes(1);
    expect(mockCollectIvHistory).toHaveBeenCalledTimes(1);
    expect(mockIsAsyncJobLocal).toHaveBeenCalledWith(
      expect.anything(),
      "job-async-1",
    );
    expect(executeScheduleCallback).toHaveBeenCalledTimes(3);
    expect(executeScheduleCallback).toHaveBeenNthCalledWith(
      1,
      "expireStaleOrderDraft",
      expect.objectContaining({ orderId: "order-1" }),
    );
    expect(executeScheduleCallback).toHaveBeenNthCalledWith(
      2,
      "sendScheduledReminder",
      expect.objectContaining({ reminderId: "rem-1" }),
    );
    expect(executeScheduleCallback).toHaveBeenNthCalledWith(
      3,
      "executeAsyncJob",
      expect.objectContaining({ jobId: "job-async-1" }),
    );
    const rows = await listRunRows(d1);
    expect(rows).toHaveLength(5);
    expect(rows.map((r) => r.operation).sort()).toEqual([
      "autoRenewETradeTokens",
      "collectIvHistory",
      "executeAsyncJob",
      "expireStaleOrderDraft",
      "sendScheduledReminder",
    ]);
    expect(rows.every((r) => r.outcome === "success")).toBe(true);
    const byOp = new Map(rows.map((r) => [r.operation, r.descriptor]));
    expect(byOp.get("autoRenewETradeTokens")).toBe("token renewal complete");
    expect(byOp.get("collectIvHistory")).toBe("IV collection complete");
    expect(byOp.get("expireStaleOrderDraft")).toBe("stale order draft expired");
    expect(byOp.get("sendScheduledReminder")).toBe("reminder dispatched");
    expect(byOp.get("executeAsyncJob")).toBe("async job executed");
  });

  it("runWorkflowStage merges the SDK schedule id into the direct delegate payload — no RPC", async () => {
    const { agent, executeScheduleCallback, d1 } = makeAgentHarness();
    await agent.runWorkflowStage(
      { jobId: "job-wf-1", nodePath: "stage/a", userLogin: "octocat" },
      { id: "alarm-9" },
    );
    expect(executeScheduleCallback).not.toHaveBeenCalled();
    expect(mockRunWorkflowStage).toHaveBeenCalledTimes(1);
    expect(mockRunWorkflowStage).toHaveBeenCalledWith(
      undefined,
      undefined,
      expect.anything(),
      expect.objectContaining({ jobId: "job-wf-1", scheduleId: "alarm-9" }),
    );
    const rows = await listRunRows(d1);
    expect(rows).toHaveLength(1);
    expect(rows[0].operation).toBe("runWorkflowStage");
    expect(rows[0].outcome).toBe("success");
  });

  it("sweepStaleAsyncJobs sums the local leg with the remote RPC leg", async () => {
    const { agent, executeScheduleCallback, d1 } = makeAgentHarness();
    executeScheduleCallback.mockResolvedValueOnce({
      outcome: { outcome: "success", descriptor: "sweep complete" },
      result: { examined: 3, alerted: 1, reaped: 2 },
    });
    const result = await agent.sweepStaleAsyncJobs();
    expect(result).toEqual({ examined: 3, alerted: 1, reaped: 2 });
    expect(mockSweepStaleAsyncJobsOnHost).toHaveBeenCalledTimes(1);
    expect(executeScheduleCallback).toHaveBeenCalledWith("sweepStaleAsyncJobs", undefined);
    const rows = await listRunRows(d1);
    expect(rows).toHaveLength(1);
    expect(rows[0].operation).toBe("sweepStaleAsyncJobs");
    expect(rows[0].outcome).toBe("success");
  });

  it("sweepStaleLedgerTasks returns the result across the RPC envelope", async () => {
    const { agent, executeScheduleCallback, d1 } = makeAgentHarness();
    executeScheduleCallback.mockResolvedValueOnce({
      outcome: { outcome: "success", descriptor: "sweep complete" },
      result: { userLogin: "octocat", researchSwept: 1, screenerSwept: 2, researchPruned: 0, screenerPruned: 1 },
    });
    const result = await agent.sweepStaleLedgerTasks({ userLogin: "octocat" });
    expect(result).toEqual({
      userLogin: "octocat",
      researchSwept: 1,
      screenerSwept: 2,
      researchPruned: 0,
      screenerPruned: 1,
    });
    expect(executeScheduleCallback).toHaveBeenCalledWith(
      "sweepStaleLedgerTasks",
      expect.objectContaining({ userLogin: "octocat" }),
    );
    const rows = await listRunRows(d1);
    expect(rows).toHaveLength(1);
    expect(rows[0].operation).toBe("sweepStaleLedgerTasks");
    expect(rows[0].outcome).toBe("success");
  });

  it("retention records once and runs the entry point directly — nothing is forwarded", async () => {
    const { agent, forwarded, executeScheduleCallback, d1 } = makeAgentHarness({
      SERVICE_USER_LOGIN: "svc-background",
    });
    await agent.retention({ userLogin: "octocat" }, { id: "sched-retention-1" });
    expect(executeScheduleCallback).not.toHaveBeenCalled();
    expect(forwarded).toHaveLength(0);
    expect(mockRunRetentionDirect).toHaveBeenCalledTimes(1);
    expect(mockRunRetentionDirect).toHaveBeenCalledWith(
      expect.objectContaining({ serviceUserLogin: "svc-background" }),
    );
    const rows = await listRunRows(d1);
    expect(rows).toHaveLength(1);
    expect(rows[0].operation).toBe("retention");
    expect(rows[0].outcome).toBe("success");
    expect(rows[0].descriptor).toBe("retention pass complete");
  });

  it("retention without an explicit service login runs with the documented default identity", async () => {
    const { agent, forwarded, executeScheduleCallback, d1 } = makeAgentHarness();
    await agent.retention({ userLogin: "octocat" }, { id: "sched-retention-2" });
    expect(executeScheduleCallback).not.toHaveBeenCalled();
    // SERVICE_USER_LOGIN unset reads defaults.service.userLogin
    // ("svc-background") — the skip branch is unreachable here; the
    // dispatch carries the default identity, never an invented one.
    expect(forwarded).toHaveLength(0);
    expect(mockRunRetentionDirect).toHaveBeenCalledTimes(1);
    expect(mockRunRetentionDirect).toHaveBeenCalledWith(
      expect.objectContaining({ serviceUserLogin: "svc-background" }),
    );
    const rows = await listRunRows(d1);
    expect(rows).toHaveLength(1);
    expect(rows[0].operation).toBe("retention");
    expect(rows[0].outcome).toBe("success");
  });
});
