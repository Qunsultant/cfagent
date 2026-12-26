// @vitest-environment node
/**
 * Issue #3121 #3310 — per-stage workflow scheduling, evidenced:
 *  - the stage-schedule domain: stage addressing, external-send
 *    derivation, input validation, record projection;
 *  - the #3122 capability classifier gains the workflow-stage kind
 *    (schedulable, approval-bound when consequential, fail-closed);
 *  - the capability executor serves workflow-stage actions through
 *    the stages adapter (PDP, approval gate, ledger audit, ownership);
 *  - the unified management service serves the workflow-stage kind
 *    (create/list/pause/resume/trigger/delete/update) on the one
 *    store + the alarms port;
 *  - the engine threads the schedule id into the terminal run record
 *    (scheduleId + workflowId joinable), and a scoped firing runs
 *    only its stage;
 *  - the firing callback dispatches the scoped run through the
 *    Worker-side pipeline dispatcher (#6796) and reports the run id.
 */
import { describe, expect, it } from "vitest";
import { jobStageId } from "../src/supra/supraflo/ports/stageRunnerPorts";
import {
  WORKFLOW_STAGE_CALLBACK,
  isExternalSendStage,
  resolveStageNode,
  validateWorkflowStageScheduleInput,
  workflowStageId,
  type WorkflowStageScheduleInput,
} from "../src/supra/supraflo/core/workflowStageSchedule";
import {
  classifyAgentScheduleRequest,
  type AgentScheduleApprovalConfig,
} from "../src/services/agentScheduleCapability";
import { dispatchOrchestratorA2A } from "../src/agents/orchestrator/a2aDispatch";
import { categorizeSchedule, scheduleDisplayName } from "../src/client/SchedulesPanel";

const CONFIG: AgentScheduleApprovalConfig = {
  budgetCentsThreshold: 10_000,
  minIntervalSeconds: 3_600,
};

const DEFINITION = {
  jobId: "two-child",
  name: "two-child",
  root: {
    kind: "pipeline",
    steps: [{ step: "stepA" }],
    children: [
      { kind: "feed", steps: [{ step: "stepB" }] },
      { kind: "deliver", steps: [{ step: "stepC" }], outputs: { channels: ["slack"] } },
    ],
  },
  rawConfig: {},
  config: {
    inputs: { sources: [], datasets: [], items: [] },
    processing: { inMemory: false, checkpointEverySteps: 1, shards: [] },
    outputs: { reports: [], formats: [], channels: [] },
    executionMode: {
      concurrency: "sequential",
      pacing: "batch",
      delivery: "async",
      shape: "monolith",
    },
    schedule: { enabled: false },
  },
  version: 1,
  updatedAt: "2026-11-12T00:00:00.000Z",
} as const;

describe("3310-D1 stage addressing is the engine's own vocabulary", () => {
  it("workflowStageId is the engine's job:<nodePath> stage id", () => {
    expect(workflowStageId("")).toBe(jobStageId(""));
    expect(workflowStageId("0")).toBe(jobStageId("0"));
    expect(workflowStageId("0/2")).toBe(jobStageId("0/2"));
    expect(workflowStageId("0")).toBe("job:0");
  });

  it("the firing callback is the internal-only stage callback", () => {
    expect(WORKFLOW_STAGE_CALLBACK).toBe("runWorkflowStage");
  });

  it('resolveStageNode walks the child-index path; the root is ""', () => {
    expect(resolveStageNode(DEFINITION.root, "")).toBe(DEFINITION.root);
    expect(resolveStageNode(DEFINITION.root, "0")).toBe(DEFINITION.root.children[0]);
    expect(resolveStageNode(DEFINITION.root, "1")).toBe(DEFINITION.root.children[1]);
    expect(() => resolveStageNode(DEFINITION.root, "2")).toThrow(/no stage at node path "2"/);
    expect(() => resolveStageNode(DEFINITION.root, "0/0")).toThrow(/no stage at node path "0\/0"/);
    expect(() => resolveStageNode(DEFINITION.root, "x")).toThrow(/no stage at node path "x"/);
  });

  it("a deliver stage — or any stage with output channels — is an external send", () => {
    expect(isExternalSendStage(DEFINITION.root.children[1])).toBe(true);
    expect(isExternalSendStage(DEFINITION.root.children[0])).toBe(false);
    expect(isExternalSendStage(DEFINITION.root)).toBe(false);
    expect(isExternalSendStage({ kind: "feed", outputs: { channels: ["email"] } })).toBe(true);
  });
});

