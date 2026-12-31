/** Job-status route context adapter: binds verified acting login to pipeline operations. */
import type { Env } from "../../../types";
import type { JobStatusRouteDeps } from "../../../server/routes/handlers/jobStatus";
import {
  controlPipelineStageViaGateway,
  replayPipelineRunViaGateway,
} from "./pipelineChainExecutionGateway";
import { getPipelineJobStatusViaGateway } from "./pipelineJobControlGateway";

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
