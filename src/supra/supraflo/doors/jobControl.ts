/**
 * SupraFlo job status/control door operations (#7793), moved
 * from the retired PlatformCommandRegistry commands
 * (jobStatusCommands.ts #4361, jobStageControlCommands.ts
 * #4362/#5739, jobExecutionModeCommands.ts #4363 — archived
 * path-mirrored). Descriptions, schemas, audits and refusals
 * verbatim; registration is direct from this home and every
 * operation is synchronous — control answers in the turn, never
 * queued behind the job it controls.
 */
import { BusinessError } from "../../../outcomes/outcomeAspects";
import { z } from "zod";
import { defineFloOperation, type FloDoorContext } from "./operation";
import {
  controlPipelineJobViaDoor,
  controlPipelineStageViaDoor,
  getPipelineJobStatusViaDoor,
  setPipelineJobExecutionModeViaDoor,
  PIPELINE_JOB_OPERATIONS,
  type PipelineJobOperation,
} from "../../../agents/orchestrator/meshDoors";
import {
  buildJobStatusReport,
  resolveSubJob,
  type JobStatusReport,
} from "../../../services/jobStageStatus";
import { jobStatusPayload } from "../../../server/routes/handlers/jobStatus";

async function readReport(ctx: FloDoorContext, jobId: string): Promise<JobStatusReport> {
  const view = await getPipelineJobStatusViaDoor(ctx.env, jobId);
  if (!view) {
    throw new BusinessError(`No job with id "${jobId}" exists on the workflow engine.`);
  }
  return buildJobStatusReport(jobId, view);
}

export const STOCK_STAGE_OPERATIONS = ["run", "rerun", "stop", "resume", "cancel"] as const;
export type StockStageOperation = (typeof STOCK_STAGE_OPERATIONS)[number];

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

export const getJobStatusOperation = defineFloOperation({
  operation: "get_job_status",
  description: "Get a workflow job's status and its per-stage (sub-job) status, each with start, end and duration — live while the job runs.",
  scope: "read",
  inputSchema: z.object({ jobId: z.string().min(1) .describe("The job id (for a chat screen: the job id the run reported)")}),
  handler: async (input: { jobId: string }, ctx: FloDoorContext) => {
    const report = await readReport(ctx, input.jobId);
    return jobStatusPayload(report);
  },
});

export const getJobStageStatusOperation = defineFloOperation({
  operation: "get_job_stage_status",
  description: "Get one stage (sub-job) of a workflow job by job id and stage address — its status, start, end, duration and units.",
  scope: "read",
  inputSchema: z.object({ jobId: z.string().min(1).describe("The job id the stage belongs to"), stageId: z.string().min(1) .describe("The stage address: the stage id (job:root), the stage kind (feed), or the node path")}),
  handler: async (input: { jobId: string; stageId: string }, ctx: FloDoorContext) => {
    const report = await readReport(ctx, input.jobId);
    const resolved = resolveSubJob(report, input.stageId);
    if (!resolved.ok) throw new BusinessError(resolved.reason);
    return { jobId: report.jobId, ...resolved.subJob };
  },
});

export const stockCopilotStageControlOperation = defineFloOperation({
  operation: "stock_copilot_stage_control",
  description: "Drive one stage of one stock (workflow-engine) run from chat: run, re-run, stop, resume or cancel a stage by (jobId, stage). The stage is addressed by its stage id (job:root), its kind (feed, enrich, analyze, store, serve, deliver) or its node path. An unknown job or stage refuses with the stages that exist; a terminal stage refuses with its current state. Requires the chat turn's acting identity. Research and delivery only — places no orders.",
  scope: "write",
  inputSchema: z.object({
    jobId: z.string().min(1).describe("The stock run's engine job id"),
    stage: z.string().min(1).describe("The stage address: stage id (job:root), stage kind (feed), or node path"),
    operation: z.enum(STOCK_STAGE_OPERATIONS).describe("The stage operation, with the pinned engine meanings"),
  }),
  handler: async (input: StockStageControlInput, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await controlPipelineStageViaDoor(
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
  },
});

export const stockCopilotJobControlOperation = defineFloOperation({
  operation: "stock_copilot_job_control",
  description: "Control one WHOLE stock (workflow-engine) job from chat: start, pause, resume, cancel or retry it by jobId. Meanings are the engine's pinned ones: start dispatches a run now; pause is cooperative (honored at the next step boundary, the run stays resumable and is never failed); resume continues from the persisted checkpoint; cancel is terminal (downstream stages never proceed); retry runs the last run again as a new run. Use stock_copilot_stage_control for a single stage of a run. An unknown job refuses by name, and a refused transition reports the engine's reason rather than a silent no-op. Requires the chat turn's acting identity. Research and delivery only — places no orders.",
  scope: "write",
  inputSchema: z.object({
    jobId: z.string().min(1).describe("The engine job id to control"),
    operation: z.enum(PIPELINE_JOB_OPERATIONS).describe("start | pause | resume | cancel | retry"),
  }),
  handler: async (input: StockJobControlInput, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await controlPipelineJobViaDoor(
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
  },
});

export const setJobExecutionModeOperation = defineFloOperation({
  operation: "set_job_execution_mode",
  description: "Set a workflow job's execution mode for its NEXT run: concurrency (sequential|parallel), pacing (batch|online), delivery (sync|async), shape (monolith|sharded). A live run refuses with the next-run-only rule — the mode is fixed at start; online+sync is refused. Requires the turn's acting identity.",
  scope: "write",
  inputSchema: z.object({
    jobId: z.string().min(1).describe("The workflow job id"),
    executionMode: z.object({
      concurrency: z.enum(["sequential", "parallel"]).optional(),
      pacing: z.enum(["batch", "online"]).optional(),
      delivery: z.enum(["sync", "async"]).optional(),
      shape: z.enum(["monolith", "sharded"]).optional(),
    }).describe("The axes to set; omitted axes keep the family default"),
  }),
  handler: async (input: SetJobExecutionModeInput, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await setPipelineJobExecutionModeViaDoor(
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
  },
});
