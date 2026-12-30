/**
 * SupraFlo one-definition JOB operations (#7793, PR #8027
 * reconform on the merged gateway). Each of the 36 JOB operations plus the async-jobs catalogue operation (#8141)
 * is defined ONCE here from its service descriptor in
 * ./core/jobOperations (schema + permission + service); the one
 * Hono middleware gateway generates the api_flo_<operation>
 * REST/OpenAPI surface (registerApiOperations) and
 * registerMcpOperations generates the mcp_flo_<operation> MCP
 * tool from the same definition — no doors, no hand registerTool
 * loop, no manual catalogue, no command registry.
 *
 * Names are generated canonical api_flo_<operation> /
 * mcp_flo_<operation> with identical remainders; authored name
 * overrides are refused by defineOperation, no grandfathering.
 * Operation remainders are the retired command names verbatim, so
 * the mapping is exact and auditable. Invocation executes the
 * handler directly in-process: never PlatformCommandRegistry,
 * never the SupraFlo MCP job wrapper. Only the six run
 * operations and trigger_scheduled_goal carry the "supraflo"
 * execution classification, because their handler itself
 * submits/runs the job; registration passes no queue port, so
 * the handler still runs directly and returns its settled
 * outcome. Every status/list/manage/control/schedule operation
 * is synchronous.
 *
 * Server-only entry (@supra/flo/operations): the handler graph
 * reaches the ScheduledAgent mesh doors, so this module is not
 * re-exported by the @supra/flo barrel (client bundle safety and
 * no import cycle through capability adapters).
 */
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { V2HonoEnv } from "@supra/sec";
import {
  defineOperation,
  operationCatalogueDeclaration,
  operationMcpToolMetadata,
  readGatewayInput,
  registerApiOperations,
  registerMcpOperations,
  type AnyOperationDeclaration,
  type OperationCaller,
} from "@supra/via/gateway";
import type { Env } from "../../types";
import type { McpToolContext } from "../../patterns/interfaces";
import {
  getAsyncJobSchema,
  getAsyncJobRun,
  resolveIdSchema,
  resolveIdRun,
  listAsyncJobsSchema,
  listAsyncJobsRun,
  listScheduledGoalsSchema,
  listScheduledGoalsRun,
  triggerScheduledGoalSchema,
  triggerScheduledGoalRun,
} from "./core/jobOperations/asyncJobs";
import {
  getJobStatusSchema,
  getJobStatusRun,
  getJobStageStatusSchema,
  getJobStageStatusRun,
  stockCopilotStageControlSchema,
  stockCopilotStageControlRun,
  stockCopilotJobControlSchema,
  stockCopilotJobControlRun,
  setJobExecutionModeSchema,
  setJobExecutionModeRun,
} from "./core/jobOperations/jobControl";
import {
  runFeedJobSchema,
  runFeedJobRun,
  getFeedJobStatusSchema,
  getFeedJobStatusRun,
  listFeedJobsSchema,
  listFeedJobsRun,
  manageFeedJobSchema,
  manageFeedJobRun,
  getFeedJobScheduleSchema,
  getFeedJobScheduleRun,
  setFeedJobScheduleSchema,
  setFeedJobScheduleRun,
  runEnrichJobSchema,
  runEnrichJobRun,
  getEnrichJobStatusSchema,
  getEnrichJobStatusRun,
  listEnrichJobsSchema,
  listEnrichJobsRun,
  manageEnrichJobSchema,
  manageEnrichJobRun,
  runAnalyzeJobSchema,
  runAnalyzeJobRun,
  getAnalyzeJobStatusSchema,
  getAnalyzeJobStatusRun,
  listAnalyzeJobsSchema,
  listAnalyzeJobsRun,
  manageAnalyzeJobSchema,
  manageAnalyzeJobRun,
  runGenerateJobSchema,
  runGenerateJobRun,
  getGenerateJobStatusSchema,
  getGenerateJobStatusRun,
  listGenerateJobsSchema,
  listGenerateJobsRun,
  manageGenerateJobSchema,
  manageGenerateJobRun,
  runDeliverJobSchema,
  runDeliverJobRun,
  getDeliverJobStatusSchema,
  getDeliverJobStatusRun,
  listDeliverJobsSchema,
  listDeliverJobsRun,
  manageDeliverJobSchema,
  manageDeliverJobRun,
  runPipelineChainSchema,
  runPipelineChainRun,
  getPipelineChainStatusSchema,
  getPipelineChainStatusRun,
  listPipelineChainsSchema,
  listPipelineChainsRun,
  managePipelineChainSchema,
  managePipelineChainRun,
} from "./core/jobOperations/pipelineJobs";
import {
  SupraFloAsyncJobsCatalogueSchema,
  supraFloAsyncJobsCatalogue,
} from "./core/asyncJobCatalogue";

