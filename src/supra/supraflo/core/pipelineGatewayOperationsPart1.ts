/** One-home extraction #7614: meshDoors -> src/supra/supraflo/core/pipelineGatewayOperations (Facade/Adapter/Strategy seams preserved, deps injected). */
import type { Env } from "../../../types";
import type { ScheduledGoal, ScheduleTick } from "../../../schedule";
import { getPipelineDispatcher } from "../doors/pipelineDispatcher";
import { AGENTIC_SPEND_AGENT_ID, type PaymentRecord } from "../../../payments/ledger";
import type { JobStatusRouteDeps } from "../../../server/routes/handlers/jobStatus";
import { getServiceUserLogin } from "@supra/sec/identity/serviceIdentity";
import type {
  JobDefinition,
  JobInstanceRecord,
  JobScheduleConfig,
} from "../../../data/jobPipelinePorts";
import type { JobStagesRead, JobStatusView } from "./jobPipelineEngine";
import type { JobRunTrigger } from "../../../data/jobRunRecordPorts";
import type { JobRunProvenance } from "../../../data/jobPipelinePorts";
import { JobPipelineError } from "./jobPipelineConfig";
import type { JobStageEventRecord } from "../../../data/jobStageEventPorts";
import { resolveFeedJobWithUniverse, type FeedJobSurfaceView } from "@supra/tap";
import {
  resolveEnrichJob,
  type EnrichJobSurfaceView,
} from "../adapters/enrichPipelineJobs";
import {
  resolveAnalyzeJob,
  type AnalyzeJobSurfaceView,
} from "../adapters/analyzePipelineJobs";
import {
  resolveGenerateJob,
  type GenerateJobSurfaceView,
} from "../adapters/generatePipelineJobs";
import type { DeliverJobSurfaceView } from "@supra/pub/jobs";
import {
  resolvePipelineChain,
  type PipelineChainSurfaceView,
} from "../adapters/chainPipelineJobs";
import {
  bridgeRunComplete,
  bridgeRunFail,
  bridgeRunStart,
} from "../adapters/runBridge";
import type { AsyncJobPorts } from "../../../data/createAsyncJobPorts";
import { isFeedDispatchShape, parseRowPayload, resolveFeedDispatchJobId } from "@supra/tap";
import { resolveStuckRunAlertThresholdMs } from "../../../config/stuckRunAlert";
import { MeshDoorError, requireActingLogin } from "@supra/via/door-identity";
import { controlPipelineStageViaGateway, replayPipelineRunViaGateway } from "./pipelineGatewayOperationsPart7";
import { getPipelineJobStatusViaGateway } from "./pipelineGatewayOperationsPart8";
// #8143: Worker executors are lazy-loaded in the door getters below;
// static imports close an import cycle through the pipeline catalogs.

// ---------------------------------------------------------------------------
// Typed stubs — the seam. Door-local interfaces over the agents'
// real RPC surfaces (the getScreenerDoors/getResearchExecutor cast
// precedent); tests fake the namespace at this boundary.
// ---------------------------------------------------------------------------

export interface PaymentsAgentGatewayStub {
  budgetCheck(req: {
    operation: string;
    amountCents: number;
    agentId: string;
  }): Promise<{ allowed: boolean; reason?: string }>;
  todaySpent(): Promise<number>;
  listPayments(limit?: number): Promise<PaymentRecord[]>;
  /** Typed for surface completeness; NOT called by any door
   *  operation in this slice (see the header: S10/G5 owns the chat
   *  paid-request flow). */
  processPaidRequest(req: {
    agentId: string;
    operation: string;
    amountCents: number;
    idempotencyKey: string;
    paymentProof: string;
  }): Promise<PaymentRecord>;
}

/**
 * Issue #4467 — the job-status route context, built where the doors live.
 * The acting login rides the verified request header (never a body
 * argument); the doors refuse an anonymous call by name. Kept out of
 * orchestrator.ts so that file stays inside its standing size budget.
 */
export function jobStatusRouteContext(env: Env, request: Request): JobStatusRouteDeps {
  const actingLogin = request.headers.get("x-user-login");
  return {
    readJobStatus: (jobId) => getPipelineJobStatusViaGateway(env, jobId),
    controlJobStage: (jobId, stage, operation) =>
      controlPipelineStageViaGateway(env, actingLogin, jobId, stage, operation),
    replayJobRun: (jobId, runId, stage) =>
      replayPipelineRunViaGateway(env, actingLogin, jobId, runId, stage),
  };
}

