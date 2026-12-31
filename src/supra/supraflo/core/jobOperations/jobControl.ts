/**
 * SupraFlo job status/control operation services (#7793), moved
 * from the retired PlatformCommandRegistry commands
 * (jobStatusCommands.ts #4361, jobStageControlCommands.ts
 * #4362/#5739, jobExecutionModeCommands.ts #4363 — archived
 * path-mirrored). Descriptions, schemas, audits and refusals
 * verbatim; registration is direct from this home and every
 * operation is synchronous — control answers in the turn, never
 * queued behind the job it controls.
 */
import { BusinessError } from "../../../../outcomes/outcomeAspects";
import { z } from "zod";
import type { FloJobCaller } from "./types";
import {
  controlPipelineJobViaGateway,
  controlPipelineStageViaGateway,
  getPipelineJobStatusViaGateway,
  setPipelineJobExecutionModeViaGateway,
  PIPELINE_JOB_ACTIONS,
  type PipelineJobOperation,
} from "../pipelineGatewayOperations";
import { buildJobStatusReport, resolveSubJob, type JobStatusReport } from "../jobStageStatus";
import { jobStatusPayload } from "../../../../server/routes/handlers/jobStatus";

async function readReport(ctx: FloJobCaller, jobId: string): Promise<JobStatusReport> {
  const view = await getPipelineJobStatusViaGateway(ctx.env, jobId);
  if (!view) {
    throw new BusinessError(`No job with id "${jobId}" exists on the workflow engine.`);
  }
  return buildJobStatusReport(jobId, view);
}

export const STOCK_STAGE_OPERATION_NAMES = ["run", "rerun", "stop", "resume", "cancel"] as const;
export type StockStageOperation = (typeof STOCK_STAGE_OPERATION_NAMES)[number];

export interface StockStageControlInput {
  jobId: string;
  stage: string;
  operation: StockStageOperation;
}

export type StockJobControlInput = {
  jobId: string;
  operation: PipelineJobOperation;
};

export interface SetJobExecutionModeInput {
  jobId: string;
  executionMode: {
    concurrency?: "sequential" | "parallel";
    pacing?: "batch" | "online";
    delivery?: "sync" | "async";
    shape?: "monolith" | "sharded";
  };
}

export const getJobStatusSchema = z.object({
  jobId: z.string().min(1).describe("The job id (for a chat screen: the job id the run reported)"),
});

export const getJobStatusRun = async (input: { jobId: string }, ctx: FloJobCaller) => {
  const report = await readReport(ctx, input.jobId);
  return jobStatusPayload(report);
};

export const getJobStageStatusSchema = z.object({
  jobId: z.string().min(1).describe("The job id the stage belongs to"),
  stageId: z
    .string()
    .min(1)
    .describe(
      "The stage address: the stage id (job:root), the stage kind (feed), or the node path",
    ),
});

export const getJobStageStatusRun = async (
  input: { jobId: string; stageId: string },
  ctx: FloJobCaller,
) => {
  const report = await readReport(ctx, input.jobId);
  const resolved = resolveSubJob(report, input.stageId);
  if (!resolved.ok) throw new BusinessError(resolved.reason);
  return { jobId: report.jobId, ...resolved.subJob };
};

export const stockCopilotStageControlSchema = z.object({
  jobId: z.string().min(1).describe("The stock run's engine job id"),
  stage: z
    .string()
    .min(1)
    .describe("The stage address: stage id (job:root), stage kind (feed), or node path"),
  operation: z
    .enum(STOCK_STAGE_OPERATION_NAMES)
    .describe("The stage operation, with the pinned engine meanings"),
});

export const stockCopilotStageControlRun = async (
  input: StockStageControlInput,
  ctx: FloJobCaller,
) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await controlPipelineStageViaGateway(
    ctx.env,
    actingLogin,
    input.jobId,
    input.stage,
    input.operation,
  );
  ctx.audit("stock_copilot_stage_control", "mcp", {
    actingLogin: actingLogin ?? null,
    jobId: result.jobId,
    stageId: result.stageId,
    operation: result.operation,
    state: result.state,
  });
  return result;
};

export const stockCopilotJobControlSchema = z.object({
  jobId: z.string().min(1).describe("The engine job id to control"),
  operation: z.enum(PIPELINE_JOB_ACTIONS).describe("start | pause | resume | cancel | retry"),
});

export const stockCopilotJobControlRun = async (input: StockJobControlInput, ctx: FloJobCaller) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await controlPipelineJobViaGateway(
    ctx.env,
    actingLogin,
    input.jobId,
    input.operation,
  );
  ctx.audit("stock_copilot_job_control", "mcp", {
    actingLogin: actingLogin ?? null,
    jobId: result.jobId,
    operation: result.operation,
    state: result.state,
    runId: result.runId,
  });
  return result;
};

export const setJobExecutionModeSchema = z.object({
  jobId: z.string().min(1).describe("The workflow job id"),
  executionMode: z
    .object({
      concurrency: z.enum(["sequential", "parallel"]).optional(),
      pacing: z.enum(["batch", "online"]).optional(),
      delivery: z.enum(["sync", "async"]).optional(),
      shape: z.enum(["monolith", "sharded"]).optional(),
    })
    .describe("The axes to set; omitted axes keep the family default"),
});

export const setJobExecutionModeRun = async (
  input: SetJobExecutionModeInput,
  ctx: FloJobCaller,
) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await setPipelineJobExecutionModeViaGateway(
    ctx.env,
    actingLogin,
    input.jobId,
    input.executionMode,
  );
  ctx.audit("set_job_execution_mode", "mcp", {
    actingLogin: actingLogin ?? null,
    jobId: result.jobId,
    executionMode: result.executionMode,
    appliedTo: result.appliedTo,
  });
  return result;
};