export type { FloJobCaller, FloJobContext } from "./core/jobOperations/types";
export {
  FEED_JOB_SCHEDULE_INVALID,
  feedJobDispatchBridgeFromContext,
} from "./core/jobOperations/pipelineJobs";
export {
  STOCK_STAGE_OPERATION_NAMES,
  type SetJobExecutionModeInput,
  type StockJobControlInput,
  type StockStageControlInput,
  type StockStageOperation,
} from "./core/jobOperations/jobControl";

/**
 * One JOB service entry behind a definition: the operation
 * remainder, description, access and execution axes declared here
 * in the definition home, bound to the one Zod schema and service
 * run function in ./core/jobOperations. define() below turns each
 * entry into exactly one defineOperation definition; api_/mcp_
 * names are generated there, never authored.
 */
export interface FloJobService {
  operation: string;
  description: string;
  /** Access axis; the SupraSec scope is mcp:read / mcp:write. */
  access: "read" | "write";
  /**
   * "supraflo" only where the run function itself submits/runs a
   * job (run_*_job, run_pipeline_chain, trigger_scheduled_goal);
   * every status/list/manage/control/schedule operation is sync.
   * Invocation always executes directly — never the SupraFlo MCP
   * job wrapper.
   */
  execution: "sync" | "supraflo";
  schema: z.ZodTypeAny;
  run: (input: never, ctx: McpToolContext) => Promise<unknown>;
}

export const SUPRAFLO_SLUG = "flo" as const;
export const floApiNameFor = (operation: string) => "api_flo_" + operation;
export const floMcpNameFor = (operation: string) => "mcp_flo_" + operation;

export const floOutputSchema = z.object({
  operation: z.string(),
  apiName: z.string(),
  mcpName: z.string(),
  data: z.unknown(),
});
export type FloOutput = z.infer<typeof floOutputSchema>;

function jobService<I>(def: {
  operation: string;
  description: string;
  access: "read" | "write";
  execution: "sync" | "supraflo";
  schema: z.ZodType<I>;
  run: (input: I, ctx: McpToolContext) => Promise<unknown>;
}): FloJobService {
  return {
    operation: def.operation,
    description: def.description,
    access: def.access,
    execution: def.execution,
    schema: def.schema as z.ZodTypeAny,
    run: def.run as FloJobService["run"],
  };
}

export const getAsyncJobOperation = jobService({
  operation: "get_async_job",
  description: "Get status and completed result for an asynchronous platform job by its job ID.",
  access: "read",
  execution: "sync",
  schema: getAsyncJobSchema,
  run: getAsyncJobRun,
});

export const resolveIdOperation = jobService({
  operation: "resolve_id",
  description:
    "Resolve any run, alias, or derived id to its canonical run via the mas_runs registry. Read-only; never mints.",
  access: "read",
  execution: "sync",
  schema: resolveIdSchema,
  run: resolveIdRun,
});

export const listAsyncJobsOperation = jobService({
  operation: "list_async_jobs",
  description: "List recent asynchronous jobs and their status for this session.",
  access: "read",
  execution: "sync",
  schema: listAsyncJobsSchema,
  run: listAsyncJobsRun,
});

export const getJobStatusOperation = jobService({
  operation: "get_job_status",
  description:
    "Get a workflow job's status and its per-stage (sub-job) status, each with start, end and duration — live while the job runs.",
  access: "read",
  execution: "sync",
  schema: getJobStatusSchema,
  run: getJobStatusRun,
});

export const getJobStageStatusOperation = jobService({
  operation: "get_job_stage_status",
  description:
    "Get one stage (sub-job) of a workflow job by job id and stage address — its status, start, end, duration and units.",
  access: "read",
  execution: "sync",
  schema: getJobStageStatusSchema,
  run: getJobStageStatusRun,
});

export const stockCopilotStageControlOperation = jobService({
  operation: "stock_copilot_stage_control",
  description:
    "Drive one stage of one stock (workflow-engine) run from chat: run, re-run, stop, resume or cancel a stage by (jobId, stage). The stage is addressed by its stage id (job:root), its kind (feed, enrich, analyze, store, serve, deliver) or its node path. An unknown job or stage refuses with the stages that exist; a terminal stage refuses with its current state. Requires the chat turn's acting identity. Research and delivery only — places no orders.",
  access: "write",
  execution: "sync",
  schema: stockCopilotStageControlSchema,
  run: stockCopilotStageControlRun,
});

