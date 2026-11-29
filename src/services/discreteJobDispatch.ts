/**
 * Discrete-job dispatch (#6798, SupraFlo R2 parity slice A3).
 *
 * The dispatch trio for discrete scheduled jobs, mirroring the A1 feed /
 * pipeline trio shape (`src/agents/scheduledTasksPipeline.ts`):
 * `startDiscreteJob` (create without awaiting), `awaitDiscreteJobOutcome`
 * (poll one started instance to settlement), `dispatchDiscreteJob` (resolve
 * `DISCRETE_JOB_RESIDENCY` and run in that residency, awaiting the outcome).
 *
 * Workflow residency (R2, default) starts a DiscreteJobWorkflow instance
 * through the same managed-workflow seam the pipeline dispatch uses; the
 * workflow's `run()` returns the executor's outcome, so the await parses the
 * instance output back into a `DiscreteJobOutcome`. Host residency (R1)
 * runs the same executor inline over the same D1 stores. In-memory (R3)
 * refuses by name — no in-memory composition exists in production, exactly
 * like the pipeline selector.
 *
 * The await bound defaults to 300s (the #4848 manual-route bound) and the
 * poll to 1s; both are externalized (`DISCRETE_JOB_AWAIT_TIMEOUT_MS`,
 * `DISCRETE_JOB_POLL_MS`). Management UX for the residency + bounds is a
 * recorded follow-up (same position as A1 D9), not this slice.
 */
import type { Env } from "../types";
import {
  resolveDiscreteJobResidency,
  type DiscreteJobResidency,
} from "./discreteJobResidency";
import {
  DISCRETE_JOB_EXECUTORS,
  isDiscreteJobId,
  runDiscreteJobExecutor,
  type DiscreteJobExecutor,
  type DiscreteJobId,
  type DiscreteJobOutcome,
  type DiscreteJobParams,
} from "./discreteJobExecutors";
import {
  readManagedWorkflowStatus,
  startManagedWorkflowInstance,
  type ManagedWorkflowBinding,
  type ManagedWorkflowStatus,
} from "../workflows/workflowInstanceSeam";

/** Default await bound (ms): the #4848 manual-route bound. */
export const DEFAULT_DISCRETE_JOB_AWAIT_TIMEOUT_MS = 300_000;
/** Default status poll interval (ms). */
export const DEFAULT_DISCRETE_JOB_POLL_MS = 1_000;

export function resolveDiscreteJobAwaitTimeoutMs(
  env: Record<string, unknown> | undefined | null,
): number {
  const raw = env?.["DISCRETE_JOB_AWAIT_TIMEOUT_MS"];
  if (raw === undefined || raw === null || raw === "") {
    return DEFAULT_DISCRETE_JOB_AWAIT_TIMEOUT_MS;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(
      `DISCRETE_JOB_AWAIT_TIMEOUT_MS must be a positive number of milliseconds, got ${JSON.stringify(raw)}`,
    );
  }
  return parsed;
}

export function resolveDiscreteJobPollMs(
  env: Record<string, unknown> | undefined | null,
): number {
  const raw = env?.["DISCRETE_JOB_POLL_MS"];
  if (raw === undefined || raw === null || raw === "") {
    return DEFAULT_DISCRETE_JOB_POLL_MS;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(
      `DISCRETE_JOB_POLL_MS must be a positive number of milliseconds, got ${JSON.stringify(raw)}`,
    );
  }
  return parsed;
}

/**
 * Test-only seams, read from `DISCRETE_JOB_DISPATCH_SEAMS` on env
 * (the A1 `PIPELINE_DISPATCHER_SEAMS` idiom): a whole-start override, a
 * status reader, and per-job executor overrides for host-mode tests.
 * Never set in production.
 */
export interface DiscreteJobDispatchSeams {
  startWorkflow?: (
    job: DiscreteJobId,
    params: DiscreteJobParams,
  ) => Promise<{ instanceId: string }>;
  workflowStatus?: (instanceId: string) => Promise<ManagedWorkflowStatus>;
  executors?: Partial<Record<DiscreteJobId, DiscreteJobExecutor>>;
}