describe("3310-D2 stage-schedule input validation (fail-closed, named refusals)", () => {
  const base: WorkflowStageScheduleInput = {
    jobId: "two-child",
    nodePath: "0",
    scheduleType: "cron",
    cron: "0 21 * * *",
  };

  it("accepts a 5-field cron and a positive interval", () => {
    expect(validateWorkflowStageScheduleInput(base)).toEqual({
      ok: true,
      value: {
        jobId: "two-child",
        nodePath: "0",
        stageId: "job:0",
        type: "cron",
        cron: "0 21 * * *",
      },
    });
    expect(
      validateWorkflowStageScheduleInput({
        ...base,
        scheduleType: "interval",
        intervalSeconds: 3600,
      }),
    ).toEqual({
      ok: true,
      value: {
        jobId: "two-child",
        nodePath: "0",
        stageId: "job:0",
        type: "interval",
        intervalSeconds: 3600,
      },
    });
  });

  it("refuses a missing job id, node path, or timing by name", () => {
    expect(validateWorkflowStageScheduleInput({ ...base, jobId: "  " }).ok).toBe(false);
    expect(validateWorkflowStageScheduleInput({ ...base, nodePath: "" }).ok).toBe(false);
    const badCron = validateWorkflowStageScheduleInput({ ...base, cron: "0 21 * *" });
    expect(badCron.ok).toBe(false);
    if (!badCron.ok) expect(badCron.error).toContain("cron");
    const badInterval = validateWorkflowStageScheduleInput({
      ...base,
      scheduleType: "interval",
      intervalSeconds: 0,
    });
    expect(badInterval.ok).toBe(false);
    if (!badInterval.ok) expect(badInterval.error).toContain("intervalSeconds");
  });
});

describe("3310-C1 classifier: the workflow-stage kind", () => {
  it("a plain stage-schedule is schedulable with no approval", () => {
    const out = classifyAgentScheduleRequest(
      { kind: "workflow-stage", jobId: "two-child", nodePath: "0", cron: "0 21 * * *" },
      CONFIG,
    );
    expect(out).toEqual({ schedulable: true, requiresApproval: false, approvalReasons: [] });
  });

  it("an external-send stage is approval-bound and names the reason", () => {
    const out = classifyAgentScheduleRequest(
      {
        kind: "workflow-stage",
        jobId: "two-child",
        nodePath: "1",
        cron: "0 21 * * *",
        isExternalSend: true,
      },
      CONFIG,
    );
    expect(out.schedulable).toBe(true);
    if (out.schedulable) {
      expect(out.requiresApproval).toBe(true);
      expect(out.approvalReasons.join("; ")).toContain("external send");
    }
  });

  it("a fast interval / fast cron is refused (#6482); an unparsable cron is refused fail-closed", () => {
    const fast = classifyAgentScheduleRequest(
      { kind: "workflow-stage", jobId: "two-child", nodePath: "0", intervalSeconds: 60 },
      CONFIG,
    );
    expect(fast.schedulable).toBe(false);
    if (!fast.schedulable) expect(fast.denialReason).toContain("SCHEDULE_BELOW_FREQUENCY_FLOOR");
    const fastCron = classifyAgentScheduleRequest(
      { kind: "workflow-stage", jobId: "two-child", nodePath: "0", cron: "*/30 * * * *" },
      CONFIG,
    );
    expect(fastCron.schedulable).toBe(false);
    if (!fastCron.schedulable)
      expect(fastCron.denialReason).toContain("SCHEDULE_BELOW_FREQUENCY_FLOOR");
    const unparsable = classifyAgentScheduleRequest(
      { kind: "workflow-stage", jobId: "two-child", nodePath: "0", cron: "not a cron" },
      CONFIG,
    );
    expect(unparsable.schedulable).toBe(false);
  });

  it("a missing job id or node path is denied by name, never merely approval-bound", () => {
    for (const input of [
      { kind: "workflow-stage", jobId: "", nodePath: "0" },
      { kind: "workflow-stage", jobId: "two-child", nodePath: "" },
    ] as const) {
      const out = classifyAgentScheduleRequest(input, CONFIG);
      expect(out.schedulable).toBe(false);
      if (!out.schedulable) expect(out.denialReason).toMatch(/jobId|nodePath/);
    }
  });
});

// --- 3310-D4: the engine threads the schedule id into the terminal run record ---

import { createInMemoryJobPipelineStores } from "../src/data/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore } from "../src/data/inMemoryJobRunRecordAdapter";
import {
  createJobPipelineControl,
  jobRunRecorderFromStore,
  type JobPipelineControl,
  type JobPipelineDeps,
} from "../src/supra/supraflo/core/jobPipelineEngine";
import {
  createBuiltinStepRegistry,
  type JobStepContext,
} from "../src/supra/supraflo/core/jobPipelineSteps";
import { InMemoryMessagingAdapter } from "../src/messaging/inMemoryMessagingAdapter";
import type { MessagingPorts } from "../src/messaging/messagingPorts";

interface EngineHarness {
  control: JobPipelineControl;
  counts: Map<string, number>;
  runStore: InMemoryJobRunRecordStore;
}