export const stockCopilotJobControlOperation = jobService({
  operation: "stock_copilot_job_control",
  description:
    "Control one WHOLE stock (workflow-engine) job from chat: start, pause, resume, cancel or retry it by jobId. Meanings are the engine's pinned ones: start dispatches a run now; pause is cooperative (honored at the next step boundary, the run stays resumable and is never failed); resume continues from the persisted checkpoint; cancel is terminal (downstream stages never proceed); retry runs the last run again as a new run. Use stock_copilot_stage_control for a single stage of a run. An unknown job refuses by name, and a refused transition reports the engine's reason rather than a silent no-op. Requires the chat turn's acting identity. Research and delivery only — places no orders.",
  access: "write",
  execution: "sync",
  schema: stockCopilotJobControlSchema,
  run: stockCopilotJobControlRun,
});

export const setJobExecutionModeOperation = jobService({
  operation: "set_job_execution_mode",
  description:
    "Set a workflow job's execution mode for its NEXT run: concurrency (sequential|parallel), pacing (batch|online), delivery (sync|async), shape (monolith|sharded). A live run refuses with the next-run-only rule — the mode is fixed at start; online+sync is refused. Requires the turn's acting identity.",
  access: "write",
  execution: "sync",
  schema: setJobExecutionModeSchema,
  run: setJobExecutionModeRun,
});

export const listScheduledGoalsOperation = jobService({
  operation: "list_scheduled_goals",
  description:
    "List the scheduled-goal catalogue from the D1 goal service (the catalogue lives in `unified_schedules`, `kind='goal'` rows), or inspect one goal when goalId is given. Read-only. Requires the chat turn's acting identity; the catalogue is the shared operator catalogue the schedule routes expose to any signed-in user.",
  access: "read",
  execution: "sync",
  schema: listScheduledGoalsSchema,
  run: listScheduledGoalsRun,
});

export const triggerScheduledGoalOperation = jobService({
  operation: "trigger_scheduled_goal",
  description:
    "Trigger one scheduled goal now through the ScheduledAgent door. Returns the agent's real tick outcome (jobs created/skipped, errors) — a budget-denied firing is reported in the tick, never as success. Requires the chat turn's acting identity.",
  access: "write",
  execution: "supraflo",
  schema: triggerScheduledGoalSchema,
  run: triggerScheduledGoalRun,
});

export const runFeedJobOperation = jobService({
  operation: "run_feed_job",
  description:
    'Run a data-provider feed job now through the job pipeline (the ScheduledAgent host\'s control plane) and return its settled outcome plus its status. The run pulls the source\'s dataset through the provider port and persists it as the platform\'s local copy. Examples: source "yahoo" runs the Yahoo Nasdaq-100 quotes job; "alpaca", "etrade", "public" run those providers\' quotes jobs; "nasdaq100" refreshes the stored Nasdaq-100 universe; "sp100" runs Yahoo quotes over the S&P 100; "fundamentals" runs the Yahoo fundamentals job; "technicals" runs the Yahoo technicals job (persisted daily bars for enrich RSI/MACD/ATR and the screener UX); "sentiment" runs the Yahoo sentiment job (persisted news sentiment for enrich and the screener UX). Optional run inputs (#6682): universe (the stored list a parameterized job pulls), symbols (explicit tickers — the fetch set is exactly these), dataset. Requires the chat turn\'s acting identity.',
  access: "write",
  execution: "supraflo",
  schema: runFeedJobSchema,
  run: runFeedJobRun,
});

export const getFeedJobStatusOperation = jobService({
  operation: "get_feed_job_status",
  description:
    "Report one feed job's status: the pipeline state (idle/running/paused/completed/failed), the last run's outcome, rows persisted in the local copy, data freshness (age + stale label), recent run history, and the next scheduled run. A source that has never run reports the honest never-run state. This is the same status the Data Providers UX surface renders. Requires the chat turn's acting identity.",
  access: "read",
  execution: "sync",
  schema: getFeedJobStatusSchema,
  run: getFeedJobStatusRun,
});

export const listFeedJobsOperation = jobService({
  operation: "list_feed_jobs",
  description:
    "List every feed job (Yahoo quotes, fundamentals, technicals, and sentiment, Yahoo S&P 100 quotes, Alpaca, E*TRADE, Public, and the Nasdaq-100 universe job) with its merged status: pipeline state, last run, rows persisted, freshness, and next scheduled run. Requires the chat turn's acting identity.",
  access: "read",
  execution: "sync",
  schema: listFeedJobsSchema,
  run: listFeedJobsRun,
});

