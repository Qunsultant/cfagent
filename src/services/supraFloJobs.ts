/**
 * Unified SupraFlo async-job & ID-resolution service (#7347 / #7349).
 *
 * Replaces parallel async-job stores (`agent_mcp_jobs`, `mas_async_jobs`) for
 * all v2 REST routes and v2 MCP tools so both surfaces execute and observe jobs
 * through ONE engine: SupraFlo (`DiscreteJobWorkflow` / `runDiscreteJobExecutor`
 * + `D1JobRunRecordStore` + D1 `mas_runs`).
 */
import type { Env } from "../types";
import { getV2FoundationConfig } from "../config/v2Config";
import { createJobRunRecordAdapter } from "../data/createJobRunRecordPorts";
import { createDrizzleD1Db } from "../data/d1QueryLogger";
import { masRuns } from "../data/drizzleSchema";
import { lookupRunIdInD1 } from "../data/d1WorkerApiQueryAdapter";
import {
  normalizeJobRunTrigger,
  type JobRunRecord,
} from "../data/jobRunRecordPorts";
import { resolveIaaaTenant } from "../security/iaaaGithubEndToEnd";
import { resolvePlatformId } from "../security/attributionEnvelope";
import {
  DISCRETE_JOB_IDS,
  isDiscreteJobId,
  runDiscreteJobExecutor,
} from "./discreteJobExecutors";
import { newRunId, parseId } from "./executionTreeIds";
import { toIdResolution, type IdResolution } from "./idResolution";

function safeParseId(id: string) {
  try {
    return parseId(id);
  } catch {
    return null;
  }
}

export interface WorkflowHandleLike {
  create?: (opts: { id?: string; params?: Record<string, unknown> }) => Promise<{ id?: string }>;
  get?: (id: string) => Promise<{ status?: () => Promise<{ status?: string; output?: unknown; error?: unknown }> }>;
}

export interface SubmitSupraFloJobInput {
  env: Env;
  job: string;
  userLogin?: string;
  trigger?: string;
  scheduleId?: string;
}

export interface SubmitSupraFloJobResult {
  runId: string;
  job: string;
  engine: "supraflo-workflow" | "supraflo-executor";
  status: "queued" | "success" | "failure" | "skipped";
  descriptor?: string;
  workflowInstanceId?: string;
}

export interface SupraFloJobView {
  runId: string;
  jobId: string;
  system: string;
  operation: string;
  outcome: string;
  trigger: string;
  started: string;
  finished: string;
  descriptor: string | null;
  error: string | null;
}

function toJobView(record: JobRunRecord): SupraFloJobView {
  return {
    runId: record.workflowId ?? record.asyncJobId ?? `${record.jobId}:${record.started}`,
    jobId: record.jobId,
    system: record.system,
    operation: record.operation,
    outcome: record.outcome,
    trigger: record.trigger ?? record.triggeredBy,
    started: record.started,
    finished: record.finished,
    descriptor: record.descriptor ?? null,
    error: record.error ?? null,
  };
}

function getAgentDb(env: Env): D1Database | null {
  const raw = (env as unknown as { AGENT_DB?: unknown })?.AGENT_DB;
  if (!raw || typeof (raw as { prepare?: unknown }).prepare !== "function") {
    return null;
  }
  return raw as D1Database;
}

async function recordRunInMasRuns(params: {
  env: Env;
  runId: string;
  jobKind: string;
  trigger: string;
}): Promise<void> {
  const rawDb = getAgentDb(params.env);
  if (!rawDb) return;
  try {
    const db = createDrizzleD1Db(rawDb);
    await db
      .insert(masRuns)
      .values({
        runId: params.runId,
        family: "supraflo",
        jobKind: params.jobKind,
        trigger: params.trigger,
      })
      .onConflictDoNothing();
  } catch {
    // Non-fatal: canonical run ledger in job_run_records stays primary.
  }
}

/**
 * Submit a job to SupraFlo (`DiscreteJobWorkflow` when bound, or the canonical
 * SupraFlo discrete executor inline), minting a single `run:...` ID via
 * `executionTreeIds.newRunId` and recording into D1 `job_run_records` + `mas_runs`.
 */