function makeEngineHarness(): EngineHarness {
  const stores = createInMemoryJobPipelineStores();
  const runStore = new InMemoryJobRunRecordStore();
  const messaging = new InMemoryMessagingAdapter();
  const ports: MessagingPorts = {
    producer: messaging,
    consumer: messaging,
    publisher: messaging,
    subscriber: messaging,
  };
  const counts = new Map<string, number>();
  const steps = createBuiltinStepRegistry();
  for (const name of ["stepA", "stepB", "stepC"]) {
    steps.register(name, async (ctx: JobStepContext) => {
      counts.set(name, (counts.get(name) ?? 0) + 1);
      return { output: { from: name, input: ctx.input ?? null } };
    });
  }
  let tick = 0;
  const base = Date.parse("2026-11-12T12:00:00.000Z");
  let runCounter = 0;
  const deps: JobPipelineDeps = {
    stores,
    runRecorder: jobRunRecorderFromStore(runStore),
    publisher: ports.publisher,
    steps,
    now: () => new Date(base + tick++ * 1000),
    newRunId: () => `run-${++runCounter}`,
  };
  return { control: createJobPipelineControl(deps), counts, runStore };
}

const ENGINE_TWO_CHILD_JOB = {
  jobId: "two-child",
  root: {
    kind: "pipeline",
    steps: [{ step: "stepA" }],
    executionMode: { delivery: "sync" },
    children: [
      { kind: "feed", steps: [{ step: "stepB" }] },
      { kind: "enrich", steps: [{ step: "stepC" }] },
    ],
  },
};

describe("3310-D4 a scoped firing threads the schedule id into the terminal run record", () => {
  it("a scheduled scoped run stamps scheduleId + workflowId; only its stage runs", async () => {
    const h = makeEngineHarness();
    await h.control.defineJob(ENGINE_TWO_CHILD_JOB);
    const outcome = await h.control.runJob("two-child", {
      trigger: "scheduled",
      scopePath: "0",
      scheduleId: "sched-123",
    });
    expect(outcome.state).toBe("completed");
    expect(outcome.runId).toBe("run-1");
    // Only the scoped stage ran: the root's stepA and the sibling's stepC never fired.
    expect(h.counts.get("stepB")).toBe(1);
    expect(h.counts.get("stepA") ?? 0).toBe(0);
    expect(h.counts.get("stepC") ?? 0).toBe(0);
    // The terminal run record joins to the schedule and to the workflow instance.
    const record = h.runStore.latestByJob("two-child");
    expect(record?.scheduleId).toBe("sched-123");
    expect(record?.workflowId).toBe("run-1");
    expect(record?.asyncJobId).toBeNull();
    expect(record?.triggeredBy).toBe("scheduled");
  });

  it("a run with no schedule stamps explicit nulls — never a laundered id", async () => {
    const h = makeEngineHarness();
    await h.control.defineJob(ENGINE_TWO_CHILD_JOB);
    await h.control.runJob("two-child");
    const record = h.runStore.latestByJob("two-child");
    expect(record?.scheduleId).toBeNull();
    expect(record?.workflowId).toBe("run-1");
    expect(record?.asyncJobId).toBeNull();
  });

  it("a run dispatched with asyncJobId stamps it on the terminal record (#4357)", async () => {
    const h = makeEngineHarness();
    await h.control.defineJob(ENGINE_TWO_CHILD_JOB);
    const outcome = await h.control.runJob("two-child", {
      trigger: "manual",
      asyncJobId: "screener:chat:NASDAQ100:2026-11-13T10:22:40.000Z:abcd1234",
    });
    expect(outcome.state).toBe("completed");
    const record = h.runStore.latestByJob("two-child");
    expect(record?.asyncJobId).toBe("screener:chat:NASDAQ100:2026-11-13T10:22:40.000Z:abcd1234");
    expect(record?.scheduleId).toBeNull();
    expect(record?.workflowId).toBe("run-1");
  });
});

// --- 3310-D3: the firing callback dispatches the scoped run through the dispatcher ---

import {
  runWorkflowStage,
  type ScheduledCallbacksDeps,
} from "../src/agents/orchestrator/scheduledCallbacks";