export const manageFeedJobOperation = jobService({
  operation: "manage_feed_job",
  description:
    "Apply one management operation to a feed job through the pipeline control plane: pause (stop at the next step boundary, resumable), resume (continue from the persisted checkpoint), cancel (terminal), or retry (re-run the last run as a new run). The control plane's own refusals (for example, pausing a job that is not running) are returned as errors, never as success. Requires the chat turn's acting identity.",
  access: "write",
  execution: "sync",
  schema: manageFeedJobSchema,
  run: manageFeedJobRun,
});

export const getFeedJobScheduleOperation = jobService({
  operation: "get_feed_job_schedule",
  description:
    "Report one feed job's STORED schedule — whether it is enabled, its cadence (an interval like \"every 60 minutes\" or a cron expression), and the next scheduled run when known — from the same surface view the Data Providers UX renders. A job with no stored definition reports schedule as null: an honest unknown, never a cadence fabricated from the registry default. Requires the chat turn's acting identity.",
  access: "read",
  execution: "sync",
  schema: getFeedJobScheduleSchema,
  run: getFeedJobScheduleRun,
});

export const setFeedJobScheduleOperation = jobService({
  operation: "set_feed_job_schedule",
  description:
    "Set one feed job's stored schedule through the pipeline host's control plane (the configure door the Data Providers schedule route uses): enable or disable the schedule, set its cadence in minutes, or set a cron expression. The patch merges over the stored schedule — disabling never loses the cadence and a cadence change never flips enablement. An invalid patch refuses with FEED_JOB_SCHEDULE_INVALID before any write. Requires the chat turn's acting identity.",
  access: "write",
  execution: "sync",
  schema: setFeedJobScheduleSchema,
  run: setFeedJobScheduleRun,
});

export const runEnrichJobOperation = jobService({
  operation: "run_enrich_job",
  description:
    'Run a data-provider enrich job now through the job pipeline (the ScheduledAgent host\'s control plane) and return its settled outcome plus its status. The run reads the feed job\'s persisted dataset copy (it never fetches live), computes the configured derived elements (snapshot indicators, screening scores, fundamentals joins, snapshot-series SMA/Bollinger), and persists the enriched dataset for the analyze stage. Examples: source "yahoo nasdaq100 enrich" enriches the Yahoo Nasdaq-100 quotes copy; "sp100 enrich", "enrich alpaca", "enrich etrade", "enrich public" run those copies\' enrich jobs. A run with no persisted feed copy is refused by name (ENRICH_INPUT_MISSING). Requires the chat turn\'s acting identity.',
  access: "write",
  execution: "supraflo",
  schema: runEnrichJobSchema,
  run: runEnrichJobRun,
});

export const getEnrichJobStatusOperation = jobService({
  operation: "get_enrich_job_status",
  description:
    "Report one enrich job's status: the pipeline state, the last run's outcome, rows persisted in the enriched copy, data freshness (age + stale label), the lineage of the enriched copy (which feed run it derives from), recent run history, and the next scheduled run. An enrich job that has never run reports the honest never-run state. This is the same status the Data Providers UX surface renders. Requires the chat turn's acting identity.",
  access: "read",
  execution: "sync",
  schema: getEnrichJobStatusSchema,
  run: getEnrichJobStatusRun,
});

export const listEnrichJobsOperation = jobService({
  operation: "list_enrich_jobs",
  description:
    "List every enrich job (Yahoo Nasdaq-100, Yahoo S&P 100, Alpaca, E*TRADE, Public) with its merged status: pipeline state, last run, rows persisted in the enriched copy, freshness, lineage, and next scheduled run. Requires the chat turn's acting identity.",
  access: "read",
  execution: "sync",
  schema: listEnrichJobsSchema,
  run: listEnrichJobsRun,
});

export const manageEnrichJobOperation = jobService({
  operation: "manage_enrich_job",
  description:
    "Apply one management operation to an enrich job through the pipeline control plane: pause (stop at the next step boundary, resumable), resume (continue from the persisted checkpoint), cancel (terminal), or retry (re-run the last run as a new run). The control plane's own refusals (for example, pausing a job that is not running) are returned as errors, never as success. Requires the chat turn's acting identity.",
  access: "write",
  execution: "sync",
  schema: manageEnrichJobSchema,
  run: manageEnrichJobRun,
});