export function readDiscreteJobDispatchSeams(
  env: Record<string, unknown> | undefined | null,
): DiscreteJobDispatchSeams {
  const raw = env?.["DISCRETE_JOB_DISPATCH_SEAMS"];
  if (raw === undefined || raw === null || raw === "") return {};
  if (typeof raw === "object" && !Array.isArray(raw)) {
    return raw as DiscreteJobDispatchSeams;
  }
  try {
    const parsed: unknown = JSON.parse(String(raw));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as DiscreteJobDispatchSeams;
    }
  } catch {
    // A malformed seam is a test-composition error, not a production
    // state: fall through to no seams rather than failing a dispatch
    // on unparseable test input.
  }
  return {};
}

/** Env as the string-keyed record the resolvers read (Env has no index signature). */
function envRecord(env: Env | null | undefined): Record<string, unknown> {
  return (env ?? {}) as unknown as Record<string, unknown>;
}

export interface DiscreteJobDispatchStart {
  residency: DiscreteJobResidency;
  /** Workflow instance id (R2) or `"host"` (R1, executed inline). */
  dispatchId: string;
  workflowInstanceId?: string;
}

function requireDiscreteJob(job: string): DiscreteJobId {
  if (!isDiscreteJobId(job)) {
    throw new Error(
      `discrete_job_unknown: no discrete job "${job}" is registered for R2 dispatch.`,
    );
  }
  return job;
}

function requireDiscreteWorkflowBinding(
  env: Env | null | undefined,
): ManagedWorkflowBinding {
  // A nullish env fails closed with the named error, never a
  // TypeError on the binding read.
  const workflow = (env as { DISCRETE_JOB_WORKFLOW?: unknown } | null | undefined)?.DISCRETE_JOB_WORKFLOW;
  if (!workflow || typeof (workflow as { create?: unknown }).create !== "function") {
    throw new Error(
      "discrete_job_workflow_not_configured: the DISCRETE_JOB_WORKFLOW binding is not configured in this deployment; the run was not dispatched.",
    );
  }
  return workflow as ManagedWorkflowBinding;
}

/**
 * Start one discrete job's workflow instance without awaiting its outcome.
 * The instance id is the identity: simultaneous dispatches each await their
 * own instance, so a winner's outcome is never read as a loser's.
 */
export async function startDiscreteJob(
  env: Env | null | undefined,
  job: string,
  params: DiscreteJobParams = {},
  seams: DiscreteJobDispatchSeams = readDiscreteJobDispatchSeams(envRecord(env)),
): Promise<{ instanceId: string }> {
  const jobId = requireDiscreteJob(job);
  if (seams.startWorkflow) {
    return seams.startWorkflow(jobId, params);
  }
  const binding = requireDiscreteWorkflowBinding(env);
  if (!env?.AGENT_DB) {
    throw new Error(
      "discrete_job_workflow_not_configured: the AGENT_DB binding the workflow residency reads is not configured in this deployment.",
    );
  }
  const started = await startManagedWorkflowInstance(binding, {
    id: `${jobId.replace(/[^a-zA-Z0-9_-]/g, "-")}-${crypto.randomUUID().slice(0, 8)}`,
    params: {
      job: jobId,
      ...(params.userLogin ? { userLogin: params.userLogin } : {}),
      ...(params.scheduleId ? { scheduleId: params.scheduleId } : {}),
      ...(params.trigger ? { trigger: params.trigger } : {}),
      ...(params.itemsByUser ? { itemsByUser: params.itemsByUser } : {}),
      ...(params.nowMs !== undefined ? { nowMs: params.nowMs } : {}),
    },
    workflowName: "DISCRETE_JOB_WORKFLOW",
  });
  return { instanceId: started.workflowId };
}

