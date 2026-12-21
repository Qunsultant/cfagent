/**
 * SupraFlo pipeline-job door operations (#7793): feed / enrich /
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
 * (agents/orchestrator/meshDoors.ts) — the pipeline host owns
 * the control plane; these doors are invoking surfaces over it,
 * never a second engine entry, and MCP invocation executes the
 * handler directly (no SupraFlo MCP job wrapper). The run_*
 * operations carry the "supraflo" classification because the
 * handler itself submits/runs the job and returns its settled
 * outcome; status/list/manage/schedule are synchronous.
 * Identity rides ctx.actingLogin only — no login input exists.
 */
import { z } from "zod";
import { defineFloOperation, type FloDoorContext } from "./operation";
import {
  configureFeedJobScheduleViaDoor,
  getAnalyzeJobStatusViaDoor,
  getDeliverJobStatusViaDoor,
  getEnrichJobStatusViaDoor,
  getFeedJobStatusViaDoor,
  getGenerateJobStatusViaDoor,
  getPipelineChainStatusViaDoor,
  listAnalyzeJobsViaDoor,
  listDeliverJobsViaDoor,
  listEnrichJobsViaDoor,
  listFeedJobsViaDoor,
  listGenerateJobsViaDoor,
  listPipelineChainsViaDoor,
  manageAnalyzeJobViaDoor,
  manageDeliverJobViaDoor,
  manageEnrichJobViaDoor,
  manageFeedJobViaDoor,
  manageGenerateJobViaDoor,
  managePipelineChainViaDoor,
  requireActingLogin,
  runAnalyzeJobViaDoor,
  runDeliverJobViaDoor,
  runEnrichJobViaDoor,
  runFeedJobViaDoor,
  runGenerateJobViaDoor,
  runPipelineChainViaDoor,
  type AnalyzeJobManagementAction,
  type DeliverJobManagementAction,
  type EnrichJobManagementAction,
  type FeedJobDispatchReadBridge,
  type FeedJobManagementAction,
  type GenerateJobManagementAction,
  type PipelineChainManagementAction,
  type PipelineChainRunBridge,
} from "../../../agents/orchestrator/meshDoors";
import { createRunBridgePorts } from "../../../agents/orchestrator/runBridge";