export const runAnalyzeJobOperation = jobService({
  operation: "run_analyze_job",
  description:
    'Run a data-provider analyze job now through the job pipeline (the ScheduledAgent host\'s control plane) and return its settled outcome plus its status. The run reads the enrich job\'s persisted enriched dataset (it never fetches live), applies the configured deterministic rule sets (momentum, range, volume, value — per-symbol signals and scores, a composite over the components that evaluated, and universe aggregates), and persists the analyzed dataset for the generate stage. A rule set the persisted features cannot support is recorded as unavailable with a reason, never fabricated. Examples: source "yahoo nasdaq100 analyze" analyzes the Yahoo Nasdaq-100 enriched copy; "sp100 analyze", "analyze alpaca", "analyze etrade", "analyze public" run those copies\' analyze jobs. A run with no persisted enriched copy is refused by name (ANALYZE_INPUT_MISSING). Requires the chat turn\'s acting identity.',
  access: "write",
  execution: "supraflo",
  schema: runAnalyzeJobSchema,
  run: runAnalyzeJobRun,
});

export const getAnalyzeJobStatusOperation = jobService({
  operation: "get_analyze_job_status",
  description:
    "Report one analyze job's status: the pipeline state, the last run's outcome, rows persisted in the analyzed copy, data freshness (age + stale label), the lineage of the analyzed copy (which enrich run it derives from), the analyzed copy's universe summary, recent run history, and the next scheduled run. An analyze job that has never run reports the honest never-run state. This is the same status the Data Providers UX surface renders. Requires the chat turn's acting identity.",
  access: "read",
  execution: "sync",
  schema: getAnalyzeJobStatusSchema,
  run: getAnalyzeJobStatusRun,
});

export const listAnalyzeJobsOperation = jobService({
  operation: "list_analyze_jobs",
  description:
    "List every analyze job (Yahoo Nasdaq-100, Yahoo S&P 100, Alpaca, E*TRADE, Public) with its merged status: pipeline state, last run, rows persisted in the analyzed copy, freshness, lineage, and next scheduled run. Requires the chat turn's acting identity.",
  access: "read",
  execution: "sync",
  schema: listAnalyzeJobsSchema,
  run: listAnalyzeJobsRun,
});

export const manageAnalyzeJobOperation = jobService({
  operation: "manage_analyze_job",
  description:
    "Apply one management operation to an analyze job through the pipeline control plane: pause (stop at the next step boundary, resumable), resume (continue from the persisted checkpoint), cancel (terminal), or retry (re-run the last run as a new run). The control plane's own refusals (for example, pausing a job that is not running) are returned as errors, never as success. Requires the chat turn's acting identity.",
  access: "write",
  execution: "sync",
  schema: manageAnalyzeJobSchema,
  run: manageAnalyzeJobRun,
});

export const runGenerateJobOperation = jobService({
  operation: "run_generate_job",
  description:
    'Run a data-provider generate job now through the job pipeline (the ScheduledAgent host\'s control plane) and return its settled outcome plus its status. The run reads the analyze job\'s persisted analyzed dataset (it never fetches live), renders the configured reports in the configured formats (deterministic renders — json, markdown, csv, pdf), persists the generated results for the deliver stage, and records each report\'s canonical report-store (mas_reports) leg outcome — stored/deduped where a host wired the canonical seam, not_wired with its reason where none did. A format that cannot be rendered is recorded failed with a coded reason, never fabricated. Examples: source "yahoo nasdaq100 generate" generates from the Yahoo Nasdaq-100 analyzed copy; "sp100 generate", "generate alpaca", "generate etrade", "generate public" run those copies\' generate jobs. A run with no persisted analyzed copy is refused by name (GENERATE_INPUT_MISSING). Requires the chat turn\'s acting identity.',
  access: "write",
  execution: "supraflo",
  schema: runGenerateJobSchema,
  run: runGenerateJobRun,
});

export const getGenerateJobStatusOperation = jobService({
  operation: "get_generate_job_status",
  description:
    "Report one generate job's status: the pipeline state, the last run's outcome, reports and formats persisted in the generated copy, data freshness (age + stale label), the lineage of the generated copy (which analyze run it derives from), each report's generated/failed formats and its canonical report-store leg outcome, recent run history, and the next scheduled run. A generate job that has never run reports the honest never-run state. This is the same status the Data Providers UX surface renders. Requires the chat turn's acting identity.",
  access: "read",
  execution: "sync",
  schema: getGenerateJobStatusSchema,
  run: getGenerateJobStatusRun,
});

export const listGenerateJobsOperation = jobService({
  operation: "list_generate_jobs",
  description:
    "List every generate job (Yahoo Nasdaq-100, Yahoo S&P 100, Alpaca, E*TRADE, Public) with its merged status: pipeline state, last run, reports and formats persisted in the generated copy, freshness, lineage, canonical leg outcomes, and next scheduled run. Requires the chat turn's acting identity.",
  access: "read",
  execution: "sync",
  schema: listGenerateJobsSchema,
  run: listGenerateJobsRun,
});