describe("3310-D3 the firing callback dispatches the scoped run through the dispatcher", () => {
  interface FakeDispatcher {
    calls: Array<{ jobId: string; opts: unknown }>;
    runPipelineStage: (
      jobId: string,
      opts?: { nodePath?: string; userLogin?: string; scheduleId?: string; trigger?: string },
    ) => Promise<{ jobId: string; runId: string; state: string; error?: string }>;
  }

  function makeDispatcher(outcome?: { runId: string; state: string }): FakeDispatcher {
    const calls: FakeDispatcher["calls"] = [];
    return {
      calls,
      runPipelineStage: async (jobId, opts) => {
        calls.push({ jobId, opts });
        return { jobId, runId: outcome?.runId ?? "run-1", state: outcome?.state ?? "completed" };
      },
    };
  }

  function makeCallbackCtx(dispatcher: FakeDispatcher): ScheduledCallbacksDeps {
    const env = {
      // #6796 pin update (§7): the stage firing dispatches through
      // the Worker-side dispatcher now — the fake plane is installed
      // through the PIPELINE_DISPATCHER_SEAMS dispatcher override,
      // not faked as a SCHEDULED_AGENT stub.
      PIPELINE_DISPATCHER_SEAMS: { dispatcher },
    };
    return {
      env,
      getScreenerExecutionContext: async () => undefined,
      audit: () => {},
    } as unknown as ScheduledCallbacksDeps;
  }

  it("dispatches the scoped run and reports the run id as the descriptor", async () => {
    const dispatcher = makeDispatcher();
    const ctx = makeCallbackCtx(dispatcher);
    const outcome = await runWorkflowStage(undefined, undefined, ctx, {
      jobId: "two-child",
      nodePath: "0",
      stageId: "job:0",
      scheduleId: "sched-1",
      userLogin: "owner-login",
    });
    expect(outcome.outcome).toBe("success");
    expect(outcome.descriptor).toBe("run-1");
    expect(dispatcher.calls).toHaveLength(1);
    expect(dispatcher.calls[0]).toEqual({
      jobId: "two-child",
      opts: {
        nodePath: "0",
        userLogin: "owner-login",
        scheduleId: "sched-1",
        trigger: "scheduled",
      },
    });
  });

  it("a manual trigger fires with trigger manual, not scheduled", async () => {
    const dispatcher = makeDispatcher();
    const ctx = makeCallbackCtx(dispatcher);
    await runWorkflowStage(undefined, undefined, ctx, {
      jobId: "two-child",
      nodePath: "0",
      stageId: "job:0",
      scheduleId: "sched-1",
      trigger: "manual",
      userLogin: "owner-login",
    });
    expect(dispatcher.calls[0]?.opts).toMatchObject({ trigger: "manual" });
  });

  it("a retired stage fails the firing with the named refusal, never a silent skip", async () => {
    const dispatcher = makeDispatcher();
    dispatcher.runPipelineStage = async () => {
      throw new Error(
        'Stage "job:0" of job "two-child" is retired; a retired stage never runs again.',
      );
    };
    const ctx = makeCallbackCtx(dispatcher);
    const outcome = await runWorkflowStage(undefined, undefined, ctx, {
      jobId: "two-child",
      nodePath: "0",
      stageId: "job:0",
      scheduleId: "sched-1",
      userLogin: "owner-login",
    });
    expect(outcome.outcome).toBe("failure");
    expect(outcome.error).toContain("retired");
  });

  it("a firing with no identity is skipped, never run", async () => {
    const dispatcher = makeDispatcher();
    const ctx = makeCallbackCtx(dispatcher);
    const outcome = await runWorkflowStage(undefined, undefined, ctx, {
      jobId: "two-child",
      nodePath: "0",
      stageId: "job:0",
      scheduleId: "sched-1",
    });
    expect(outcome.outcome).toBe("skipped");
    expect(outcome.detail).toContain("dispatch denied");
    expect(dispatcher.calls).toHaveLength(0);
  });

  it("a payload with no stage address fails closed, never dispatches", async () => {
    const dispatcher = makeDispatcher();
    const ctx = makeCallbackCtx(dispatcher);
    const outcome = await runWorkflowStage(undefined, undefined, ctx, {
      jobId: "",
      nodePath: "0",
      stageId: "job:0",
      userLogin: "owner-login",
    });
    expect(outcome.outcome).toBe("failure");
    expect(outcome.error).toContain("jobId");
    expect(dispatcher.calls).toHaveLength(0);
  });
});

// --- 3310-E/M: the capability executor + the one management service over the real store ---

import { InMemoryUnifiedScheduleStore } from "../src/supra/supratik/adapters/inMemoryUnifiedScheduleAdapter";
import {
  createWorkflowStageScheduleAdapter,
  type WorkflowStageRegistry,
} from "../src/supra/supraflo/core/workflowStageSchedule";
import {
  decidePendingScheduleApproval,
  executeAgentScheduleAction,
  recordPendingScheduleApproval,
  type AgentWorkflowStageScheduleAdapter,
  type PendingScheduleApproval,
} from "../src/services/agentScheduleCapability";
import type {
  ScheduleAlarmLike,
  UnifiedManagementDeps,
} from "../src/services/unifiedScheduleManagement";
import { listUnifiedScheduleItems } from "../src/services/unifiedScheduleManagement";

const RETIRED_DEFINITION = {
  ...DEFINITION,
  jobId: "retired-job",
  name: "retired-job",
  root: {
    ...DEFINITION.root,
    children: [{ kind: "feed", steps: [{ step: "stepB" }], retired: true }],
  },
} as unknown as typeof DEFINITION;