/** #6722 dispatch read bridge, moved with the feed doors. */
export function feedJobDispatchBridgeFromContext(
  ctx: FloDoorContext,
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

function dispatchBridgeOpts(ctx: FloDoorContext): { dispatchBridge: FeedJobDispatchReadBridge } | undefined {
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
  const keys = Object.keys(raw).filter(
    (key) => key !== "source" && raw[key] !== undefined,
  );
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
  if (
    raw.cron !== undefined &&
    (typeof raw.cron !== "string" || !raw.cron.trim())
  ) {
    throw schedulePatchRefusal('Schedule field "cron" must be a non-empty string.');
  }
  if (raw.intervalMinutes !== undefined && raw.cron !== undefined) {
    throw schedulePatchRefusal(
      "Name either intervalMinutes or cron, not both — a schedule carries one cadence mechanism.",
    );
  }
  return {
    ...(typeof raw.enabled === "boolean" ? { enabled: raw.enabled } : {}),
    ...(typeof raw.intervalMinutes === "number"
      ? { intervalMinutes: raw.intervalMinutes }
      : {}),
    ...(typeof raw.cron === "string" ? { cron: raw.cron } : {}),
  };
}

/** #3787 chain run bridge, moved with the chain doors. */
export function chainRunBridgeFromContext(
  ctx: FloDoorContext,
): PipelineChainRunBridge | undefined {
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

export const runFeedJobOperation = defineFloOperation({
  operation: "run_feed_job",
  description: "Run a data-provider feed job now through the job pipeline (the ScheduledAgent host's control plane) and return its settled outcome plus its status. The run pulls the source's dataset through the provider port and persists it as the platform's local copy. Examples: source \"yahoo\" runs the Yahoo Nasdaq-100 quotes job; \"alpaca\", \"etrade\", \"public\" run those providers' quotes jobs; \"nasdaq100\" refreshes the stored Nasdaq-100 universe; \"sp100\" runs Yahoo quotes over the S&P 100; \"fundamentals\" runs the Yahoo fundamentals job; \"technicals\" runs the Yahoo technicals job (persisted daily bars for enrich RSI/MACD/ATR and the screener UX); \"sentiment\" runs the Yahoo sentiment job (persisted news sentiment for enrich and the screener UX). Optional run inputs (#6682): universe (the stored list a parameterized job pulls), symbols (explicit tickers — the fetch set is exactly these), dataset. Requires the chat turn's acting identity.",
  scope: "write",
  executionMode: "supraflo",
  inputSchema: z.object({
    source: z.string().min(1).describe("Feed job source or name"),
    universe: z.string().min(1).optional().describe("Run input: the stored universe list a parameterized feed job pulls (e.g. nasdaq100, sp100)."),
    symbols: z.array(z.string().min(1)).optional().describe("Run input: explicit tickers; the pull fetches exactly these symbols."),
    dataset: z.string().min(1).optional().describe("Run input: the dataset to pull (quotes, fundamentals, historicalBars, news, optionsChains, screenUniverse)."),
  }),
  handler: async (input: { source: string; universe?: string; symbols?: string[]; dataset?: string }, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const runInputs: Record<string, unknown> = {
      ...(input.universe !== undefined ? { universe: input.universe } : {}),
      ...(input.symbols !== undefined ? { symbols: input.symbols } : {}),
      ...(input.dataset !== undefined ? { dataset: input.dataset } : {}),
    };
    const result = await runFeedJobViaDoor(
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
  },
});

export const getFeedJobStatusOperation = defineFloOperation({
  operation: "get_feed_job_status",
  description: "Report one feed job's status: the pipeline state (idle/running/paused/completed/failed), the last run's outcome, rows persisted in the local copy, data freshness (age + stale label), recent run history, and the next scheduled run. A source that has never run reports the honest never-run state. This is the same status the Data Providers UX surface renders. Requires the chat turn's acting identity.",
  scope: "read",
  inputSchema: z.object({
    source: z.string().min(1).describe("Feed job source or name"),
  }),
  handler: async (input: { source: string }, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await getFeedJobStatusViaDoor(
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
  },
});

export const listFeedJobsOperation = defineFloOperation({
  operation: "list_feed_jobs",
  description: "List every feed job (Yahoo quotes, fundamentals, technicals, and sentiment, Yahoo S&P 100 quotes, Alpaca, E*TRADE, Public, and the Nasdaq-100 universe job) with its merged status: pipeline state, last run, rows persisted, freshness, and next scheduled run. Requires the chat turn's acting identity.",
  scope: "read",
  inputSchema: z.object({}),
  handler: async (_input: {}, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await listFeedJobsViaDoor(ctx.env, actingLogin, dispatchBridgeOpts(ctx));
    ctx.audit("mcp.tool_called", "orchestrator", {
      tool: "list_feed_jobs",
      count: result.jobs.length,
    });
    return result;
  },
});

export const manageFeedJobOperation = defineFloOperation({
  operation: "manage_feed_job",
  description: "Apply one management operation to a feed job through the pipeline control plane: pause (stop at the next step boundary, resumable), resume (continue from the persisted checkpoint), cancel (terminal), or retry (re-run the last run as a new run). The control plane's own refusals (for example, pausing a job that is not running) are returned as errors, never as success. Requires the chat turn's acting identity.",
  scope: "write",
  inputSchema: z.object({
    source: z.string().min(1).describe("Feed job source or name"),
    action: z
      .enum(["pause", "resume", "cancel", "retry"])
      .describe("The management operation"),
  }),
  handler: async (input: { source: string; action: FeedJobManagementAction }, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await manageFeedJobViaDoor(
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
  },
});

export const getFeedJobScheduleOperation = defineFloOperation({
  operation: "get_feed_job_schedule",
  description: "Report one feed job's STORED schedule — whether it is enabled, its cadence (an interval like \"every 60 minutes\" or a cron expression), and the next scheduled run when known — from the same surface view the Data Providers UX renders. A job with no stored definition reports schedule as null: an honest unknown, never a cadence fabricated from the registry default. Requires the chat turn's acting identity.",
  scope: "read",
  inputSchema: z.object({
    source: z.string().min(1).describe("Feed job source or name"),
  }),
  handler: async (input: { source: string }, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const view = await getFeedJobStatusViaDoor(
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
  },
});

export const setFeedJobScheduleOperation = defineFloOperation({
  operation: "set_feed_job_schedule",
  description: "Set one feed job's stored schedule through the pipeline host's control plane (the configure door the Data Providers schedule route uses): enable or disable the schedule, set its cadence in minutes, or set a cron expression. The patch merges over the stored schedule — disabling never loses the cadence and a cadence change never flips enablement. An invalid patch refuses with FEED_JOB_SCHEDULE_INVALID before any write. Requires the chat turn's acting identity.",
  scope: "write",
  inputSchema: z.object({
    source: z.string().min(1).describe("Feed job source or name"),
    enabled: z.boolean().optional().describe("Enable or disable the schedule"),
    intervalMinutes: z
      .number()
      .optional()
      .describe("The cadence in whole minutes"),
    cron: z.string().optional().describe("A cron expression"),
  }),
  handler: async (input: FeedJobSchedulePatchInput, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    requireActingLogin(actingLogin);
    const patch = validateFeedJobSchedulePatch(input);
    const result = await configureFeedJobScheduleViaDoor(
      ctx.env,
      actingLogin,
      input.source,
      {
        ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
        ...(patch.intervalMinutes !== undefined
          ? { interval: `every ${patch.intervalMinutes} minutes` }
          : {}),
        ...(patch.cron !== undefined ? { cron: patch.cron.trim() } : {}),
      },
    );
    ctx.audit("mcp.tool_called", "orchestrator", {
      tool: "set_feed_job_schedule",
      jobId: result.jobId,
      enabled: result.schedule?.enabled ?? null,
      interval: result.schedule?.interval ?? null,
      cron: result.schedule?.cron ?? null,
    });
    return result;
  },
});

export const runEnrichJobOperation = defineFloOperation({
  operation: "run_enrich_job",
  description: "Run a data-provider enrich job now through the job pipeline (the ScheduledAgent host's control plane) and return its settled outcome plus its status. The run reads the feed job's persisted dataset copy (it never fetches live), computes the configured derived elements (snapshot indicators, screening scores, fundamentals joins, snapshot-series SMA/Bollinger), and persists the enriched dataset for the analyze stage. Examples: source \"yahoo nasdaq100 enrich\" enriches the Yahoo Nasdaq-100 quotes copy; \"sp100 enrich\", \"enrich alpaca\", \"enrich etrade\", \"enrich public\" run those copies' enrich jobs. A run with no persisted feed copy is refused by name (ENRICH_INPUT_MISSING). Requires the chat turn's acting identity.",
  scope: "write",
  executionMode: "supraflo",
  inputSchema: z.object({
    source: z.string().min(1).describe("Enrich job source or name"),
  }),
  handler: async (input: { source: string }, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await runEnrichJobViaDoor(ctx.env, actingLogin, input.source);
    ctx.audit("mcp.tool_called", "orchestrator", {
      tool: "run_enrich_job",
      jobId: result.jobId,
      runId: result.runId,
      state: result.state,
    });
    return result;
  },
});

export const getEnrichJobStatusOperation = defineFloOperation({
  operation: "get_enrich_job_status",
  description: "Report one enrich job's status: the pipeline state, the last run's outcome, rows persisted in the enriched copy, data freshness (age + stale label), the lineage of the enriched copy (which feed run it derives from), recent run history, and the next scheduled run. An enrich job that has never run reports the honest never-run state. This is the same status the Data Providers UX surface renders. Requires the chat turn's acting identity.",
  scope: "read",
  inputSchema: z.object({
    source: z.string().min(1).describe("Enrich job source or name"),
  }),
  handler: async (input: { source: string }, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await getEnrichJobStatusViaDoor(ctx.env, actingLogin, input.source);
    ctx.audit("mcp.tool_called", "orchestrator", {
      tool: "get_enrich_job_status",
      jobId: result.jobId,
      state: result.enrich?.state ?? result.pipeline?.state ?? "unknown",
    });
    return result;
  },
});

export const listEnrichJobsOperation = defineFloOperation({
  operation: "list_enrich_jobs",
  description: "List every enrich job (Yahoo Nasdaq-100, Yahoo S&P 100, Alpaca, E*TRADE, Public) with its merged status: pipeline state, last run, rows persisted in the enriched copy, freshness, lineage, and next scheduled run. Requires the chat turn's acting identity.",
  scope: "read",
  inputSchema: z.object({}),
  handler: async (_input: {}, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await listEnrichJobsViaDoor(ctx.env, actingLogin);
    ctx.audit("mcp.tool_called", "orchestrator", {
      tool: "list_enrich_jobs",
      count: result.jobs.length,
    });
    return result;
  },
});

export const manageEnrichJobOperation = defineFloOperation({
  operation: "manage_enrich_job",
  description: "Apply one management operation to an enrich job through the pipeline control plane: pause (stop at the next step boundary, resumable), resume (continue from the persisted checkpoint), cancel (terminal), or retry (re-run the last run as a new run). The control plane's own refusals (for example, pausing a job that is not running) are returned as errors, never as success. Requires the chat turn's acting identity.",
  scope: "write",
  inputSchema: z.object({
    source: z.string().min(1).describe("Enrich job source or name"),
    action: z
      .enum(["pause", "resume", "cancel", "retry"])
      .describe("The management operation"),
  }),
  handler: async (input: { source: string; action: EnrichJobManagementAction }, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await manageEnrichJobViaDoor(
      ctx.env,
      actingLogin,
      input.source,
      input.action,
    );
    ctx.audit("mcp.tool_called", "orchestrator", {
      tool: "manage_enrich_job",
      jobId: result.jobId,
      action: result.action,
      state: result.instance?.state ?? result.run?.state ?? "unknown",
    });
    return result;
  },
});

export const runAnalyzeJobOperation = defineFloOperation({
  operation: "run_analyze_job",
  description: "Run a data-provider analyze job now through the job pipeline (the ScheduledAgent host's control plane) and return its settled outcome plus its status. The run reads the enrich job's persisted enriched dataset (it never fetches live), applies the configured deterministic rule sets (momentum, range, volume, value — per-symbol signals and scores, a composite over the components that evaluated, and universe aggregates), and persists the analyzed dataset for the generate stage. A rule set the persisted features cannot support is recorded as unavailable with a reason, never fabricated. Examples: source \"yahoo nasdaq100 analyze\" analyzes the Yahoo Nasdaq-100 enriched copy; \"sp100 analyze\", \"analyze alpaca\", \"analyze etrade\", \"analyze public\" run those copies' analyze jobs. A run with no persisted enriched copy is refused by name (ANALYZE_INPUT_MISSING). Requires the chat turn's acting identity.",
  scope: "write",
  executionMode: "supraflo",
  inputSchema: z.object({
    source: z.string().min(1).describe("Analyze job source or name"),
  }),
  handler: async (input: { source: string }, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await runAnalyzeJobViaDoor(ctx.env, actingLogin, input.source);
    ctx.audit("mcp.tool_called", "orchestrator", {
      tool: "run_analyze_job",
      jobId: result.jobId,
      runId: result.runId,
      state: result.state,
    });
    return result;
  },
});

export const getAnalyzeJobStatusOperation = defineFloOperation({
  operation: "get_analyze_job_status",
  description: "Report one analyze job's status: the pipeline state, the last run's outcome, rows persisted in the analyzed copy, data freshness (age + stale label), the lineage of the analyzed copy (which enrich run it derives from), the analyzed copy's universe summary, recent run history, and the next scheduled run. An analyze job that has never run reports the honest never-run state. This is the same status the Data Providers UX surface renders. Requires the chat turn's acting identity.",
  scope: "read",
  inputSchema: z.object({
    source: z.string().min(1).describe("Analyze job source or name"),
  }),
  handler: async (input: { source: string }, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await getAnalyzeJobStatusViaDoor(ctx.env, actingLogin, input.source);
    ctx.audit("mcp.tool_called", "orchestrator", {
      tool: "get_analyze_job_status",
      jobId: result.jobId,
      state: result.analyze?.state ?? result.pipeline?.state ?? "unknown",
    });
    return result;
  },
});

export const listAnalyzeJobsOperation = defineFloOperation({
  operation: "list_analyze_jobs",
  description: "List every analyze job (Yahoo Nasdaq-100, Yahoo S&P 100, Alpaca, E*TRADE, Public) with its merged status: pipeline state, last run, rows persisted in the analyzed copy, freshness, lineage, and next scheduled run. Requires the chat turn's acting identity.",
  scope: "read",
  inputSchema: z.object({}),
  handler: async (_input: {}, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await listAnalyzeJobsViaDoor(ctx.env, actingLogin);
    ctx.audit("mcp.tool_called", "orchestrator", {
      tool: "list_analyze_jobs",
      count: result.jobs.length,
    });
    return result;
  },
});

export const manageAnalyzeJobOperation = defineFloOperation({
  operation: "manage_analyze_job",
  description: "Apply one management operation to an analyze job through the pipeline control plane: pause (stop at the next step boundary, resumable), resume (continue from the persisted checkpoint), cancel (terminal), or retry (re-run the last run as a new run). The control plane's own refusals (for example, pausing a job that is not running) are returned as errors, never as success. Requires the chat turn's acting identity.",
  scope: "write",
  inputSchema: z.object({
    source: z.string().min(1).describe("Analyze job source or name"),
    action: z
      .enum(["pause", "resume", "cancel", "retry"])
      .describe("The management operation"),
  }),
  handler: async (input: { source: string; action: AnalyzeJobManagementAction }, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await manageAnalyzeJobViaDoor(
      ctx.env,
      actingLogin,
      input.source,
      input.action,
    );
    ctx.audit("mcp.tool_called", "orchestrator", {
      tool: "manage_analyze_job",
      jobId: result.jobId,
      action: result.action,
      state: result.instance?.state ?? result.run?.state ?? "unknown",
    });
    return result;
  },
});

export const runGenerateJobOperation = defineFloOperation({
  operation: "run_generate_job",
  description: "Run a data-provider generate job now through the job pipeline (the ScheduledAgent host's control plane) and return its settled outcome plus its status. The run reads the analyze job's persisted analyzed dataset (it never fetches live), renders the configured reports in the configured formats (deterministic renders — json, markdown, csv, pdf), persists the generated results for the deliver stage, and records each report's canonical report-store (mas_reports) leg outcome — stored/deduped where a host wired the canonical seam, not_wired with its reason where none did. A format that cannot be rendered is recorded failed with a coded reason, never fabricated. Examples: source \"yahoo nasdaq100 generate\" generates from the Yahoo Nasdaq-100 analyzed copy; \"sp100 generate\", \"generate alpaca\", \"generate etrade\", \"generate public\" run those copies' generate jobs. A run with no persisted analyzed copy is refused by name (GENERATE_INPUT_MISSING). Requires the chat turn's acting identity.",
  scope: "write",
  executionMode: "supraflo",
  inputSchema: z.object({
    source: z.string().min(1).describe("Generate job source or name"),
  }),
  handler: async (input: { source: string }, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await runGenerateJobViaDoor(ctx.env, actingLogin, input.source);
    ctx.audit("mcp.tool_called", "orchestrator", {
      tool: "run_generate_job",
      jobId: result.jobId,
      runId: result.runId,
      state: result.state,
    });
    return result;
  },
});

export const getGenerateJobStatusOperation = defineFloOperation({
  operation: "get_generate_job_status",
  description: "Report one generate job's status: the pipeline state, the last run's outcome, reports and formats persisted in the generated copy, data freshness (age + stale label), the lineage of the generated copy (which analyze run it derives from), each report's generated/failed formats and its canonical report-store leg outcome, recent run history, and the next scheduled run. A generate job that has never run reports the honest never-run state. This is the same status the Data Providers UX surface renders. Requires the chat turn's acting identity.",
  scope: "read",
  inputSchema: z.object({
    source: z.string().min(1).describe("Generate job source or name"),
  }),
  handler: async (input: { source: string }, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await getGenerateJobStatusViaDoor(ctx.env, actingLogin, input.source);
    ctx.audit("mcp.tool_called", "orchestrator", {
      tool: "get_generate_job_status",
      jobId: result.jobId,
      state: result.generate?.state ?? result.pipeline?.state ?? "unknown",
    });
    return result;
  },
});

export const listGenerateJobsOperation = defineFloOperation({
  operation: "list_generate_jobs",
  description: "List every generate job (Yahoo Nasdaq-100, Yahoo S&P 100, Alpaca, E*TRADE, Public) with its merged status: pipeline state, last run, reports and formats persisted in the generated copy, freshness, lineage, canonical leg outcomes, and next scheduled run. Requires the chat turn's acting identity.",
  scope: "read",
  inputSchema: z.object({}),
  handler: async (_input: {}, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await listGenerateJobsViaDoor(ctx.env, actingLogin);
    ctx.audit("mcp.tool_called", "orchestrator", {
      tool: "list_generate_jobs",
      count: result.jobs.length,
    });
    return result;
  },
});

export const manageGenerateJobOperation = defineFloOperation({
  operation: "manage_generate_job",
  description: "Apply one management operation to a generate job through the pipeline control plane: pause (stop at the next step boundary, resumable), resume (continue from the persisted checkpoint), cancel (terminal), or retry (re-run the last run as a new run). The control plane's own refusals (for example, pausing a job that is not running) are returned as errors, never as success. Requires the chat turn's acting identity.",
  scope: "write",
  inputSchema: z.object({
    source: z.string().min(1).describe("Generate job source or name"),
    action: z
      .enum(["pause", "resume", "cancel", "retry"])
      .describe("The management operation"),
  }),
  handler: async (input: { source: string; action: GenerateJobManagementAction }, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await manageGenerateJobViaDoor(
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
  },
});

export const runDeliverJobOperation = defineFloOperation({
  operation: "run_deliver_job",
  description: "Run a data-provider deliver job now through the job pipeline (the ScheduledAgent host's control plane) and return its settled outcome plus its status. The run reads the generate job's persisted generated dataset (it never fetches live and never re-renders), delivers each persisted report to the configured channels (Slack, email, webhook, and the UX surfaces), and records every delivery with its outcome per channel: a failed channel retries independently, a channel a deployment does not configure records not_configured with its reason — never a fake delivered state — and a (report, channel) pair an earlier run over the same generated copy already delivered is recorded already_delivered without sending again, so a resume re-delivers only what did not complete. Examples: source \"yahoo nasdaq100 deliver\" delivers the Yahoo Nasdaq-100 generated copy; \"sp100 deliver\", \"deliver alpaca\", \"deliver etrade\", \"deliver public\" run those copies' deliver jobs. A run with no persisted generated copy is refused by name (DELIVER_INPUT_MISSING). Requires the chat turn's acting identity.",
  scope: "write",
  executionMode: "supraflo",
  inputSchema: z.object({
    source: z.string().min(1).describe("Deliver job source or name"),
  }),
  handler: async (input: { source: string }, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await runDeliverJobViaDoor(ctx.env, actingLogin, input.source);
    ctx.audit("mcp.tool_called", "orchestrator", {
      tool: "run_deliver_job",
      jobId: result.jobId,
      runId: result.runId,
      state: result.state,
    });
    return result;
  },
});

export const getDeliverJobStatusOperation = defineFloOperation({
  operation: "get_deliver_job_status",
  description: "Report one deliver job's status: the pipeline state, the last run's outcome, channel pairs delivered in the delivery copy, data freshness (age + stale label), the lineage of the delivery copy (which generate run it derives from), each report's per-channel delivery outcomes (delivered / failed / not_configured / already_delivered), recent run history, and the next scheduled run. A deliver job that has never run reports the honest never-run state. This is the same status the Data Providers UX surface renders. Requires the chat turn's acting identity.",
  scope: "read",
  inputSchema: z.object({
    source: z.string().min(1).describe("Deliver job source or name"),
  }),
  handler: async (input: { source: string }, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await getDeliverJobStatusViaDoor(ctx.env, actingLogin, input.source);
    ctx.audit("mcp.tool_called", "orchestrator", {
      tool: "get_deliver_job_status",
      jobId: result.jobId,
      state: result.deliver?.state ?? result.pipeline?.state ?? "unknown",
    });
    return result;
  },
});

export const listDeliverJobsOperation = defineFloOperation({
  operation: "list_deliver_jobs",
  description: "List every deliver job (Yahoo Nasdaq-100, Yahoo S&P 100, Alpaca, E*TRADE, Public) with its merged status: pipeline state, last run, channel pairs delivered in the delivery copy, freshness, lineage, per-channel outcomes, and next scheduled run. Requires the chat turn's acting identity.",
  scope: "read",
  inputSchema: z.object({}),
  handler: async (_input: {}, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await listDeliverJobsViaDoor(ctx.env, actingLogin);
    ctx.audit("mcp.tool_called", "orchestrator", {
      tool: "list_deliver_jobs",
      count: result.jobs.length,
    });
    return result;
  },
});

export const manageDeliverJobOperation = defineFloOperation({
  operation: "manage_deliver_job",
  description: "Apply one management operation to a deliver job through the pipeline control plane: pause (stop at the next step boundary, resumable), resume (continue from the persisted checkpoint — a resumed deliver run re-delivers only the channels that did not complete), cancel (terminal), or retry (re-run the last run as a new run). The control plane's own refusals (for example, pausing a job that is not running) are returned as errors, never as success. Requires the chat turn's acting identity.",
  scope: "write",
  inputSchema: z.object({
    source: z.string().min(1).describe("Deliver job source or name"),
    action: z
      .enum(["pause", "resume", "cancel", "retry"])
      .describe("The management operation"),
  }),
  handler: async (input: { source: string; action: DeliverJobManagementAction }, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await manageDeliverJobViaDoor(
      ctx.env,
      actingLogin,
      input.source,
      input.action,
    );
    ctx.audit("mcp.tool_called", "orchestrator", {
      tool: "manage_deliver_job",
      jobId: result.jobId,
      action: result.action,
      state: result.instance?.state ?? result.run?.state ?? "unknown",
    });
    return result;
  },
});

export const runPipelineChainOperation = defineFloOperation({
  operation: "run_pipeline_chain",
  description: "Run a feedsrc chain now through the job pipeline (the ScheduledAgent host's control plane) and return its settled outcome plus its end-to-end status. The chain executes the lineage's five stages as one job — feed pulls and persists the dataset, enrich derives from the persisted copy, analyze derives from the enriched copy, generate renders from the analyzed copy, and deliver delivers the generated reports to the configured channels — all under ONE run id, so every stage artifact of the run names the same lineage. Each stage also remains individually schedulable and manageable through its own job tools. A stage whose persisted input is missing refuses by name and the chain halts at that stage (its frontier), never fabricating downstream output. Examples: source \"yahoo nasdaq100 pipeline\" runs the Yahoo Nasdaq-100 chain end-to-end; \"sp100 pipeline\", \"alpaca pipeline\", \"etrade pipeline\", \"public pipeline\" run those chains. Requires the chat turn's acting identity.",
  scope: "write",
  executionMode: "supraflo",
  inputSchema: z.object({
    source: z.string().min(1).describe("feedsrc chain source or name"),
  }),
  handler: async (input: { source: string }, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const runBridge = chainRunBridgeFromContext(ctx);
    const result = await runPipelineChainViaDoor(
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
  },
});

export const getPipelineChainStatusOperation = defineFloOperation({
  operation: "get_pipeline_chain_status",
  description: "Report one feedsrc chain's end-to-end status — the answer to \"where is the feedsrc chain?\": the chain's run state and last run outcome, EVERY stage's state in the chain's current/last run (feed, enrich, analyze, generate, deliver, with unit counts and errors), the FRONTIER (the stage the chain stopped advancing at — the failed, stopped, or in-flight stage; null when the last chain run completed), each stage job's own latest run state (the stage jobs also advance independently through their own schedules), and the next scheduled chain run. A chain that has never run reports the honest never-run state with frontier \"feed\". This is the same status the Data Providers UX surface renders. Requires the chat turn's acting identity.",
  scope: "read",
  inputSchema: z.object({
    source: z.string().min(1).describe("feedsrc chain source or name"),
  }),
  handler: async (input: { source: string }, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await getPipelineChainStatusViaDoor(ctx.env, actingLogin, input.source);
    ctx.audit("mcp.tool_called", "orchestrator", {
      tool: "get_pipeline_chain_status",
      jobId: result.jobId,
      state: result.pipeline?.state ?? "unknown",
      frontier: result.frontier ?? "none",
    });
    return result;
  },
});

export const listPipelineChainsOperation = defineFloOperation({
  operation: "list_pipeline_chains",
  description: "List every feedsrc chain (Yahoo Nasdaq-100, Yahoo S&P 100, Alpaca, E*TRADE, Public) with its end-to-end status: chain run state, per-stage states, the current frontier, each stage job's own latest run state, and the next scheduled chain run. Requires the chat turn's acting identity.",
  scope: "read",
  inputSchema: z.object({}),
  handler: async (_input: {}, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await listPipelineChainsViaDoor(ctx.env, actingLogin);
    ctx.audit("mcp.tool_called", "orchestrator", {
      tool: "list_pipeline_chains",
      count: result.jobs.length,
    });
    return result;
  },
});

export const managePipelineChainOperation = defineFloOperation({
  operation: "manage_pipeline_chain",
  description: "Apply one management operation to a feedsrc chain through the pipeline control plane: pause (stop the chain's run at the next stage boundary, resumable), resume (continue the chain from the persisted checkpoint — completed stages are read back from their hand-offs, never re-executed), cancel (terminal for the chain's run), retry (re-run as a new run), or the per-stage operations stage_pause / stage_resume / stage_cancel, which stop, resume, or cancel ONE stage inside the chain's run (the stage parameter names it: feed, enrich, analyze, generate, or deliver) — a stage can be paused or cancelled without dismantling the chain, and a cancelled stage's downstream never proceeds. The control plane's own refusals (for example, pausing a chain that is not running, or resuming a stage that is not the stopped one) are returned as errors, never as success. Requires the chat turn's acting identity.",
  scope: "write",
  inputSchema: z.object({
    source: z.string().min(1).describe("feedsrc chain source or name"),
    action: z
      .enum([
        "pause",
        "resume",
        "cancel",
        "retry",
        "stage_pause",
        "stage_resume",
        "stage_cancel",
      ])
      .describe("The management operation"),
    stage: z
      .enum(["feed", "enrich", "analyze", "generate", "deliver"])
      .optional()
      .describe("The stage the stage_* actions address"),
  }),
  handler: async (input: {
      source: string;
      action: PipelineChainManagementAction;
      stage?: string;
    }, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    const result = await managePipelineChainViaDoor(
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
  },
});