/** Parse one settled instance's output back into the executor's outcome. */
export function parseDiscreteJobWorkflowOutcome(
  job: DiscreteJobId,
  instanceId: string,
  output: unknown,
): DiscreteJobOutcome {
  const record =
    output && typeof output === "object" && !Array.isArray(output)
      ? (output as Record<string, unknown>)
      : null;
  if (
    !record ||
    record.job !== job ||
    (record.outcome !== "success" &&
      record.outcome !== "failure" &&
      record.outcome !== "skipped") ||
    typeof record.descriptor !== "string"
  ) {
    throw new Error(
      `discrete_job_workflow_outcome_unreadable: workflow instance "${instanceId}" for discrete job "${job}" completed without a readable run outcome.`,
    );
  }
  return {
    job,
    outcome: record.outcome as DiscreteJobOutcome["outcome"],
    descriptor: record.descriptor,
    ...(typeof record.detail === "string" ? { detail: record.detail } : {}),
    ...(typeof record.error === "string" ? { error: record.error } : {}),
  };
}

/**
 * Await one already-started discrete-job workflow instance's outcome. The
 * instance id is the identity. Mirrors the A1 await loop: `complete` parses
 * the output, `errored`/`terminated` throw the instance error, and the
 * bound throws a named deadline error.
 */
export async function awaitDiscreteJobOutcome(
  env: Env | null | undefined,
  job: string,
  instanceId: string,
  opts: { deadlineMs?: number; seams?: DiscreteJobDispatchSeams } = {},
): Promise<DiscreteJobOutcome> {
  const jobId = requireDiscreteJob(job);
  const seams = opts.seams ?? readDiscreteJobDispatchSeams(envRecord(env));
  const boundMs = resolveDiscreteJobAwaitTimeoutMs(envRecord(env));
  const pollMs = resolveDiscreteJobPollMs(envRecord(env));
  const deadline = opts.deadlineMs ?? Date.now() + boundMs;
  const readStatus = async (): Promise<ManagedWorkflowStatus> => {
    if (seams.workflowStatus) return seams.workflowStatus(instanceId);
    const binding = requireDiscreteWorkflowBinding(env);
    return readManagedWorkflowStatus(binding, instanceId);
  };
  for (;;) {
    const status = await readStatus();
    if (status.status === "complete") {
      return parseDiscreteJobWorkflowOutcome(jobId, instanceId, status.output);
    }
    if (status.status === "errored" || status.status === "terminated") {
      throw new Error(
        status.error?.message ??
          `discrete_job_workflow_${status.status}: workflow instance "${instanceId}" for discrete job "${jobId}" ${status.status} without an error message.`,
      );
    }
    if (Date.now() >= deadline) {
      throw new Error(
        `discrete_job_dispatch_deadline_exceeded: discrete job "${jobId}" dispatch did not settle within ${boundMs}ms.`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

/**
 * Dispatch one discrete job in the configured residency and await its
 * outcome. Workflow (R2) is the default for every job, selected by
 * DISCRETE_JOB_RESIDENCY. Host (R1) runs the same executor inline over the
 * same D1 stores. In-memory (R3) refuses by name: no in-memory composition
 * exists in production.
 */
export async function dispatchDiscreteJob(
  env: Env | null | undefined,
  job: string,
  params: DiscreteJobParams = {},
  seams: DiscreteJobDispatchSeams = readDiscreteJobDispatchSeams(envRecord(env)),
): Promise<{ residency: DiscreteJobResidency; outcome: DiscreteJobOutcome; workflowInstanceId?: string }> {
  const jobId = requireDiscreteJob(job);
  const residency = resolveDiscreteJobResidency(envRecord(env));
  if (residency === "workflow") {
    const { instanceId } = await startDiscreteJob(env, jobId, params, seams);
    const outcome = await awaitDiscreteJobOutcome(env, jobId, instanceId, { seams });
    return { residency, outcome, workflowInstanceId: instanceId };
  }
  if (residency === "in-memory") {
    throw new Error(
      "discrete_job_in_memory_residency_unavailable: DISCRETE_JOB_RESIDENCY=in-memory requires an explicitly composed in-memory discrete-job control; this composition does not build one, so no run was created.",
    );
  }
  const executor = seams.executors?.[jobId] ?? DISCRETE_JOB_EXECUTORS[jobId];
  // A null env cannot reach this branch: the residency above
  // resolves a null env to workflow, which returns before here.
  const outcome = await executor(env as Env, params);
  return { residency, outcome };
}
