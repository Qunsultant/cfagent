/**
 * Unified SupraFlo async-job & ID-resolution service (#7347 / #7349).
 *
 * Replaces parallel async-job stores (`agent_mcp_jobs`, `mas_async_jobs`) for
 * all v2 REST routes and v2 MCP tools so both surfaces execute and observe jobs
 * through ONE engine: SupraFlo (`DiscreteJobWorkflow` / `runDiscreteJobExecutor`
 * + `D1JobRunRecordStore` + D1 `mas_runs`).
 */
import { desc, eq } from "drizzle-orm";
import type { Env } from "../../../types";
import { getV2FoundationConfig } from "../../../config/v2Config";
import { createJobRunRecordAdapter } from "../../../data/createJobRunRecordPorts";
import { createDrizzleD1Db } from "../../../data/d1QueryLogger";
import { jobRunRecords, masRunAliases, masRuns } from "../../../data/drizzleSchema";
import { lookupRunIdInD1 } from "../../../data/d1WorkerApiQueryAdapter";
import { normalizeJobRunTrigger, type JobRunRecord } from "../../../data/jobRunRecordPorts";
import { resolveIaaaTenant } from "../adapters/gateway";
import { resolvePlatformId } from "@supra/sec/audit/attributionEnvelope";
import {
  DISCRETE_JOB_IDS,
  isDiscreteJobId,
  runDiscreteJobExecutor,
} from "../core/discreteJobExecutors";
import { newAsyncJobId, newRunId, parseId } from "../../../services/executionTreeIds";
import { toIdResolution, type IdResolution } from "../../../services/idResolution";

function safeParseId(id: string) {
  try {
    return parseId(id);
  } catch {
    return null;
  }
}

