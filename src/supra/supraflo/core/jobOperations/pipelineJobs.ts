/**
 * SupraFlo pipeline-job operation services (#7793): feed / enrich /
 * analyze / generate / deliver / pipeline-chain run, status,
 * list and manage, plus the feed schedule get/set — moved from
 * the retired PlatformCommandRegistry commands
 * (supratap/feed/commands/feedJobCommands.ts #3535/#3530,
 * enrichJobCommands.ts #3536, analyzeJobCommands.ts #3537,
 * generateJobCommands.ts #3538, deliverJobCommands.ts #3539,
 * chainJobCommands.ts #3540 — archived path-mirrored).
 * Descriptions, schemas, audits and refusals verbatim.
 *
 * Each handler is a thin dispatch over the ScheduledAgent door
 * (supra/supraflo/core/pipelineGatewayOperations.ts) — the pipeline host owns
 * the control plane; these operations are invoking surfaces over it,
 * never a second engine entry, and MCP invocation executes the
 * handler directly (no SupraFlo MCP job wrapper). The run_*
 * operations carry the "supraflo" classification because the
 * handler itself submits/runs the job and returns its settled
 * outcome; status/list/manage/schedule are synchronous.
 * Identity rides ctx.actingLogin only — no login input exists.
 */
import { z } from "zod";
import type { FloJobCaller } from "./types";
import {
  configureFeedJobScheduleViaGateway,
  getAnalyzeJobStatusViaGateway,
  getDeliverJobStatusViaGateway,
  getEnrichJobStatusViaGateway,
  getFeedJobStatusViaGateway,
  getGenerateJobStatusViaGateway,
  getPipelineChainStatusViaGateway,
  listAnalyzeJobsViaGateway,
  listDeliverJobsViaGateway,
  listEnrichJobsViaGateway,
  listFeedJobsViaGateway,
  listGenerateJobsViaGateway,
  listPipelineChainsViaGateway,
  manageAnalyzeJobViaGateway,
  manageDeliverJobViaGateway,
  manageEnrichJobViaGateway,
  manageFeedJobViaGateway,
  manageGenerateJobViaGateway,
  managePipelineChainViaGateway,
  runAnalyzeJobViaGateway,
  runDeliverJobViaGateway,
  runEnrichJobViaGateway,
  runFeedJobViaGateway,
  runGenerateJobViaGateway,
  runPipelineChainViaGateway,
  type AnalyzeJobManagementAction,
  type DeliverJobManagementAction,
  type EnrichJobManagementAction,
  type FeedJobDispatchReadBridge,
  type FeedJobManagementAction,
  type GenerateJobManagementAction,
  type PipelineChainManagementAction,
  type PipelineChainRunBridge,
} from "../pipelineGatewayOperations";
import { createRunBridgePorts } from "../../adapters/runBridge";
import { requireActingLogin } from "@supra/via/door-identity";

/** #6722 dispatch read bridge, moved with the feed operations. */
export function feedJobDispatchBridgeFromContext(
  ctx: FloJobCaller,
): FeedJobDispatchReadBridge | undefined {
  try {
    if (typeof ctx.sessionId !== "string" || !ctx.sessionId) return undefined;
    return {
      ports: createRunBridgePorts(ctx.env as never),
      sessionId: ctx.sessionId,
    };
  } catch {
    return undefined;
  }
}

function dispatchBridgeOpts(
  ctx: FloJobCaller,
): { dispatchBridge: FeedJobDispatchReadBridge } | undefined {
  const dispatchBridge = feedJobDispatchBridgeFromContext(ctx);
  return dispatchBridge ? { dispatchBridge } : undefined;
}

/** The typed refusal code for an invalid schedule patch (#3530). */
export const FEED_JOB_SCHEDULE_INVALID = "FEED_JOB_SCHEDULE_INVALID";

function schedulePatchRefusal(message: string): Error {
  return new Error(`${FEED_JOB_SCHEDULE_INVALID}: ${message}`);
}

export interface FeedJobSchedulePatchInput {
  source: string;
  enabled?: boolean;
  intervalMinutes?: number;
  cron?: string;
}

