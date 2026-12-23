/**
 * Issue #3534 (Pipeline J1) — job status publication. Every
 * management-state transition is published as it happens, in the
 * messaging port's CloudEvents v1.0 envelope (the platform
 * envelope standard, #1739): type `job.<state>` as a first-class
 * type value, the job-routing extension `jobid` set, the run's
 * artifact keys carried as claim-check references in `data`
 * (never bulk payloads). Subscribers — the UX surfaces, the
 * copilot, and downstream pipeline stages awaiting an upstream
 * `job.completed` — consume through the messaging ports; a stage
 * publishes its completion and the next stage's subscription is
 * the pub/sub wiring J3–J6 build on.
 */
import {
  assertMessageEnvelope,
  type MessageEnvelope,
  type MessagePublisher,
} from "../../../messaging/messagingPorts";
import { stageIdempotencyKey } from "./stageMessage";
import { stageActionEventId } from "../../../services/executionTreeIds";
import type { JobRunState } from "../../../data/jobPipelinePorts";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/jobPipelineEvents",
});

/** The published transition vocabulary (the management states a run passes through). */
export type JobStatusEventState = JobRunState | "checkpointed";

export interface JobStatusEventInput {
  jobId: string;
  runId: string;
  state: JobStatusEventState;
  at: string;
  detail?: string;
  artifactKeys?: string[];
}

/** Build (and validate) the CloudEvents envelope for one transition. */
export function jobStatusEvent(input: JobStatusEventInput): MessageEnvelope {
  // The id is the idempotency key (messaging port contract), so it
  // must be unique per publication — two transitions to the same
  // state within one millisecond are distinct events.
  const suffix =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : Math.random().toString(36).slice(2);
  return assertMessageEnvelope({
    specversion: "1.0",
    id: `job-status:${input.runId}:${input.state}:${input.at}:${suffix}`,
    source: "job-pipeline",
    type: `job.${input.state}`,
    time: input.at,
    subject: input.jobId,
    jobid: input.jobId,
    data: {
      jobId: input.jobId,
      runId: input.runId,
      state: input.state,
      ...(input.detail !== undefined ? { detail: input.detail } : {}),
      ...(input.artifactKeys !== undefined ? { artifactKeys: input.artifactKeys } : {}),
    },
  });
}

/**
 * Publish one transition. Publication is best-effort by design
 * (the instance store is the durable truth; a failed publish
 * never fails the run) — but never silent: a rejected fan-out is
 * logged with its coded context.
 */