export function getPaymentsAgentDoor(env: Env): PaymentsAgentGatewayStub {
  // #8143: Worker executor — no DO stub, no binding (lazy import).
  const load = async () =>
    (await import("../../../agents/payments/workerExecutor")).createPaymentsWorkerExecutor(env);
  return {
    budgetCheck: async (req) => (await load()).budgetCheck(req),
    todaySpent: async () => (await load()).todaySpent(),
    listPayments: async (limit) => (await load()).listPayments(limit),
    processPaidRequest: async (req) => (await load()).processPaidRequest(req),
  };
}

// Scheduled-goal door section moved to SupraTik (#8306 slice D):
// src/supra/supratik/doors/scheduledGoalsDoor.ts behind @supra/tik.
// Non-SupraTik pipelineGatewayOperations families stay here for CBO #8193 6c-1+.

// ---------------------------------------------------------------------------
// Worker-side pipeline dispatcher — the job pipeline's feed jobs (#3535)
// ---------------------------------------------------------------------------
// Issue #6796 — the pipeline control plane reaches the Worker-side
// dispatcher (getPipelineDispatcher), not the ScheduledAgent DO stub:
// the same verbs, over the same D1 stores, without a DO. The goal
// doors above stay on the DO (slice C).

/**
 * Resolve a caller's feed-job name ("Yahoo", "Alpaca",
 * "Nasdaq-100", "SP100", "fundamentals", an exact job id) to its
 * catalog entry. An ambiguous or unknown name is an honest
 * feed_job_not_found error — the door never guesses a job.
 *
 * Issue #7523 — returns the entry AND the universe a run of it
 * must pull: a retired fixed-universe name carries its universe
 * (the parameterized job + the retired name's universe); a live
 * name carries none, and the label is the retired name's label
 * when one resolved.
 */
export function resolveFeedJobOrThrow(source: string) {
  const resolved = resolveFeedJobWithUniverse(source);
  if (!resolved) {
    throw new MeshDoorError(
      "feed_job_not_found",
      `No feed job matches "${source}". Name a source (yahoo, alpaca, etrade, public), a universe (nasdaq100, sp100), "fundamentals", or an exact feed job id.`,
    );
  }
  return resolved;
}

export interface FeedJobRunGatewayResult {
  jobId: string;
  label: string;
  runId: string;
  state: string;
  error?: string;
  status: FeedJobSurfaceView;
}

/**
 * Run one feed job now through the pipeline host's control plane
 * and report its settled outcome + the merged status view (the
 * same view the UX surface renders — one source of truth). The
 * acting login threads into the per-login provider wiring
 * (E*TRADE / Public) exactly as a session dispatch would.
 */
export async function runFeedJobViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
  runInputs?: Record<string, unknown>,
): Promise<FeedJobRunGatewayResult> {
  const login = requireActingLogin(actingLogin);
  const { entry, universe, label } = resolveFeedJobOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  // Issue #7523 — a retired fixed-universe name carries its universe
  // into the run inputs (the #6682 carrier); a caller-named universe
  // wins over the retired name's universe.
  const callerUniverse =
    runInputs && typeof runInputs.universe === "string" && runInputs.universe.trim()
      ? runInputs.universe
      : undefined;
  const effectiveRunInputs = {
    ...(universe && !callerUniverse ? { universe } : {}),
    ...(runInputs ?? {}),
  };
  const run = await dispatcher.runPipelineJob(entry.jobId, {
    userLogin: login,
    // Issue #6682 — the one carrier binds these at dispatch.
    ...(Object.keys(effectiveRunInputs).length > 0 ? { runInputs: effectiveRunInputs } : {}),
  });
  const status = await dispatcher.getFeedJobSurfaceStatus(entry.jobId);
  return {
    jobId: entry.jobId,
    label: label ?? entry.label,
    runId: run.runId,
    state: run.state,
    ...(run.error ? { error: run.error } : {}),
    status,
  };
}

/**
 * Issue #6722 — the read bridge a caller supplies when it owns a
 * mas_async_jobs store (the MCP command's orchestrator instance
 * store, or the route's agent storage). Same handle shape as the
 * #3787 run bridge; absent → the view is served unjoined (no
 * dispatch row, no stuck flag). The door never invents a store:
 * without a handle there is nowhere honest to read the row from.
 */
export interface FeedJobDispatchReadBridge {
  ports: AsyncJobPorts;
  /** The mas_async_jobs session (the orchestrator instance id). */
  sessionId: string;
}