function validateFeedJobSchedulePatch(input: FeedJobSchedulePatchInput): {
  enabled?: boolean;
  intervalMinutes?: number;
  cron?: string;
} {
  const raw = input as unknown as Record<string, unknown>;
  const keys = Object.keys(raw).filter((key) => key !== "source" && raw[key] !== undefined);
  if (keys.length === 0) {
    throw schedulePatchRefusal(
      "The schedule patch is empty — name enabled, intervalMinutes, or cron.",
    );
  }
  for (const key of keys) {
    if (!["enabled", "intervalMinutes", "cron"].includes(key)) {
      throw schedulePatchRefusal(`Unknown schedule field "${key}".`);
    }
  }
  if (raw.enabled !== undefined && typeof raw.enabled !== "boolean") {
    throw schedulePatchRefusal('Schedule field "enabled" must be a boolean.');
  }
  if (
    raw.intervalMinutes !== undefined &&
    (typeof raw.intervalMinutes !== "number" ||
      !Number.isInteger(raw.intervalMinutes) ||
      raw.intervalMinutes <= 0)
  ) {
    throw schedulePatchRefusal(
      'Schedule field "intervalMinutes" must be a positive whole number of minutes.',
    );
  }
  if (raw.cron !== undefined && (typeof raw.cron !== "string" || !raw.cron.trim())) {
    throw schedulePatchRefusal('Schedule field "cron" must be a non-empty string.');
  }
  if (raw.intervalMinutes !== undefined && raw.cron !== undefined) {
    throw schedulePatchRefusal(
      "Name either intervalMinutes or cron, not both — a schedule carries one cadence mechanism.",
    );
  }
  return {
    ...(typeof raw.enabled === "boolean" ? { enabled: raw.enabled } : {}),
    ...(typeof raw.intervalMinutes === "number" ? { intervalMinutes: raw.intervalMinutes } : {}),
    ...(typeof raw.cron === "string" ? { cron: raw.cron } : {}),
  };
}

/** #3787 chain run bridge, moved with the chain doors. */
export function chainRunBridgeFromContext(ctx: FloJobCaller): PipelineChainRunBridge | undefined {
  try {
    if (typeof ctx.sessionId !== "string" || !ctx.sessionId) return undefined;
    return {
      ports: createRunBridgePorts(ctx.env as never),
      sessionId: ctx.sessionId,
    };
  } catch {
    return undefined;
  }
}

export const runFeedJobSchema = z.object({
  source: z.string().min(1).describe("Feed job source or name"),
  universe: z
    .string()
    .min(1)
    .optional()
    .describe(
      "Run input: the stored universe list a parameterized feed job pulls (e.g. nasdaq100, sp100).",
    ),
  symbols: z
    .array(z.string().min(1))
    .optional()
    .describe("Run input: explicit tickers; the pull fetches exactly these symbols."),
  dataset: z
    .string()
    .min(1)
    .optional()
    .describe(
      "Run input: the dataset to pull (quotes, fundamentals, historicalBars, news, optionsChains, screenUniverse).",
    ),
});

export const runFeedJobRun = async (
  input: {
    source: string;
    universe?: string;
    symbols?: string[];
    dataset?: string;
  },
  ctx: FloJobCaller,
) => {
  const actingLogin = ctx.actingLogin?.();
  const runInputs: Record<string, unknown> = {
    ...(input.universe !== undefined ? { universe: input.universe } : {}),
    ...(input.symbols !== undefined ? { symbols: input.symbols } : {}),
    ...(input.dataset !== undefined ? { dataset: input.dataset } : {}),
  };
  const result = await runFeedJobViaGateway(
    ctx.env,
    actingLogin,
    input.source,
    Object.keys(runInputs).length > 0 ? runInputs : undefined,
  );
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "run_feed_job",
    jobId: result.jobId,
    runId: result.runId,
    state: result.state,
  });
  return result;
};

export const getFeedJobStatusSchema = z.object({
  source: z.string().min(1).describe("Feed job source or name"),
});

export const getFeedJobStatusRun = async (input: { source: string }, ctx: FloJobCaller) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await getFeedJobStatusViaGateway(
    ctx.env,
    actingLogin,
    input.source,
    dispatchBridgeOpts(ctx),
  );
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "get_feed_job_status",
    jobId: result.jobId,
    state: result.feed?.state ?? result.pipeline?.state ?? "unknown",
  });
  return result;
};