export async function publishJobStatus(
  publisher: MessagePublisher | null,
  input: JobStatusEventInput,
): Promise<void> {
  if (!publisher) return;
  try {
    const report = await publisher.publish(jobStatusEvent(input));
    if (report.failedTo.length > 0) {
      structuredLog.warn("publishJobStatus.status_publish_failed", {
        message: `[job-pipeline] status publish for job "${input.jobId}" run "${input.runId}" state "${input.state}" failed to: ${report.failedTo.join(", ")}`,
        jobId: input.jobId,
        runId: input.runId,
        state: input.state,
        failedTo: report.failedTo,
      });
    }
  } catch (error) {
    structuredLog.warn("publishJobStatus.status_publish_threw", {
      message: `[job-pipeline] status publish for job "${input.jobId}" run "${input.runId}" state "${input.state}" threw: ${error instanceof Error ? error.message : String(error)}`,
      jobId: input.jobId,
      runId: input.runId,
      state: input.state,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * A stage action or stage transition, published on the same
 * envelope (#3549, absorbing #3069): the eight control
 * operations (run / rerun / stop / resume / cancel / retire /
 * schedule / reschedule) and the unit transitions the driver
 * records (completed / failed / timed_out / stopped / cancelled /
 * retired). The
 * event is ADDRESSED by (runId, stageId) and carries the #2869
 * claim key for the stage (stageIdempotencyKey under the "jobs"
 * namespace), so a downstream consumer claims on exactly the
 * key the stage contract names. Stage publication happens
 * after the stage's output and checkpoint are persisted —
 * persist → checkpoint → publish, the stage contract's order.
 */
export type JobStageAction =
  | "run"
  | "rerun"
  /** Issue #6395 — a live run rewound to a named journal entry. */
  | "restart"
  | "stop"
  | "resume"
  /** Issue #4360 — published the moment a unit starts (the in-flight visible event). */
  | "started"
  | "cancel"
  | "retire"
  | "schedule"
  | "reschedule"
  | "completed"
  | "failed"
  | "timed_out"
  | "stopped"
  | "cancelled"
  | "retired";

export interface JobStageActionInput {
  jobId: string;
  runId: string;
  /** The stage id (job:<nodePath>) the action or transition addresses. */
  stageId: string;
  /** The unit the transition belongs to, for unit transitions. */
  unitId?: string;
  action: JobStageAction;
  at: string;
  /**
   * Issue #4360 — when the unit started, as the engine recorded it on the
   * checkpoint (the same field #4359 defines; no second timestamp). A
   * start event always carries it; a terminal event carries it when the
   * unit had started.
   */
  startedAt?: string;
  /** Issue #4360 — when the unit reached a terminal state (terminal actions only). */
  endedAt?: string;
  detail?: string;
}

/** Build (and validate) the CloudEvents envelope for one stage action/transition. */
export function jobStageActionEvent(input: JobStageActionInput): MessageEnvelope {
  const suffix =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : Math.random().toString(36).slice(2);
  // Issue #4774 (uniform convention, #5175): the event id is
  // `event:<runBody>:<stage>:<unit>:<action>:<atMillis>:<suffix>` — the
  // `<at>` is epoch millis, not ISO, because an ISO timestamp contains
  // `:` and no body may contain `:`. An unparseable `at` falls back to
  // the mint time rather than dropping the event.
  const parsedAt = Date.parse(input.at);
  const atMillis = Number.isNaN(parsedAt) ? Date.now() : parsedAt;
  return assertMessageEnvelope({
    specversion: "1.0",
    id: stageActionEventId(
      input.runId,
      input.stageId,
      input.unitId,
      input.action,
      atMillis,
      suffix,
    ),
    source: "job-pipeline",
    type: `job.stage.${input.action}`,
    time: input.at,
    subject: input.jobId,
    jobid: input.jobId,
    data: {
      jobId: input.jobId,
      runId: input.runId,
      stageId: input.stageId,
      ...(input.unitId !== undefined ? { unitId: input.unitId } : {}),
      action: input.action,
      idempotencyKey: stageIdempotencyKey(input.runId, input.stageId, "jobs"),
      ...(input.startedAt !== undefined ? { startedAt: input.startedAt } : {}),
      ...(input.endedAt !== undefined ? { endedAt: input.endedAt } : {}),
      ...(input.detail !== undefined ? { detail: input.detail } : {}),
    },
  });
}

/** Publish one stage action/transition. Best-effort, never silent — same discipline as publishJobStatus. */
export async function publishStageAction(
  publisher: MessagePublisher | null,
  input: JobStageActionInput,
): Promise<void> {
  if (!publisher) return;
  try {
    const report = await publisher.publish(jobStageActionEvent(input));
    if (report.failedTo.length > 0) {
      structuredLog.warn("publishStageAction.stage_publish_failed", {
        message: `[job-pipeline] stage publish for job "${input.jobId}" run "${input.runId}" stage "${input.stageId}" action "${input.action}" failed to: ${report.failedTo.join(", ")}`,
        jobId: input.jobId,
        runId: input.runId,
        stageId: input.stageId,
        action: input.action,
        failedTo: report.failedTo,
      });
    }
  } catch (error) {
    structuredLog.warn("publishStageAction.stage_publish_threw", {
      message: `[job-pipeline] stage publish for job "${input.jobId}" run "${input.runId}" stage "${input.stageId}" action "${input.action}" threw: ${error instanceof Error ? error.message : String(error)}`,
      jobId: input.jobId,
      runId: input.runId,
      stageId: input.stageId,
      action: input.action,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