export interface WorkflowHandleLike {
  create?: (opts: { id?: string; params?: Record<string, unknown> }) => Promise<{ id?: string }>;
  get?: (id: string) => Promise<{
    status?: () => Promise<{
      status?: string;
      output?: unknown;
      error?: unknown;
    }>;
  }>;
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
  const wf = (input.env as unknown as { DISCRETE_JOB_WORKFLOW?: WorkflowHandleLike })
    ?.DISCRETE_JOB_WORKFLOW;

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
    const platformId = resolvePlatformId(
      (input.env as unknown as { PLATFORM_ID?: string })?.PLATFORM_ID,
    );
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
export async function getSupraFloJobStatus(params: { env: Env; runId: string }): Promise<{
  found: boolean;
  job: SupraFloJobView | null;
  workflowStatus?: string | null;
}> {
  const wf = (params.env as unknown as { DISCRETE_JOB_WORKFLOW?: WorkflowHandleLike })
    ?.DISCRETE_JOB_WORKFLOW;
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
      r.workflowId === params.runId || r.asyncJobId === params.runId || r.jobId === params.runId,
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

export interface SupraFloMcpJobRecord {
  id: string;
  runId: string;
  engine: "supraflo";
  ownerLogin: string;
  tenantId: string | null;
  receiptHash: string | null;
  capability: string;
  toolName: string;
  status: "queued" | "running" | "completed" | "failed";
  payload: unknown;
  result: unknown | null;
  errorText: string | null;
  traceparent: string | null;
  createdAtMs: number;
  updatedAtMs: number;
}

interface SerializedSupraFloMcpJob extends SupraFloMcpJobRecord {
  __suprafloMcpJob: true;
}

let lastMcpMonotonicMs = 0;

function nextMcpMonotonicMs(): number {
  const now = Date.now();
  lastMcpMonotonicMs = now > lastMcpMonotonicMs ? now : lastMcpMonotonicMs + 1;
  return lastMcpMonotonicMs;
}

function parseSupraFloMcpDetail(detail: string | null | undefined): SupraFloMcpJobRecord | null {
  if (!detail) return null;
  try {
    const parsed = JSON.parse(detail) as Partial<SerializedSupraFloMcpJob>;
    if (!parsed || parsed.__suprafloMcpJob !== true || typeof parsed.id !== "string") {
      return null;
    }
    return {
      id: parsed.id,
      runId: typeof parsed.runId === "string" ? parsed.runId : parsed.id,
      engine: "supraflo",
      ownerLogin: typeof parsed.ownerLogin === "string" ? parsed.ownerLogin : "",
      tenantId: typeof parsed.tenantId === "string" ? parsed.tenantId : null,
      receiptHash: typeof parsed.receiptHash === "string" ? parsed.receiptHash : null,
      capability: typeof parsed.capability === "string" ? parsed.capability : "",
      toolName: typeof parsed.toolName === "string" ? parsed.toolName : "",
      status:
        parsed.status === "queued" ||
        parsed.status === "running" ||
        parsed.status === "completed" ||
        parsed.status === "failed"
          ? parsed.status
          : "queued",
      payload: parsed.payload ?? {},
      result: parsed.result ?? null,
      errorText: typeof parsed.errorText === "string" ? parsed.errorText : null,
      traceparent: typeof parsed.traceparent === "string" ? parsed.traceparent : null,
      createdAtMs: typeof parsed.createdAtMs === "number" ? parsed.createdAtMs : 0,
      updatedAtMs: typeof parsed.updatedAtMs === "number" ? parsed.updatedAtMs : 0,
    };
  } catch {
    return null;
  }
}

async function recordSupraFloRunAlias(params: {
  env: Env;
  runId: string;
  alias: string;
}): Promise<void> {
  const rawDb = getAgentDb(params.env);
  if (!rawDb) return;
  try {
    const db = createDrizzleD1Db(rawDb);
    await db
      .insert(masRunAliases)
      .values({ alias: params.alias, runId: params.runId })
      .onConflictDoNothing();
  } catch {
    // Best-effort alias index in mas_run_aliases.
  }
}

/**
 * Submit a queued MCP or paid scanner tool job through SupraFlo (`job_run_records`
 * + `mas_runs` + `mas_run_aliases`), eliminating parallel `agent_mcp_jobs` writes.
 */
export async function submitSupraFloMcpJob(input: {
  env: Env;
  jobId?: string;
  ownerLogin: string;
  tenantId?: string | null;
  receiptHash?: string | null;
  capability: string;
  toolName: string;
  payload: unknown;
  traceparent?: string | null;
  runner: () => Promise<unknown>;
  executionWaiter?: (promise: Promise<unknown>) => void;
}): Promise<{
  jobId: string;
  runId: string;
  status: "queued";
  engine: "supraflo";
  statusUrl: string;
}> {
  const adapter = createJobRunRecordAdapter(input.env);
  if (!adapter) {
    throw new Error("SupraFlo job store is unavailable: AGENT_DB is not bound.");
  }
  const ownerLogin = input.ownerLogin.trim();
  if (!ownerLogin) {
    throw new Error("submitSupraFloMcpJob requires a non-empty ownerLogin");
  }

  const jobId = input.jobId?.trim() || newAsyncJobId();
  const runId = newRunId();
  const createdAtMs = nextMcpMonotonicMs();
  const startedIso = new Date(createdAtMs).toISOString();
  const tenantId = input.tenantId ?? resolveIaaaTenant(input.env);
  const platformId = resolvePlatformId(
    (input.env as unknown as { PLATFORM_ID?: string })?.PLATFORM_ID,
  );

  await recordRunInMasRuns({
    env: input.env,
    runId,
    jobKind: input.capability,
    trigger: "agent",
  });
  await recordSupraFloRunAlias({ env: input.env, runId, alias: jobId });

  const baseRecord: SerializedSupraFloMcpJob = {
    __suprafloMcpJob: true,
    id: jobId,
    runId,
    engine: "supraflo",
    ownerLogin,
    tenantId: input.tenantId ?? null,
    receiptHash: input.receiptHash ?? null,
    capability: input.capability,
    toolName: input.toolName,
    status: "queued",
    payload: input.payload ?? {},
    result: null,
    errorText: null,
    traceparent: input.traceparent ?? null,
    createdAtMs,
    updatedAtMs: createdAtMs,
  };

  await adapter.record({
    system: "job-pipeline",
    jobId: input.toolName,
    operation: input.capability,
    started: startedIso,
    finished: startedIso,
    outcome: "skipped",
    triggeredBy: "manual",
    trigger: "manual",
    asyncJobId: jobId,
    workflowId: runId,
    tenantId,
    platformId,
    userId: ownerLogin,
    descriptor: `SupraFlo MCP job queued (${input.toolName})`,
    detail: JSON.stringify(baseRecord),
  });

  const runWork = (async () => {
    try {
      const result = await input.runner();
      const updatedAtMs = nextMcpMonotonicMs();
      const finishedIso = new Date(updatedAtMs).toISOString();
      const completedDetail: SerializedSupraFloMcpJob = {
        ...baseRecord,
        status: "completed",
        result: result ?? null,
        errorText: null,
        updatedAtMs,
      };
      await adapter.record({
        system: "job-pipeline",
        jobId: input.toolName,
        operation: input.capability,
        started: startedIso,
        finished: finishedIso,
        outcome: "success",
        triggeredBy: "manual",
        trigger: "manual",
        asyncJobId: jobId,
        workflowId: runId,
        tenantId,
        platformId,
        userId: ownerLogin,
        descriptor: `SupraFlo MCP job completed (${input.toolName})`,
        detail: JSON.stringify(completedDetail),
      });
    } catch (err) {
      const updatedAtMs = nextMcpMonotonicMs();
      const finishedIso = new Date(updatedAtMs).toISOString();
      const errMsg = err instanceof Error ? err.message : String(err);
      const failedDetail: SerializedSupraFloMcpJob = {
        ...baseRecord,
        status: "failed",
        errorText: errMsg,
        updatedAtMs,
      };
      await adapter.record({
        system: "job-pipeline",
        jobId: input.toolName,
        operation: input.capability,
        started: startedIso,
        finished: finishedIso,
        outcome: "failure",
        triggeredBy: "manual",
        trigger: "manual",
        asyncJobId: jobId,
        workflowId: runId,
        tenantId,
        platformId,
        userId: ownerLogin,
        error: errMsg,
        descriptor: `SupraFlo MCP job failed (${input.toolName})`,
        detail: JSON.stringify(failedDetail),
      });
    }
  })();

  if (input.executionWaiter) {
    input.executionWaiter(runWork);
  }

  return {
    jobId,
    runId,
    status: "queued",
    engine: "supraflo",
    statusUrl: `${getV2FoundationConfig().apiPrefix}/jobs/${runId}`,
  };
}

function matchesSupraFloMcpScope(
  rec: SupraFloMcpJobRecord,
  scope: { ownerLogin?: string; receiptHash?: string },
): boolean {
  if (scope.receiptHash) {
    return rec.receiptHash === scope.receiptHash;
  }
  if (scope.ownerLogin) {
    return rec.ownerLogin === scope.ownerLogin;
  }
  return false;
}

/** Read a SupraFlo-backed MCP or scanner async job strictly scoped to ownerLogin or receiptHash. */
export async function getSupraFloMcpJob(
  env: Env,
  params: { jobId: string; ownerLogin?: string; receiptHash?: string },
): Promise<SupraFloMcpJobRecord | null> {
  const rawDb = getAgentDb(env);
  if (!rawDb) return null;
  const db = createDrizzleD1Db(rawDb);
  const rows = await db
    .select({ detail: jobRunRecords.detail })
    .from(jobRunRecords)
    .where(eq(jobRunRecords.asyncJobId, params.jobId))
    .orderBy(desc(jobRunRecords.id))
    .limit(10);

  const parsed = rows
    .map((r) => parseSupraFloMcpDetail(r.detail))
    .filter((r): r is SupraFloMcpJobRecord => r !== null && matchesSupraFloMcpScope(r, params));
  if (parsed.length === 0) return null;
  const terminal = parsed.find((r) => r.status === "completed" || r.status === "failed");
  return terminal ?? parsed[0];
}

/** List SupraFlo-backed MCP or scanner async jobs strictly scoped to ownerLogin or receiptHash. */
export async function listSupraFloMcpJobs(
  env: Env,
  params: { ownerLogin?: string; receiptHash?: string; limit?: number },
): Promise<SupraFloMcpJobRecord[]> {
  const rawDb = getAgentDb(env);
  if (!rawDb) return [];
  const db = createDrizzleD1Db(rawDb);
  const scanLimit = Math.max(20, Math.min(200, (params.limit ?? 20) * 4));
  const rows = await db
    .select({ detail: jobRunRecords.detail })
    .from(jobRunRecords)
    .orderBy(desc(jobRunRecords.id))
    .limit(scanLimit);

  const byJobId = new Map<string, SupraFloMcpJobRecord>();
  for (const row of rows) {
    const rec = parseSupraFloMcpDetail(row.detail);
    if (!rec || !matchesSupraFloMcpScope(rec, params)) continue;
    const prev = byJobId.get(rec.id);
    if (
      !prev ||
      ((rec.status === "completed" || rec.status === "failed") &&
        prev.status !== "completed" &&
        prev.status !== "failed")
    ) {
      byJobId.set(rec.id, rec);
    }
    if (
      byJobId.size >= (params.limit ?? 20) &&
      (prev?.status === "completed" || prev?.status === "failed")
    ) {
      continue;
    }
  }
  return Array.from(byJobId.values()).slice(0, params.limit ?? 20);
}