export const manageGenerateJobOperation = jobService({
  operation: "manage_generate_job",
  description:
    "Apply one management operation to a generate job through the pipeline control plane: pause (stop at the next step boundary, resumable), resume (continue from the persisted checkpoint), cancel (terminal), or retry (re-run the last run as a new run). The control plane's own refusals (for example, pausing a job that is not running) are returned as errors, never as success. Requires the chat turn's acting identity.",
  access: "write",
  execution: "sync",
  schema: manageGenerateJobSchema,
  run: manageGenerateJobRun,
});

export const runDeliverJobOperation = jobService({
  operation: "run_deliver_job",
  description:
    'Run a data-provider deliver job now through the job pipeline (the ScheduledAgent host\'s control plane) and return its settled outcome plus its status. The run reads the generate job\'s persisted generated dataset (it never fetches live and never re-renders), delivers each persisted report to the configured channels (Slack, email, webhook, and the UX surfaces), and records every delivery with its outcome per channel: a failed channel retries independently, a channel a deployment does not configure records not_configured with its reason — never a fake delivered state — and a (report, channel) pair an earlier run over the same generated copy already delivered is recorded already_delivered without sending again, so a resume re-delivers only what did not complete. Examples: source "yahoo nasdaq100 deliver" delivers the Yahoo Nasdaq-100 generated copy; "sp100 deliver", "deliver alpaca", "deliver etrade", "deliver public" run those copies\' deliver jobs. A run with no persisted generated copy is refused by name (DELIVER_INPUT_MISSING). Requires the chat turn\'s acting identity.',
  access: "write",
  execution: "supraflo",
  schema: runDeliverJobSchema,
  run: runDeliverJobRun,
});

export const getDeliverJobStatusOperation = jobService({
  operation: "get_deliver_job_status",
  description:
    "Report one deliver job's status: the pipeline state, the last run's outcome, channel pairs delivered in the delivery copy, data freshness (age + stale label), the lineage of the delivery copy (which generate run it derives from), each report's per-channel delivery outcomes (delivered / failed / not_configured / already_delivered), recent run history, and the next scheduled run. A deliver job that has never run reports the honest never-run state. This is the same status the Data Providers UX surface renders. Requires the chat turn's acting identity.",
  access: "read",
  execution: "sync",
  schema: getDeliverJobStatusSchema,
  run: getDeliverJobStatusRun,
});

export const listDeliverJobsOperation = jobService({
  operation: "list_deliver_jobs",
  description:
    "List every deliver job (Yahoo Nasdaq-100, Yahoo S&P 100, Alpaca, E*TRADE, Public) with its merged status: pipeline state, last run, channel pairs delivered in the delivery copy, freshness, lineage, per-channel outcomes, and next scheduled run. Requires the chat turn's acting identity.",
  access: "read",
  execution: "sync",
  schema: listDeliverJobsSchema,
  run: listDeliverJobsRun,
});

export const manageDeliverJobOperation = jobService({
  operation: "manage_deliver_job",
  description:
    "Apply one management operation to a deliver job through the pipeline control plane: pause (stop at the next step boundary, resumable), resume (continue from the persisted checkpoint — a resumed deliver run re-delivers only the channels that did not complete), cancel (terminal), or retry (re-run the last run as a new run). The control plane's own refusals (for example, pausing a job that is not running) are returned as errors, never as success. Requires the chat turn's acting identity.",
  access: "write",
  execution: "sync",
  schema: manageDeliverJobSchema,
  run: manageDeliverJobRun,
});

export const runPipelineChainOperation = jobService({
  operation: "run_pipeline_chain",
  description:
    'Run a feedsrc chain now through the job pipeline (the ScheduledAgent host\'s control plane) and return its settled outcome plus its end-to-end status. The chain executes the lineage\'s five stages as one job — feed pulls and persists the dataset, enrich derives from the persisted copy, analyze derives from the enriched copy, generate renders from the analyzed copy, and deliver delivers the generated reports to the configured channels — all under ONE run id, so every stage artifact of the run names the same lineage. Each stage also remains individually schedulable and manageable through its own job tools. A stage whose persisted input is missing refuses by name and the chain halts at that stage (its frontier), never fabricating downstream output. Examples: source "yahoo nasdaq100 pipeline" runs the Yahoo Nasdaq-100 chain end-to-end; "sp100 pipeline", "alpaca pipeline", "etrade pipeline", "public pipeline" run those chains. Requires the chat turn\'s acting identity.',
  access: "write",
  execution: "supraflo",
  schema: runPipelineChainSchema,
  run: runPipelineChainRun,
});