interface StageHarness {
  store: InMemoryUnifiedScheduleStore;
  alarms: Map<string, ScheduleAlarmLike>;
  runs: Array<{ callback: string; payload: unknown }>;
  adapter: AgentWorkflowStageScheduleAdapter;
  management: UnifiedManagementDeps;
}

function makeStageHarness(): StageHarness {
  const store = new InMemoryUnifiedScheduleStore();
  const alarms = new Map<string, ScheduleAlarmLike>();
  const runs: Array<{ callback: string; payload: unknown }> = [];
  let seq = 0;
  const alarmsPort = {
    list: async () => [...alarms.values()],
    get: async (id: string) => alarms.get(id),
    cancel: async (id: string) => alarms.delete(id),
    arm: async (
      timing: { type: string; cron?: string; intervalSeconds?: number; time?: number },
      callback: string,
      payload: unknown,
    ) => {
      const alarm: ScheduleAlarmLike = {
        id: `alarm-${++seq}`,
        callback,
        type: timing.type,
        ...(timing.cron !== undefined ? { cron: timing.cron } : {}),
        ...(timing.intervalSeconds !== undefined
          ? { intervalSeconds: timing.intervalSeconds }
          : {}),
        payload,
      };
      alarms.set(alarm.id, alarm);
      return alarm;
    },
  };
  const registry: WorkflowStageRegistry = {
    getDefinition: async (jobId: string) => {
      if (jobId === "two-child") return DEFINITION as never;
      if (jobId === "retired-job") return RETIRED_DEFINITION as never;
      return null;
    },
  };
  const adapter = createWorkflowStageScheduleAdapter({
    store,
    alarms: alarmsPort,
    registry,
    runCallback: async (callback, payload) => {
      runs.push({ callback, payload });
    },
    nowIso: () => "2026-11-12T12:00:00.000Z",
  });
  return { store, alarms, runs, adapter, management: { store, alarms: alarmsPort } };
}