export async function submitSupraFloJob(
  input: SubmitSupraFloJobInput,
): Promise<SubmitSupraFloJobResult> {
  if (!isDiscreteJobId(input.job)) {
    throw new Error(
      `supraflo_unknown_job: unknown SupraFlo discrete job "${input.job}"; supported: ${DISCRETE_JOB_IDS.join(", ")}.`,
    );
  }
  const runId = newRunId();
  const trigger = normalizeJobRunTrigger(input.trigger);
  const wf = (input.env as unknown as { DISCRETE_JOB_WORKFLOW?: WorkflowHandleLike })?.DISCRETE_JOB_WORKFLOW;

  if (wf && typeof wf.create === "function") {
    const created = await wf.create({
      id: runId,
      params: {
        job: input.job,
        ...(input.userLogin ? { userLogin: input.userLogin } : {}),
        ...(input.scheduleId ? { scheduleId: input.scheduleId } : {}),
        trigger,
      },
    });
    await recordRunInMasRuns({
      env: input.env,
      runId,
      jobKind: input.job,
      trigger,
    });
    return {
      runId,
      job: input.job,
      engine: "supraflo-workflow",
      status: "queued",
      workflowInstanceId: created?.id ?? runId,
    };
  }

  const startedIso = new Date().toISOString();
  const discreteTrigger = trigger === "scheduled" ? "scheduled" : "manual";
  const outcome = await runDiscreteJobExecutor(input.env, input.job, {
    ...(input.userLogin ? { userLogin: input.userLogin } : {}),
    ...(input.scheduleId ? { scheduleId: input.scheduleId } : {}),
    trigger: discreteTrigger,
  });
  const finishedIso = new Date().toISOString();

  const runAdapter = createJobRunRecordAdapter(input.env);
  if (runAdapter) {
    const tenantId = resolveIaaaTenant(input.env);
    const platformId = resolvePlatformId((input.env as unknown as { PLATFORM_ID?: string })?.PLATFORM_ID);
    await runAdapter.record({
      system: "job-pipeline",
      jobId: input.job,
      operation: input.job,
      started: startedIso,
      finished: finishedIso,
      outcome: outcome.outcome,
      triggeredBy: trigger,
      trigger,
      scheduleId: input.scheduleId ?? null,
      asyncJobId: null,
      workflowId: runId,
      tenantId,
      platformId,
      descriptor: outcome.descriptor,
      ...(outcome.error ? { error: outcome.error } : {}),
      ...(outcome.detail ? { detail: outcome.detail } : {}),
    });
  }
  await recordRunInMasRuns({
    env: input.env,
    runId,
    jobKind: input.job,
    trigger,
  });

  return {
    runId,
    job: input.job,
    engine: "supraflo-executor",
    status: outcome.outcome,
    descriptor: outcome.descriptor,
  };
}

/** List SupraFlo run records from D1 `job_run_records`. */
export async function listSupraFloJobs(params: {
  env: Env;
  jobId?: string;
  limit?: number;
}): Promise<{ jobs: SupraFloJobView[]; storeAvailable: boolean }> {
  const cfg = getV2FoundationConfig();
  const boundedLimit = Math.min(
    Math.max(1, params.limit ?? cfg.defaultJobsLimit),
    cfg.maxJobsLimit,
  );
  const adapter = createJobRunRecordAdapter(params.env);
  if (!adapter) {
    return { jobs: [], storeAvailable: false };
  }
  const rows = params.jobId
    ? await adapter.listByJob(params.jobId, boundedLimit)
    : await adapter.listRecent(boundedLimit);
  return {
    jobs: rows.map(toJobView),
    storeAvailable: true,
  };
}

/** Look up a SupraFlo run by `runId` (matching `workflowId`, `asyncJobId`, or latest `jobId`). */
export async function getSupraFloJobStatus(params: {
  env: Env;
  runId: string;
}): Promise<{ found: boolean; job: SupraFloJobView | null; workflowStatus?: string | null }> {
  const wf = (params.env as unknown as { DISCRETE_JOB_WORKFLOW?: WorkflowHandleLike })?.DISCRETE_JOB_WORKFLOW;
  let workflowStatus: string | null = null;
  if (wf && typeof wf.get === "function") {
    try {
      const handle = await wf.get(params.runId);
      const st = await handle?.status?.();
      if (st?.status) workflowStatus = st.status;
    } catch {
      workflowStatus = null;
    }
  }

  const adapter = createJobRunRecordAdapter(params.env);
  if (!adapter) {
    return {
      found: workflowStatus !== null,
      job: null,
      ...(workflowStatus !== null ? { workflowStatus } : {}),
    };
  }
  const recent = await adapter.listRecent(getV2FoundationConfig().maxJobsLimit);
  const match = recent.find(
    (r) =>
      r.workflowId === params.runId ||
      r.asyncJobId === params.runId ||
      r.jobId === params.runId,
  );
  return {
    found: Boolean(match) || workflowStatus !== null,
    job: match ? toJobView(match) : null,
    ...(workflowStatus !== null ? { workflowStatus } : {}),
  };
}

/** Look up a canonical `run:...`, derived (`stage:`/`step:`/`event:`), or alias ID against D1 `mas_runs`. */
export async function lookupSupraFloId(params: {
  env: Env;
  id: string;
}): Promise<{ resolution: IdResolution; storeAvailable: boolean }> {
  const rawDb = getAgentDb(params.env);
  if (!rawDb) {
    return {
      resolution: toIdResolution(params.id, { found: false, id: params.id }),
      storeAvailable: false,
    };
  }

  const parsed = safeParseId(params.id);
  if (parsed && parsed.type !== "run" && parsed.runBody) {
    const derivedRunKey = ["run", parsed.runBody].join(":");
    const res = await lookupRunIdInD1(rawDb, derivedRunKey);
    if (res.found) {
      return {
        resolution: toIdResolution(params.id, { ...res, kind: "derived" }),
        storeAvailable: true,
      };
    }
  }

  const res = await lookupRunIdInD1(rawDb, params.id);
  return {
    resolution: toIdResolution(params.id, res),
    storeAvailable: true,
  };
}