export const getPipelineChainStatusOperation = jobService({
  operation: "get_pipeline_chain_status",
  description:
    "Report one feedsrc chain's end-to-end status — the answer to \"where is the feedsrc chain?\": the chain's run state and last run outcome, EVERY stage's state in the chain's current/last run (feed, enrich, analyze, generate, deliver, with unit counts and errors), the FRONTIER (the stage the chain stopped advancing at — the failed, stopped, or in-flight stage; null when the last chain run completed), each stage job's own latest run state (the stage jobs also advance independently through their own schedules), and the next scheduled chain run. A chain that has never run reports the honest never-run state with frontier \"feed\". This is the same status the Data Providers UX surface renders. Requires the chat turn's acting identity.",
  access: "read",
  execution: "sync",
  schema: getPipelineChainStatusSchema,
  run: getPipelineChainStatusRun,
});

export const listPipelineChainsOperation = jobService({
  operation: "list_pipeline_chains",
  description:
    "List every feedsrc chain (Yahoo Nasdaq-100, Yahoo S&P 100, Alpaca, E*TRADE, Public) with its end-to-end status: chain run state, per-stage states, the current frontier, each stage job's own latest run state, and the next scheduled chain run. Requires the chat turn's acting identity.",
  access: "read",
  execution: "sync",
  schema: listPipelineChainsSchema,
  run: listPipelineChainsRun,
});

export const managePipelineChainOperation = jobService({
  operation: "manage_pipeline_chain",
  description:
    "Apply one management operation to a feedsrc chain through the pipeline control plane: pause (stop the chain's run at the next stage boundary, resumable), resume (continue the chain from the persisted checkpoint — completed stages are read back from their hand-offs, never re-executed), cancel (terminal for the chain's run), retry (re-run as a new run), or the per-stage operations stage_pause / stage_resume / stage_cancel, which stop, resume, or cancel ONE stage inside the chain's run (the stage parameter names it: feed, enrich, analyze, generate, or deliver) — a stage can be paused or cancelled without dismantling the chain, and a cancelled stage's downstream never proceeds. The control plane's own refusals (for example, pausing a chain that is not running, or resuming a stage that is not the stopped one) are returned as errors, never as success. Requires the chat turn's acting identity.",
  access: "write",
  execution: "sync",
  schema: managePipelineChainSchema,
  run: managePipelineChainRun,
});

/** The 36 JOB service entries, in catalogue order. */
const SUPRAFLO_JOB_SERVICES: FloJobService[] = [
  getAsyncJobOperation,
  resolveIdOperation,
  listAsyncJobsOperation,
  getJobStatusOperation,
  getJobStageStatusOperation,
  stockCopilotStageControlOperation,
  stockCopilotJobControlOperation,
  setJobExecutionModeOperation,
  listScheduledGoalsOperation,
  triggerScheduledGoalOperation,
  runFeedJobOperation,
  getFeedJobStatusOperation,
  listFeedJobsOperation,
  manageFeedJobOperation,
  getFeedJobScheduleOperation,
  setFeedJobScheduleOperation,
  runEnrichJobOperation,
  getEnrichJobStatusOperation,
  listEnrichJobsOperation,
  manageEnrichJobOperation,
  runAnalyzeJobOperation,
  getAnalyzeJobStatusOperation,
  listAnalyzeJobsOperation,
  manageAnalyzeJobOperation,
  runGenerateJobOperation,
  getGenerateJobStatusOperation,
  listGenerateJobsOperation,
  manageGenerateJobOperation,
  runDeliverJobOperation,
  getDeliverJobStatusOperation,
  listDeliverJobsOperation,
  manageDeliverJobOperation,
  runPipelineChainOperation,
  getPipelineChainStatusOperation,
  listPipelineChainsOperation,
  managePipelineChainOperation,
];

function define(descriptor: FloJobService): AnyOperationDeclaration {
  return defineOperation({
    capability: "supraflo",
    slug: SUPRAFLO_SLUG,
    operation: descriptor.operation,
    method: descriptor.access === "read" ? "get" : "post",
    path: "/api/v2/flo/" + floApiNameFor(descriptor.operation),
    description: descriptor.description,
    schema: {
      input: { body: descriptor.schema },
      output: floOutputSchema,
    },
    permission: {
      scope: descriptor.access === "read" ? "mcp:read" : "mcp:write",
      mode: "session",
      hitl: "none",
    },
    service: {
      name: `supraFloJobService.${descriptor.operation}`,
      execute: async (
        input: Record<string, unknown>,
        context: McpToolContext,
      ): Promise<FloOutput> => {
        const parsed = descriptor.schema.parse(input ?? {});
        const data = await descriptor.run(parsed as never, context);
        return {
          operation: descriptor.operation,
          apiName: floApiNameFor(descriptor.operation),
          mcpName: floMcpNameFor(descriptor.operation),
          data,
        };
      },
    },
    execution: descriptor.execution,
    audit: { event: `supraflo.${descriptor.operation}` },
    // No limits override: the gateway default applies (config-owned).
    source: "supraflo/operations.ts:SUPRAFLO_OPERATIONS",
  }) as AnyOperationDeclaration;
}

