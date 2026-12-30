/** One-home extraction #7614: meshDoors -> src/supra/supraflo/core/pipelineGatewayOperations (Facade/Adapter/Strategy seams preserved, deps injected). */
import type { Env } from "../../../types";
import { getPipelineDispatcher } from "./pipelineDispatcher";
import type { JobInstanceRecord } from "../../../data/jobPipelinePorts";
import type { DeliverJobSurfaceView } from "@supra/pub/jobs";
import { resolvePipelineChain, type PipelineChainSurfaceView } from "../adapters/chainPipelineJobs";
import type { AsyncJobPorts } from "../../../data/createAsyncJobPorts";
import { MeshDoorError, requireActingLogin } from "@supra/via/door-identity";
import { resolveDeliverJobOrThrow } from "./pipelineGatewayOperationsPart5";
/** Every deliver job's merged status, in catalog order. */
export async function listDeliverJobsViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
): Promise<{ jobs: DeliverJobSurfaceView[] }> {
  requireActingLogin(actingLogin);
  const dispatcher = getPipelineDispatcher(env);
  return { jobs: await dispatcher.listDeliverJobSurfaceStatuses() };
}

export type DeliverJobManagementAction = "pause" | "resume" | "cancel" | "retry";

export interface DeliverJobManageGatewayResult {
  jobId: string;
  label: string;
  action: DeliverJobManagementAction;
  instance?: JobInstanceRecord;
  run?: { runId: string; state: string; error?: string };
  status: DeliverJobSurfaceView;
}

/**
 * Apply one management operation to a deliver job through the
 * same control plane (the generate door's manage, transposed).
 * The control plane's own refusals propagate unchanged.
 */
export async function manageDeliverJobViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
  action: DeliverJobManagementAction,
): Promise<DeliverJobManageGatewayResult> {
  const login = requireActingLogin(actingLogin);
  const entry = await resolveDeliverJobOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  const base = { jobId: entry.jobId, label: entry.label, action };
  switch (action) {
    case "pause": {
      const instance = await dispatcher.pausePipelineJob(entry.jobId);
      return {
        ...base,
        instance,
        status: await dispatcher.getDeliverJobSurfaceStatus(entry.jobId),
      };
    }
    case "cancel": {
      const instance = await dispatcher.cancelPipelineJob(entry.jobId);
      return {
        ...base,
        instance,
        status: await dispatcher.getDeliverJobSurfaceStatus(entry.jobId),
      };
    }
    case "resume": {
      const run = await dispatcher.resumePipelineJob(entry.jobId, { userLogin: login });
      return { ...base, run, status: await dispatcher.getDeliverJobSurfaceStatus(entry.jobId) };
    }
    case "retry": {
      const run = await dispatcher.retryPipelineJob(entry.jobId, { userLogin: login });
      return { ...base, run, status: await dispatcher.getDeliverJobSurfaceStatus(entry.jobId) };
    }
  }
}

// ---------------------------------------------------------------------------
// ScheduledAgent door — the composed pipeline chains (#3540)
// ---------------------------------------------------------------------------

/**
 * Resolve a caller's chain name ("yahoo nasdaq100 pipeline",
 * "alpaca pipeline", an exact chain job id) to its catalog
 * entry. An ambiguous or unknown name is an honest
 * pipeline_chain_not_found error — the door never guesses.
 */
export function resolvePipelineChainOrThrow(source: string) {
  const entry = resolvePipelineChain(source);
  if (!entry) {
    throw new MeshDoorError(
      "pipeline_chain_not_found",
      `No pipeline chain matches "${source}". Name a source with its universe ("yahoo nasdaq100 pipeline", "sp100 pipeline", "alpaca pipeline", "etrade pipeline", "public pipeline") or an exact pipeline chain job id.`,
    );
  }
  return entry;
}

export interface PipelineChainRunGatewayResult {
  jobId: string;
  label: string;
  runId: string;
  state: string;
  error?: string;
  status: PipelineChainSurfaceView;
}

/**
 * Issue #3787: the bridge handle a caller supplies when it owns
 * a mas_async_jobs store for this chain run (the MCP command's
 * orchestrator instance store). Absent → the chain runs
 * unbridged (its own control-plane records still exist; only
 * its stuck coverage is off). The door never invents a store:
 * without a handle there is nowhere honest to write the row.
 */
export interface PipelineChainRunBridge {
  ports: AsyncJobPorts;
  /** The mas_async_jobs session (the orchestrator instance id). */
  sessionId: string;
}
