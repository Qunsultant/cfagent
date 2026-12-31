/** Pipeline-chain management operation (pause/resume/cancel/retry and stage control). */
import type { Env } from "../../../types";
import { getPipelineDispatcher } from "./pipelineDispatcher";
import type { JobInstanceRecord } from "../../../data/jobPipelinePorts";
import type { PipelineChainSurfaceView } from "../adapters/chainPipelineJobs";
import { MeshDoorError, requireActingLogin } from "@supra/via/door-identity";
import { resolvePipelineChainOrThrow } from "./pipelineChainExecutionGateway";

export type PipelineChainManagementAction =
  "pause" | "resume" | "cancel" | "retry" | "stage_pause" | "stage_resume" | "stage_cancel";

export interface PipelineChainManageGatewayResult {
  jobId: string;
  label: string;
  action: PipelineChainManagementAction;
  stage?: string;
  instance?: JobInstanceRecord;
  run?: { runId: string; state: string; error?: string };
  status: PipelineChainSurfaceView;
}

/**
 * Apply one management operation to a pipeline chain through
 * the same control plane: pause / resume / cancel / retry of
 * the chain itself, and stop / resume / cancel of any single
 * stage inside its run (the #3549 stage operations, addressed
 * by stage kind through the chain's own definition). The
 * control plane's own refusals propagate unchanged.
 */
export async function managePipelineChainViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
  action: PipelineChainManagementAction,
  stage?: string,
): Promise<PipelineChainManageGatewayResult> {
  const login = requireActingLogin(actingLogin);
  const entry = resolvePipelineChainOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  const base = { jobId: entry.jobId, label: entry.label, action };
  switch (action) {
    case "pause": {
      const instance = await dispatcher.pausePipelineJob(entry.jobId);
      return {
        ...base,
        instance,
        status: await dispatcher.getPipelineChainSurfaceStatus(entry.jobId),
      };
    }
    case "cancel": {
      const instance = await dispatcher.cancelPipelineJob(entry.jobId);
      return {
        ...base,
        instance,
        status: await dispatcher.getPipelineChainSurfaceStatus(entry.jobId),
      };
    }
    case "resume": {
      const run = await dispatcher.resumePipelineChain(entry.jobId, { userLogin: login });
      return { ...base, run, status: await dispatcher.getPipelineChainSurfaceStatus(entry.jobId) };
    }
    case "retry": {
      const run = await dispatcher.retryPipelineChain(entry.jobId, { userLogin: login });
      return { ...base, run, status: await dispatcher.getPipelineChainSurfaceStatus(entry.jobId) };
    }
    case "stage_pause":
    case "stage_resume":
    case "stage_cancel": {
      if (!stage || !stage.trim()) {
        throw new MeshDoorError(
          "pipeline_chain_stage_required",
          `The ${action} operation on pipeline chain "${entry.jobId}" requires a stage (feed, enrich, analyze, generate, or deliver).`,
        );
      }
      const stageName = stage.trim().toLowerCase();
      if (action === "stage_pause") {
        const instance = await dispatcher.stopPipelineChainStage(entry.jobId, stageName);
        return {
          ...base,
          stage: stageName,
          instance,
          status: await dispatcher.getPipelineChainSurfaceStatus(entry.jobId),
        };
      }
      if (action === "stage_cancel") {
        const instance = await dispatcher.cancelPipelineChainStage(entry.jobId, stageName);
        return {
          ...base,
          stage: stageName,
          instance,
          status: await dispatcher.getPipelineChainSurfaceStatus(entry.jobId),
        };
      }
      const run = await dispatcher.resumePipelineChainStage(entry.jobId, stageName, {
        userLogin: login,
      });
      return {
        ...base,
        stage: stageName,
        run,
        status: await dispatcher.getPipelineChainSurfaceStatus(entry.jobId),
      };
    }
  }
}

// ---------------------------------------------------------------------------
// PaymentsAgent door — budget check + the read side
// ---------------------------------------------------------------------------