export const listFeedJobsSchema = z.object({});

export const listFeedJobsRun = async (_input: {}, ctx: FloJobCaller) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await listFeedJobsViaGateway(ctx.env, actingLogin, dispatchBridgeOpts(ctx));
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "list_feed_jobs",
    count: result.jobs.length,
  });
  return result;
};

export const manageFeedJobSchema = z.object({
  source: z.string().min(1).describe("Feed job source or name"),
  action: z.enum(["pause", "resume", "cancel", "retry"]).describe("The management operation"),
});

export const manageFeedJobRun = async (
  input: { source: string; action: FeedJobManagementAction },
  ctx: FloJobCaller,
) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await manageFeedJobViaGateway(
    ctx.env,
    actingLogin,
    input.source,
    input.action,
    dispatchBridgeOpts(ctx),
  );
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "manage_feed_job",
    jobId: result.jobId,
    action: result.action,
    state: result.instance?.state ?? result.run?.state ?? "unknown",
  });
  return result;
};

export const getFeedJobScheduleSchema = z.object({
  source: z.string().min(1).describe("Feed job source or name"),
});

export const getFeedJobScheduleRun = async (input: { source: string }, ctx: FloJobCaller) => {
  const actingLogin = ctx.actingLogin?.();
  const view = await getFeedJobStatusViaGateway(
    ctx.env,
    actingLogin,
    input.source,
    dispatchBridgeOpts(ctx),
  );
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "get_feed_job_schedule",
    jobId: view.jobId,
    enabled: view.schedule?.enabled ?? null,
  });
  return {
    jobId: view.jobId,
    label: view.label,
    schedule: view.schedule,
    nextScheduledRun: view.nextScheduledRun,
  };
};

export const setFeedJobScheduleSchema = z.object({
  source: z.string().min(1).describe("Feed job source or name"),
  enabled: z.boolean().optional().describe("Enable or disable the schedule"),
  intervalMinutes: z.number().optional().describe("The cadence in whole minutes"),
  cron: z.string().optional().describe("A cron expression"),
});

export const setFeedJobScheduleRun = async (
  input: FeedJobSchedulePatchInput,
  ctx: FloJobCaller,
) => {
  const actingLogin = ctx.actingLogin?.();
  requireActingLogin(actingLogin);
  const patch = validateFeedJobSchedulePatch(input);
  const result = await configureFeedJobScheduleViaGateway(ctx.env, actingLogin, input.source, {
    ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
    ...(patch.intervalMinutes !== undefined
      ? { interval: `every ${patch.intervalMinutes} minutes` }
      : {}),
    ...(patch.cron !== undefined ? { cron: patch.cron.trim() } : {}),
  });
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "set_feed_job_schedule",
    jobId: result.jobId,
    enabled: result.schedule?.enabled ?? null,
    interval: result.schedule?.interval ?? null,
    cron: result.schedule?.cron ?? null,
  });
  return result;
};

export const runEnrichJobSchema = z.object({
  source: z.string().min(1).describe("Enrich job source or name"),
});

export const runEnrichJobRun = async (input: { source: string }, ctx: FloJobCaller) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await runEnrichJobViaGateway(ctx.env, actingLogin, input.source);
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "run_enrich_job",
    jobId: result.jobId,
    runId: result.runId,
    state: result.state,
  });
  return result;
};

export const getEnrichJobStatusSchema = z.object({
  source: z.string().min(1).describe("Enrich job source or name"),
});

export const getEnrichJobStatusRun = async (input: { source: string }, ctx: FloJobCaller) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await getEnrichJobStatusViaGateway(ctx.env, actingLogin, input.source);
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "get_enrich_job_status",
    jobId: result.jobId,
    state: result.enrich?.state ?? result.pipeline?.state ?? "unknown",
  });
  return result;
};

export const listEnrichJobsSchema = z.object({});

export const listEnrichJobsRun = async (_input: {}, ctx: FloJobCaller) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await listEnrichJobsViaGateway(ctx.env, actingLogin);
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "list_enrich_jobs",
    count: result.jobs.length,
  });
  return result;
};

