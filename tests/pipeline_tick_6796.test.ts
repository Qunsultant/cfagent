// @vitest-environment node
/**
 * Issue #6796 (SupraFlo R2 parity slice A1) — the Worker-side
 * pipeline tick.
 *
 * The Worker cron fires due pipeline schedules without the
 * ScheduledAgent DO alarm:
 * - fireDuePipelineSchedules(env, now) collects the specs
 *   (collectPipelineScheduleSpecs), drops paused/deleted rows
 *   (the D1 unified-schedules filter, #4351), skips a job
 *   whose instance is already running/queued, fires an
 *   interval spec when its last run started at least one
 *   interval ago (never-run = due), fires a cron spec through
 *   isDue, and dispatches each due spec through the widened
 *   scheduled dispatch (R2 by default);
 * - one failing dispatch never stops the others: it lands in
 *   errors, and the tick reports { fired, skipped, errors };
 * - no AGENT_DB ⇒ nothing fires, nothing throws.
 */
import { describe, expect, it } from "vitest";
import { fireDuePipelineSchedules } from "../src/supra/supraflo/doors/pipelineTick";
import { collectPipelineScheduleSpecs } from "../src/supra/supraflo/core/scheduledTasksPipeline";
import { createJobPipelineStoresFromD1   } from "@supra/flo/data/ports/createJobPipelinePorts";
import {
  createD1JobRunRecordDb,
  D1JobRunRecordStore  } from "@supra/flo/data/adapters/d1JobRunRecordAdapter";
import { createD1UnifiedSchedulePorts } from "../src/supra/supratik/adapters/createUnifiedSchedulePorts";
import type { JobInstanceRecord   } from "@supra/flo/data/ports/jobPipelinePorts";
import type { Env } from "../src/types";
import { MockD1Database } from "./mock-d1";

const FEED_ID = "yahoo-quotes";
const ENRICH_ID = "yahoo-quotes-enrich";

function tickEnv(env: Record<string, unknown> = {}): Env {
  const d1 = new MockD1Database();
  return { AGENT_DB: d1 as unknown as Env["AGENT_DB"], ...env } as Env;
}

function workflowSeams(starts: string[]) {
  return {
    startWorkflow: async (jobId: string) => {
      starts.push(jobId);
      return { instanceId: `wf-${jobId}` };
    },
    workflowStatus: async () => ({
      status: "complete",
      output: { runId: "run-1", state: "completed" },
    }),
  };
}

async function seedRun(d1: MockD1Database, jobId: string, startedIso: string) {
  const store = new D1JobRunRecordStore(createD1JobRunRecordDb(d1 as never));
  await store.record({
    system: "job-pipeline",
    jobId,
    operation: "run",
    started: startedIso,
    finished: startedIso,
    outcome: "failure",
    // S1 (#6115): job_run_records.tenant_id / .platform_id are NOT NULL.
    tenantId: "primary",
    platformId: "cfagent",
    triggeredBy: "scheduled",
  });
}

async function seedRunningInstance(d1: MockD1Database, jobId: string) {
  const stores = createJobPipelineStoresFromD1(d1 as never);
  await stores.instances.saveInstance({
    jobId,
    state: "running",
    desiredState: "running",
    currentRunId: "run-live",
    runStartedAt: new Date().toISOString(),
    runTrigger: "scheduled",
    runKind: "original",
    runOriginId: null,
    runScheduleId: null,
    runAsyncJobId: null,
    runWorkflowInstanceId: null,
    runDefinitionVersion: 1,
    runProvenanceJson: null,
    checkpointJson: null,
    stageCheckpointJson: null,
    stageDesiredJson: null,
    lastError: null,
    updatedAt: new Date().toISOString(),
  } as unknown as JobInstanceRecord);
}