describe("3310-E executor: workflow-stage actions through the stages adapter", () => {
  const principal = { login: "OpenAIMP", agentId: "agent-1" };

  function executorHarness(h: StageHarness, pdpAllowed = true) {
    const ledger: unknown[] = [];
    const audits: Array<{ type: string; payload: Record<string, unknown> }> = [];
    let pending: PendingScheduleApproval[] = [];
    return {
      deps: {
        pdp: async () => ({ enforced: true as const, allowed: pdpAllowed as const }),
        config: CONFIG,
        nowMs: () => 1_700_000_000_000,
        nowIso: () => "2026-11-12T12:00:00.000Z",
        recordLedger: (record: unknown) => {
          ledger.push(record);
        },
        audit: (type: string, payload: Record<string, unknown>) => {
          audits.push({ type, payload });
        },
        pendingApprovals: {
          load: async () => pending,
          insert: async (entry: PendingScheduleApproval) => {
            pending = recordPendingScheduleApproval(pending, entry);
          },
          decide: async (
            id: string,
            decision: "approved" | "rejected",
            decidedBy: string,
            decidedAt: string,
          ) => {
            const decided = decidePendingScheduleApproval(
              pending,
              id,
              decision,
              decidedBy,
              decidedAt,
            );
            pending = decided;
            return decided.find((item) => item.id === id)!;
          },
        },
        stores: { stages: h.adapter },
      },
      ledger,
      audits,
      getPending: () => pending,
    };
  }

  it("E1 creates a plain stage-schedule: PAUSED with agent provenance + ledger row + audit", async () => {
    const h = makeStageHarness();
    const { deps, ledger, audits } = executorHarness(h);
    const out = await executeAgentScheduleAction(deps as never, {
      action: "create",
      kind: "workflow-stage",
      principal,
      tenantId: "primary",
      jobId: "two-child",
      nodePath: "0",
      // Issue #6482 — yearly (the old daily cron is below the
      // monthly floor at resume); creation lands PAUSED.
      timing: { type: "cron", cron: "0 0 1 1 *" },
    });
    expect(out.ok).toBe(true);
    if (!out.ok) throw new Error("expected create to succeed");
    const record = await h.store.get(out.scheduleId);
    expect(record?.kind).toBe("workflow-stage");
    expect(record?.state).toBe("paused");
    expect(record?.ownerLogin).toBe("OpenAIMP");
    expect((record?.definition as Record<string, unknown>).stageId).toBe("job:0");
    // Issue #6482 — paused by default: creation arms nothing.
    expect(h.alarms.size).toBe(0);
    expect(ledger.length).toBeGreaterThan(0);
    expect(
      audits.some((a) => a.type === "schedule.created" && a.payload.jobId === "two-child"),
    ).toBe(true);
  });

  it("E2 an external-send stage is approval-bound; the approved creation then succeeds PAUSED", async () => {
    const h = makeStageHarness();
    const { deps, getPending } = executorHarness(h);
    const create = {
      action: "create",
      kind: "workflow-stage",
      principal,
      tenantId: "primary",
      jobId: "two-child",
      nodePath: "1",
      // Issue #6482 — yearly (the old daily cron is below the
      // monthly floor at resume).
      timing: { type: "cron", cron: "0 0 1 1 *" },
    } as const;
    const refused = await executeAgentScheduleAction(deps as never, create);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.code).toBe("approval-required");
    const pending = getPending();
    expect(pending).toHaveLength(1);
    expect(pending[0]?.kind).toBe("workflow-stage");
    expect(pending[0]?.definition).toMatchObject({ jobId: "two-child", nodePath: "1" });
    expect(h.alarms.size).toBe(0);
    const created = await executeAgentScheduleAction(deps as never, {
      ...create,
      approvedPendingId: pending[0]?.id,
    });
    expect(created.ok).toBe(true);
    // Issue #6482 — paused by default: even an approved creation
    // arms nothing; resume is the only activation.
    expect(h.alarms.size).toBe(0);
    if (!created.ok) throw new Error("expected approved creation to succeed");
    const record = await h.store.get(created.scheduleId);
    expect(record?.state).toBe("paused");
  });

  it("E3 a retired stage is denied by name; a job with no registry is denied by name", async () => {
    const h = makeStageHarness();
    const { deps } = executorHarness(h);
    const retired = await executeAgentScheduleAction(deps as never, {
      action: "create",
      kind: "workflow-stage",
      principal,
      tenantId: "primary",
      jobId: "retired-job",
      nodePath: "0",
      timing: { type: "cron", cron: "0 21 * * *" },
    });
    expect(retired.ok).toBe(false);
    if (!retired.ok) {
      expect(retired.code).toBe("denied");
      expect(retired.reason).toContain("retired");
    }
    const missing = await executeAgentScheduleAction(deps as never, {
      action: "create",
      kind: "workflow-stage",
      principal,
      tenantId: "primary",
      jobId: "no-such-job",
      nodePath: "0",
      timing: { type: "cron", cron: "0 21 * * *" },
    });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.reason).toContain("no-such-job");
    expect(h.alarms.size).toBe(0);
  });

  it("E4 a PDP denial never arms", async () => {
    const h = makeStageHarness();
    const { deps } = executorHarness(h, false);
    const out = await executeAgentScheduleAction(deps as never, {
      action: "create",
      kind: "workflow-stage",
      principal,
      tenantId: "primary",
      jobId: "two-child",
      nodePath: "0",
      timing: { type: "cron", cron: "0 21 * * *" },
    });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.code).toBe("denied");
    expect(h.alarms.size).toBe(0);
  });

  it("E5 ownership: another login cannot pause a stage-schedule it does not own", async () => {
    const h = makeStageHarness();
    const { deps } = executorHarness(h);
    const created = await executeAgentScheduleAction(deps as never, {
      action: "create",
      kind: "workflow-stage",
      principal,
      tenantId: "primary",
      jobId: "two-child",
      nodePath: "0",
      // Issue #6482 — yearly (the old daily cron is below the
      // monthly floor at resume); creation lands PAUSED.
      timing: { type: "cron", cron: "0 0 1 1 *" },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error("expected create to succeed");
    const scheduleId = created.scheduleId;
    const denied = await executeAgentScheduleAction(deps as never, {
      action: "pause",
      kind: "workflow-stage",
      principal: { login: "someone-else", agentId: "agent-2" },
      tenantId: "primary",
      scheduleId,
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.reason).toContain("belongs to");
    const allowed = await executeAgentScheduleAction(deps as never, {
      action: "pause",
      kind: "workflow-stage",
      principal,
      tenantId: "primary",
      scheduleId,
    });
    expect(allowed.ok).toBe(true);
  });

  it("E6 pause / resume / trigger / delete / list round-trip through the executor", async () => {
    const h = makeStageHarness();
    const { deps } = executorHarness(h);
    const created = await executeAgentScheduleAction(deps as never, {
      action: "create",
      kind: "workflow-stage",
      principal,
      tenantId: "primary",
      jobId: "two-child",
      nodePath: "0",
      // Issue #6482 — monthly interval (the old 3600s value is below
      // the monthly floor at resume); creation lands PAUSED.
      timing: { type: "interval", intervalSeconds: 2_592_000 },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error("expected create to succeed");
    const scheduleId = created.scheduleId;
    // Issue #6482 — creation arms nothing; the record starts paused.
    expect(h.alarms.size).toBe(0);
    const listed = await executeAgentScheduleAction(deps as never, {
      action: "list",
      kind: "workflow-stage",
      principal,
      tenantId: "primary",
    });
    expect(listed.ok).toBe(true);
    if (listed.ok) expect((listed.schedule as unknown[]).length).toBe(1);
    const paused = await executeAgentScheduleAction(deps as never, {
      action: "pause",
      kind: "workflow-stage",
      principal,
      tenantId: "primary",
      scheduleId,
    });
    expect(paused.ok).toBe(true);
    expect(h.alarms.size).toBe(0);
    const resumed = await executeAgentScheduleAction(deps as never, {
      action: "resume",
      kind: "workflow-stage",
      principal,
      tenantId: "primary",
      scheduleId,
    });
    expect(resumed.ok).toBe(true);
    expect(h.alarms.size).toBe(1);
    const triggered = await executeAgentScheduleAction(deps as never, {
      action: "trigger",
      kind: "workflow-stage",
      principal,
      tenantId: "primary",
      scheduleId,
    });
    expect(triggered.ok).toBe(true);
    expect(h.runs).toHaveLength(1);
    expect(h.runs[0]?.callback).toBe("runWorkflowStage");
    // Issue #6503 step 1 — the deliberate dispatch-mode vocabulary
    // change: a manual trigger stamps "triggered", not "manual"
    // (JobRunTrigger is manual|scheduled; the triggered dispatch
    // mode is "triggered"). The pin moves with the vocabulary.
    expect(h.runs[0]?.payload).toMatchObject({
      jobId: "two-child",
      nodePath: "0",
      trigger: "triggered",
      scheduleId,
    });
    const deleted = await executeAgentScheduleAction(deps as never, {
      action: "delete",
      kind: "workflow-stage",
      principal,
      tenantId: "primary",
      scheduleId,
    });
    expect(deleted.ok).toBe(true);
    expect(await h.store.get(scheduleId)).toBeUndefined();
  });
});

describe("3310-M the one management service serves the workflow-stage kind", () => {
  it("M1 create / list / pause / resume / trigger / delete on the one store + alarms port", async () => {
    const h = makeStageHarness();
    const created = await h.adapter.create({
      jobId: "two-child",
      nodePath: "0",
      // Issue #6482 — yearly (the old daily cron is below the
      // monthly floor at resume); creation lands PAUSED.
      timing: { type: "cron", cron: "0 0 1 1 *" },
      executionMode: "deterministic",
      ownerLogin: "OpenAIMP",
    });
    expect(created.kind).toBe("workflow-stage");
    expect(created.state).toBe("paused");
    // Issue #6482 — paused by default: creation arms nothing.
    expect(h.alarms.size).toBe(0);
    const items = await listUnifiedScheduleItems(h.management);
    const row = items.find((i) => i.id === created.id);
    expect(row?.kind).toBe("workflow-stage");
    expect(row?.jobId).toBe("two-child");
    expect(row?.stageId).toBe("job:0");
    expect(
      ((created.definition as Record<string, unknown>).payload as Record<string, unknown>)
        ?.executionMode,
    ).toBe("deterministic");
    const paused = await h.adapter.pause!(created.id);
    expect(paused.state).toBe("paused");
    expect(h.alarms.size).toBe(0);
    const resumed = await h.adapter.resume!(created.id);
    expect(resumed.state).toBe("active");
    expect(resumed.id).toBe(created.id);
    expect(h.alarms.size).toBe(1);
    await h.adapter.trigger!(created.id);
    // Issue #6503 step 1 — "triggered", not "manual": the deliberate
    // dispatch-mode vocabulary change (see the E6 pin above).
    expect(h.runs[0]?.payload).toMatchObject({
      jobId: "two-child",
      nodePath: "0",
      trigger: "triggered",
      scheduleId: created.id,
    });
    const cancelled = await h.adapter.cancel(created.id);
    expect(cancelled).toBe(true);
    expect(await h.store.get(created.id)).toBeUndefined();
  });

  it("M2 a paused stage-schedule re-times in place, keeping its stage address", async () => {
    const h = makeStageHarness();
    const created = await h.adapter.create({
      jobId: "two-child",
      nodePath: "0",
      // Issue #6482 — yearly (the old daily cron is below the
      // monthly floor at resume).
      timing: { type: "cron", cron: "0 0 1 1 *" },
      ownerLogin: "OpenAIMP",
    });
    expect(created.state).toBe("paused");
    await h.adapter.pause!(created.id);
    // Issue #6482 — the re-time is monthly (the old 7200s value is
    // below the monthly floor); a paused record re-times in place
    // without arming, so no opt-in is needed.
    const updated = await h.adapter.update!(created.id, {
      timing: { type: "interval", intervalSeconds: 2_592_000 },
    });
    expect(updated.id).toBe(created.id);
    expect((updated.definition as Record<string, unknown>).jobId).toBe("two-child");
    expect((updated.definition as Record<string, unknown>).nodePath).toBe("0");
    expect((updated.definition as Record<string, unknown>).intervalSeconds).toBe(2_592_000);
    expect(updated.state).toBe("paused");
  });
});

describe("A2A schedule.* ops with kind workflow-stage (issue #3121 #3310)", () => {
  // The A2A dispatch harness, mirrored from the #3122 A2A tests: a
  // fake capability that records the request it receives.
  const principal = { login: "OpenAIMP", agentId: "a2a-test" };
  const ENV = { IAAA_TENANT_ID: "primary" } as never;

  function makeScheduleDeps() {
    const requests: Array<Record<string, unknown>> = [];
    const deps: Record<string, unknown> = {
      sessionId: "sess-a2a-stage",
      sql: { exec: (_q: string, ..._a: unknown[]) => [] as unknown[] },
      audit: () => {},
      agentScheduleExecute: async (request: Record<string, unknown>) => {
        requests.push(request);
        return { ok: true, scheduleId: "stage-1", schedule: { id: "stage-1" } };
      },
      schedulePrincipal: principal,
    };
    return { deps, requests };
  }

  it("3310-A2A1 schedule.create with kind workflow-stage delegates with jobId + nodePath", async () => {
    const { deps, requests } = makeScheduleDeps();
    const data = await dispatchOrchestratorA2A(
      ENV,
      {
        operation: "schedule.create",
        kind: "workflow-stage",
        jobId: "two-child",
        nodePath: "0",
        timing: { type: "interval", intervalSeconds: 3600 },
      },
      deps as never,
    );
    expect(data.ok).toBe(true);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      action: "create",
      kind: "workflow-stage",
      jobId: "two-child",
      nodePath: "0",
      timing: { type: "interval", intervalSeconds: 3600 },
      principal,
      tenantId: "primary",
    });
  });

  it("3310-A2A2 schedule.create with kind workflow-stage but no nodePath refuses and never calls the capability", async () => {
    const { deps, requests } = makeScheduleDeps();
    const data = await dispatchOrchestratorA2A(
      ENV,
      {
        operation: "schedule.create",
        kind: "workflow-stage",
        jobId: "two-child",
        timing: { type: "interval", intervalSeconds: 3600 },
      },
      deps as never,
    );
    expect(data.ok).toBe(false);
    expect(data.code).toBe("invalid_input");
    expect(requests).toHaveLength(0);
  });

  it("3310-A2A3 schedule.list / pause with kind workflow-stage carry the kind through", async () => {
    const { deps, requests } = makeScheduleDeps();
    const list = await dispatchOrchestratorA2A(
      ENV,
      { operation: "schedule.list", kind: "workflow-stage" },
      deps as never,
    );
    expect(list.ok).toBe(true);
    const pause = await dispatchOrchestratorA2A(
      ENV,
      { operation: "schedule.pause", kind: "workflow-stage", scheduleId: "stage-1" },
      deps as never,
    );
    expect(pause.ok).toBe(true);
    expect(requests.map((r) => [r.action, r.kind])).toEqual([
      ["list", "workflow-stage"],
      ["pause", "workflow-stage"],
    ]);
  });
});

describe("Schedules home stage-schedule rows (issue #3121 #3310)", () => {
  it("3310-U1 a stage-schedule row names its workflow + stage, not the firing callback", () => {
    expect(
      scheduleDisplayName({
        id: "stage-1",
        type: "cron",
        callback: "runWorkflowStage",
        kind: "workflow-stage",
        jobId: "two-child",
        stageId: "job:0",
      }),
    ).toBe("two-child · job:0");
    // Issue #4329 S2 (#4331): a known callback names its catalog job
    // ("Stock Market Screen"), as the hosted sections did; an unknown one still
    // falls back to the callback itself — never to invented text.
    expect(
      scheduleDisplayName({ id: "s-1", type: "cron", callback: "autonomousMarketScreen" }),
    ).toBe("Stock Market Screen");
    expect(scheduleDisplayName({ id: "s-2", type: "cron", callback: "mysteryJob" })).toBe(
      "mysteryJob",
    );
    expect(
      categorizeSchedule({
        id: "stage-1",
        type: "cron",
        callback: "runWorkflowStage",
        kind: "workflow-stage",
        jobId: "two-child",
        stageId: "job:0",
      }),
    ).toBe("system");
  });
});

describe("D1 migration v59 — run_schedule_id (issue #3121 #3310)", () => {
  it("3310-M1 run_schedule_id column is present in externalized DDL for job_pipeline_instances", async () => {
    const { DRIZZLE_MIGRATIONS } = await import("../src/data/migrationRunner");
    const { externalTableSql } = await import("../src/data/externalDdl");
    expect(DRIZZLE_MIGRATIONS.map((m) => m.version)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
    ]);
    expect(externalTableSql("job_pipeline_instances")).toContain("run_schedule_id");
    // DDL/schema parity: the drizzle table carries the same column.
    const { jobPipelineInstances } = await import("../src/data/drizzleSchema");
    expect(jobPipelineInstances.runScheduleId).toBeDefined();
  });
});