export const manageEnrichJobSchema = z.object({
  source: z.string().min(1).describe("Enrich job source or name"),
  action: z.enum(["pause", "resume", "cancel", "retry"]).describe("The management operation"),
});

export const manageEnrichJobRun = async (
  input: { source: string; action: EnrichJobManagementAction },
  ctx: FloJobCaller,
) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await manageEnrichJobViaGateway(ctx.env, actingLogin, input.source, input.action);
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "manage_enrich_job",
    jobId: result.jobId,
    action: result.action,
    state: result.instance?.state ?? result.run?.state ?? "unknown",
  });
  return result;
};

export const runAnalyzeJobSchema = z.object({
  source: z.string().min(1).describe("Analyze job source or name"),
});

export const runAnalyzeJobRun = async (input: { source: string }, ctx: FloJobCaller) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await runAnalyzeJobViaGateway(ctx.env, actingLogin, input.source);
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "run_analyze_job",
    jobId: result.jobId,
    runId: result.runId,
    state: result.state,
  });
  return result;
};

export const getAnalyzeJobStatusSchema = z.object({
  source: z.string().min(1).describe("Analyze job source or name"),
});

export const getAnalyzeJobStatusRun = async (input: { source: string }, ctx: FloJobCaller) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await getAnalyzeJobStatusViaGateway(ctx.env, actingLogin, input.source);
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "get_analyze_job_status",
    jobId: result.jobId,
    state: result.analyze?.state ?? result.pipeline?.state ?? "unknown",
  });
  return result;
};

export const listAnalyzeJobsSchema = z.object({});

export const listAnalyzeJobsRun = async (_input: {}, ctx: FloJobCaller) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await listAnalyzeJobsViaGateway(ctx.env, actingLogin);
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "list_analyze_jobs",
    count: result.jobs.length,
  });
  return result;
};

export const manageAnalyzeJobSchema = z.object({
  source: z.string().min(1).describe("Analyze job source or name"),
  action: z.enum(["pause", "resume", "cancel", "retry"]).describe("The management operation"),
});

export const manageAnalyzeJobRun = async (
  input: { source: string; action: AnalyzeJobManagementAction },
  ctx: FloJobCaller,
) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await manageAnalyzeJobViaGateway(ctx.env, actingLogin, input.source, input.action);
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "manage_analyze_job",
    jobId: result.jobId,
    action: result.action,
    state: result.instance?.state ?? result.run?.state ?? "unknown",
  });
  return result;
};

export const runGenerateJobSchema = z.object({
  source: z.string().min(1).describe("Generate job source or name"),
});

export const runGenerateJobRun = async (input: { source: string }, ctx: FloJobCaller) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await runGenerateJobViaGateway(ctx.env, actingLogin, input.source);
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "run_generate_job",
    jobId: result.jobId,
    runId: result.runId,
    state: result.state,
  });
  return result;
};

export const getGenerateJobStatusSchema = z.object({
  source: z.string().min(1).describe("Generate job source or name"),
});

export const getGenerateJobStatusRun = async (input: { source: string }, ctx: FloJobCaller) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await getGenerateJobStatusViaGateway(ctx.env, actingLogin, input.source);
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "get_generate_job_status",
    jobId: result.jobId,
    state: result.generate?.state ?? result.pipeline?.state ?? "unknown",
  });
  return result;
};

export const listGenerateJobsSchema = z.object({});

export const listGenerateJobsRun = async (_input: {}, ctx: FloJobCaller) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await listGenerateJobsViaGateway(ctx.env, actingLogin);
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "list_generate_jobs",
    count: result.jobs.length,
  });
  return result;
};

export const manageGenerateJobSchema = z.object({
  source: z.string().min(1).describe("Generate job source or name"),
  action: z.enum(["pause", "resume", "cancel", "retry"]).describe("The management operation"),
});

export const manageGenerateJobRun = async (
  input: { source: string; action: GenerateJobManagementAction },
  ctx: FloJobCaller,
) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await manageGenerateJobViaGateway(
    ctx.env,
    actingLogin,
    input.source,
    input.action,
  );
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "manage_generate_job",
    jobId: result.jobId,
    action: result.action,
    state: result.instance?.state ?? result.run?.state ?? "unknown",
  });
  return result;
};