/**
 * Async-jobs catalogue (#8141): the former hand route
 * src/api/v2/routes/suprafloRoutes.ts (GET /api/v2/flo/async-jobs)
 * and hand MCP tool flo_async_jobs_catalogue are now this one
 * generated operation. Served REST path and catalogue body are
 * preserved exactly; MCP name is the generated
 * mcp_flo_async_jobs_catalogue. Generate-not-delete: the service
 * (supraFloAsyncJobsCatalogue) and its one zod schema are reused.
 */
export const asyncJobsCatalogueOperation = defineOperation({
  capability: "supraflo",
  slug: SUPRAFLO_SLUG,
  operation: "async_jobs_catalogue",
  method: "get",
  path: "/api/v2/flo/async-jobs",
  description:
    "SupraFlo async-jobs catalogue (estate operations, API + MCP surfaces).",
  schema: {
    input: { query: z.object({}) },
    output: SupraFloAsyncJobsCatalogueSchema,
  },
  permission: { scope: "mcp:read", mode: "session", hitl: "none" },
  service: {
    name: "supraFloJobService.async_jobs_catalogue",
    execute: async () => supraFloAsyncJobsCatalogue(),
  },
  execution: "sync",
  audit: { event: "supraflo.async_jobs_catalogue" },
  source: "supraflo/operations.ts:SUPRAFLO_OPERATIONS",
}) as AnyOperationDeclaration;

export const SUPRAFLO_OPERATIONS: AnyOperationDeclaration[] = [
  ...SUPRAFLO_JOB_SERVICES.map(define),
  asyncJobsCatalogueOperation,
];

/** Look up a definition by its canonical served MCP name. */
export function floOperationByMcpName(name: string): AnyOperationDeclaration | undefined {
  return SUPRAFLO_OPERATIONS.find((op) => op.mcpName === name);
}

export function isSupraFloToolName(name: string): boolean {
  return floOperationByMcpName(name) !== undefined;
}

/** SupraReg catalogue projection, derived from the one definition. */
export const SUPRAFLO_CATALOGUE = SUPRAFLO_OPERATIONS.map(operationCatalogueDeclaration);

export const SUPRAFLO_MCP_TOOL_METADATA = operationMcpToolMetadata(SUPRAFLO_OPERATIONS);

/**
 * Execute one JOB operation directly in-process and return the
 * handler's own record unwrapped (the chat/catalogue result
 * shape). The only invocation path for catalogue and chat-turn
 * consumers: no command registry, no MCP job wrapper. Scope
 * authorization is the caller's gate (executeMCPTool /
 * platformTurnTools authorize before dispatch, exactly as for
 * the other generated families).
 */
export async function executeSupraFloTool(
  name: string,
  input: Record<string, unknown>,
  context: McpToolContext,
): Promise<unknown> {
  const operation = floOperationByMcpName(name);
  if (!operation) throw new Error(`Unknown SupraFlo JOB tool: ${name}`);
  const output = (await operation.handler((input ?? {}) as never, context)) as FloOutput;
  return output.data;
}

/**
 * MCP tools generated from the same definitions through the one
 * gateway registrar: SupraSec scope gate, audit and trace once.
 * Static scope declarations name the served tools; registration
 * refuses on any disagreement. No queue port is passed, so
 * "supraflo"-classified run operations execute their handler
 * directly (the handler submits its own job).
 */
export function registerSupraFloMcpTools(
  server: McpServer,
  env: Env,
  caller: OperationCaller,
): void {
  registerMcpOperations(server, env, caller, SUPRAFLO_OPERATIONS);
}

/** REST surface generated by the one Hono gateway registrar. */
export function registerV2SupraFloOperationRoutes(
  app: OpenAPIHono<V2HonoEnv>,
  errorSchema: z.ZodTypeAny,
): void {
  registerApiOperations(app, SUPRAFLO_OPERATIONS, {
    tags: ["supraflo"],
    errorSchema,
    readInput: readGatewayInput,
  });
}