async function seedPaused(d1: MockD1Database, jobId: string) {
  const { unifiedSchedules } = createD1UnifiedSchedulePorts({ d1: d1 as never });
  await unifiedSchedules.save({
    id: `pipeline-job:${jobId}`,
    kind: "screen",
    state: "paused",
    definition: {},
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
}

describe("the Worker-side pipeline tick (#6796)", () => {
  it("fires a never-run interval spec to workflow residency", async () => {
    const starts: string[] = [];
    const env = tickEnv({ PIPELINE_DISPATCHER_SEAMS: workflowSeams(starts) });
    const now = new Date("2026-11-29T12:00:00.000Z");
    const result = await fireDuePipelineSchedules(env, now);
    expect(result.fired).toBeGreaterThan(0);
    expect(result.errors).toEqual([]);
    // Every spec is never-run, so every spec fires (order is
    // the control plane's registration order, not catalog order).
    expect(starts).toContain(FEED_ID);
    expect(starts).toContain(ENRICH_ID);
    expect(result.fired).toBe(starts.length);
  });

  it("skips an interval spec whose last run is inside its interval", async () => {
    const starts: string[] = [];
    const env = tickEnv({ PIPELINE_DISPATCHER_SEAMS: workflowSeams(starts) });
    const d1 = env.AGENT_DB as unknown as MockD1Database;
    const now = new Date("2026-11-29T12:00:00.000Z");
    // The enrich jobs run every 60 minutes; a run 10 minutes
    // ago is inside the interval.
    await seedRun(d1, ENRICH_ID, "2026-11-29T11:50:00.000Z");
    const result = await fireDuePipelineSchedules(env, now);
    expect(starts).not.toContain(ENRICH_ID);
    expect(result.skipped).toBeGreaterThan(0);
  });

  it("skips a paused spec and never dispatches it", async () => {
    const starts: string[] = [];
    const env = tickEnv({ PIPELINE_DISPATCHER_SEAMS: workflowSeams(starts) });
    const d1 = env.AGENT_DB as unknown as MockD1Database;
    await seedPaused(d1, ENRICH_ID);
    const now = new Date("2026-11-29T12:00:00.000Z");
    const result = await fireDuePipelineSchedules(env, now);
    expect(starts).not.toContain(ENRICH_ID);
    expect(result.skipped).toBeGreaterThan(0);
  });

  it("skips a job whose instance is already running", async () => {
    const starts: string[] = [];
    const env = tickEnv({ PIPELINE_DISPATCHER_SEAMS: workflowSeams(starts) });
    const d1 = env.AGENT_DB as unknown as MockD1Database;
    // Definitions must exist first: a fresh ensure (inside the
    // first collection) defines every job and resets its
    // instance row to idle, so the running row is seeded after.
    await collectPipelineScheduleSpecs(undefined, undefined, { env } as never);
    await seedRunningInstance(d1, ENRICH_ID);
    const now = new Date("2026-11-29T12:00:00.000Z");
    const result = await fireDuePipelineSchedules(env, now);
    expect(starts).not.toContain(ENRICH_ID);
    expect(result.skipped).toBeGreaterThan(0);
  });

  it("one failing dispatch lands in errors and never stops the others", async () => {
    const starts: string[] = [];
    const env = tickEnv({
      PIPELINE_DISPATCHER_SEAMS: {
        startWorkflow: async (jobId: string) => {
          starts.push(jobId);
          if (jobId === FEED_ID) throw new Error("workflow start refused");
          return { instanceId: `wf-${jobId}` };
        },
        workflowStatus: async () => ({
          status: "complete",
          output: { runId: "run-1", state: "completed" },
        }),
      },
    });
    const now = new Date("2026-11-29T12:00:00.000Z");
    const result = await fireDuePipelineSchedules(env, now);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]!.jobId).toBe(FEED_ID);
    expect(starts).toContain(ENRICH_ID);
    expect(result.fired).toBeGreaterThan(0);
  });

  it("fires nothing and never throws without AGENT_DB", async () => {
    const env = { PIPELINE_DISPATCHER_SEAMS: workflowSeams([]) } as unknown as Env;
    const result = await fireDuePipelineSchedules(env, new Date());
    expect(result).toEqual({ fired: 0, skipped: 0, errors: [] });
  });
});