export const runDeliverJobSchema = z.object({
  source: z.string().min(1).describe("Deliver job source or name"),
});

export const runDeliverJobRun = async (input: { source: string }, ctx: FloJobCaller) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await runDeliverJobViaGateway(ctx.env, actingLogin, input.source);
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "run_deliver_job",
    jobId: result.jobId,
    runId: result.runId,
    state: result.state,
  });
  return result;
};

export const getDeliverJobStatusSchema = z.object({
  source: z.string().min(1).describe("Deliver job source or name"),
});

export const getDeliverJobStatusRun = async (input: { source: string }, ctx: FloJobCaller) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await getDeliverJobStatusViaGateway(ctx.env, actingLogin, input.source);
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "get_deliver_job_status",
    jobId: result.jobId,
    state: result.deliver?.state ?? result.pipeline?.state ?? "unknown",
  });
  return result;
};

export const listDeliverJobsSchema = z.object({});

export const listDeliverJobsRun = async (_input: {}, ctx: FloJobCaller) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await listDeliverJobsViaGateway(ctx.env, actingLogin);
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "list_deliver_jobs",
    count: result.jobs.length,
  });
  return result;
};

export const manageDeliverJobSchema = z.object({
  source: z.string().min(1).describe("Deliver job source or name"),
  action: z.enum(["pause", "resume", "cancel", "retry"]).describe("The management operation"),
});

export const manageDeliverJobRun = async (
  input: { source: string; action: DeliverJobManagementAction },
  ctx: FloJobCaller,
) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await manageDeliverJobViaGateway(ctx.env, actingLogin, input.source, input.action);
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "manage_deliver_job",
    jobId: result.jobId,
    action: result.action,
    state: result.instance?.state ?? result.run?.state ?? "unknown",
  });
  return result;
};

export const runPipelineChainSchema = z.object({
  source: z.string().min(1).describe("feedsrc chain source or name"),
});

export const runPipelineChainRun = async (input: { source: string }, ctx: FloJobCaller) => {
  const actingLogin = ctx.actingLogin?.();
  const runBridge = chainRunBridgeFromContext(ctx);
  const result = await runPipelineChainViaGateway(
    ctx.env,
    actingLogin,
    input.source,
    runBridge ? { runBridge } : undefined,
  );
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "run_pipeline_chain",
    jobId: result.jobId,
    runId: result.runId,
    state: result.state,
  });
  return result;
};

export const getPipelineChainStatusSchema = z.object({
  source: z.string().min(1).describe("feedsrc chain source or name"),
});

export const getPipelineChainStatusRun = async (input: { source: string }, ctx: FloJobCaller) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await getPipelineChainStatusViaGateway(ctx.env, actingLogin, input.source);
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "get_pipeline_chain_status",
    jobId: result.jobId,
    state: result.pipeline?.state ?? "unknown",
    frontier: result.frontier ?? "none",
  });
  return result;
};

export const listPipelineChainsSchema = z.object({});

export const listPipelineChainsRun = async (_input: {}, ctx: FloJobCaller) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await listPipelineChainsViaGateway(ctx.env, actingLogin);
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "list_pipeline_chains",
    count: result.jobs.length,
  });
  return result;
};

export const managePipelineChainSchema = z.object({
  source: z.string().min(1).describe("feedsrc chain source or name"),
  action: z
    .enum(["pause", "resume", "cancel", "retry", "stage_pause", "stage_resume", "stage_cancel"])
    .describe("The management operation"),
  stage: z
    .enum(["feed", "enrich", "analyze", "generate", "deliver"])
    .optional()
    .describe("The stage the stage_* actions address"),
});

export const managePipelineChainRun = async (
  input: {
    source: string;
    action: PipelineChainManagementAction;
    stage?: string;
  },
  ctx: FloJobCaller,
) => {
  const actingLogin = ctx.actingLogin?.();
  const result = await managePipelineChainViaGateway(
    ctx.env,
    actingLogin,
    input.source,
    input.action,
    input.stage,
  );
  ctx.audit("mcp.tool_called", "orchestrator", {
    tool: "manage_pipeline_chain",
    jobId: result.jobId,
    action: result.action,
    state: result.instance?.state ?? result.run?.state ?? "unknown",
  });
  return result;
};
