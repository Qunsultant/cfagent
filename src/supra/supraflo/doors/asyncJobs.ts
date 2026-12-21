/**
 * SupraFlo async-job + scheduled-goal door operations (#7793),
 * moved from the retired PlatformCommandRegistry commands
 * (GetAsyncJob/ListAsyncJobs/ResolveId in mcps/openaimp/commands.ts,
 * ListScheduledGoals/TriggerScheduledGoal in meshDoorCommands.ts).
 * Descriptions, schemas, audits and refusals are the commands'
 * verbatim; only the registration changed — direct from this
 * home, never through the command registry or the SupraFlo MCP
 * job wrapper.
 *
 * Scheduled goals stay on the flo slug, not tik: SupraTik's
 * goal_list/goal_run_now operate the tik_goals store, while these
 * doors read the unified_schedules scheduled-goal catalogue and
 * trigger a tick that submits jobs — job submission is SupraFlo's
 * verb, and no tik operation is duplicated here. Likewise the
 * feed schedule doors (pipelineJobs.ts) configure a job's stored
 * schedule, not a tik schedule record.
 */
import { BusinessError } from "../../../outcomes/outcomeAspects";
import { z } from "zod";
import { defineFloOperation, type FloDoorContext } from "./operation";
import { createRunRegistryPorts } from "../../../data/createRunRegistryPorts";
import type { RunRegistrySqlExecutor } from "../../../data/runRegistryPorts";
import { toIdResolution } from "../../../services/idResolution";
import {
  JOB_LIST_ENVELOPE_SWITCH,
  applyJobListEnvelope,
  jobsConfigErrorEvent,
  levelsForJobListEnvelope,
  resolveJobListEnvelope,
  type JobListEnvelope,
} from "../../../config/asyncJobModes";
import {
  listScheduledGoalsViaDoor,
  triggerScheduledGoalViaDoor,
} from "../../../agents/orchestrator/meshDoors";
import { recordTraceHopBestEffort } from "../../../data/createMeshTracePorts";
import { childContextOfTraceparent } from "../../../observability/meshTrace";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "supra/supraflo/doors/asyncJobs",
});

/** #1724 envelope resolution, moved with list_async_jobs. */
function resolveJobListEnvelopeForTool(
  ctx: FloDoorContext,
  run: unknown,
  legacy: JobListEnvelope,
): JobListEnvelope {
  const resolved = resolveJobListEnvelope(
    levelsForJobListEnvelope(
      ctx.scopedJobListModes,
      run,
      (ctx.env as unknown as Record<string, unknown> | undefined)?.[JOB_LIST_ENVELOPE_SWITCH],
    ),
    legacy,
  );
  if (resolved.invalid) {
    structuredLog.error(jobsConfigErrorEvent(), {
      message: `[jobs] invalid ${JOB_LIST_ENVELOPE_SWITCH} value ${JSON.stringify(resolved.raw)} — failing closed to "${legacy}"`,
      switch: JOB_LIST_ENVELOPE_SWITCH,
      raw: resolved.raw ?? null,
      resolved: legacy,
    });
    ctx.audit(jobsConfigErrorEvent(), "orchestrator", {
      setting: JOB_LIST_ENVELOPE_SWITCH,
      value: resolved.raw ?? "",
      resolved: legacy,
    });
  }
  return resolved.mode;
}

/** #2428 mesh-trace hop, moved with the scheduled-goal doors. */
async function recordDoorHop(
  ctx: FloDoorContext,
  commandName: string,
  targetClass: string,
): Promise<void> {
  const child = childContextOfTraceparent(ctx.traceparent);
  if (!child) return;
  await recordTraceHopBestEffort(ctx.env, {
    traceId: child.traceId,
    spanId: child.spanId,
    parentSpanId: child.parentSpanId,
    kind: "door",
    operation: commandName,
    timestampMs: Date.now(),
    caller: ctx.actingLogin ?? undefined,
    agent: targetClass,
  });
}

export const getAsyncJobOperation = defineFloOperation({
  operation: "get_async_job",
  description: "Get status and completed result for an asynchronous platform job by its job ID.",
  scope: "read",
  inputSchema: z.object({
    jobId: z
      .string()
      .refine(
        (v) => {
          const body = v.startsWith("job:") ? v.slice("job:".length) : v;
          return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body);
        },
        { message: "jobId must be a UUID or a job:<uuid> id" },
      ).describe("Async job ID returned when work was submitted"),
  }),
  handler: async (input: { jobId: string }, ctx: FloDoorContext) => {
    // Chat-turn carrier when supplied; otherwise the owner-scoped
    // D1 read the /mcp worker handler used (dynamic import: the
    // service composes over this home, a static import cycles).
    const getJob = ctx.getJob ?? (async (jobId: string) => {
      if (!ctx.actingLogin || !(ctx.env as { AGENT_DB?: unknown })?.AGENT_DB) return undefined;
      const { getSupraFloMcpJob } = await import("../../../services/supraFloJobs");
      return getSupraFloMcpJob(ctx.env, { jobId, ownerLogin: ctx.actingLogin });
    });
    const job = await Promise.resolve(getJob(input.jobId));
    if (!job) throw new BusinessError("Async job not found.");
    return job;
  },
});

export const resolveIdOperation = defineFloOperation({
  operation: "resolve_id",
  description: "Resolve any run, alias, or derived id to its canonical run via the mas_runs registry. Read-only; never mints.",
  scope: "read",
  inputSchema: z.object({
    id: z.string().min(1, "id must not be empty").describe("Run, alias, or derived id to resolve (e.g. run:<time>-<counter>, a legacy screener:<timestamp> id, or stage:<runBody>:<stage>:<unit>)"),
  }),
  handler: async (input: { id: string }, ctx: FloDoorContext) => {
    const sql = (ctx.storage as { sql?: unknown } | undefined)?.sql;
    if (sql) {
      const resolve = createRunRegistryPorts(sql as RunRegistrySqlExecutor).resolve;
      return toIdResolution(input.id, resolve.resolveId(input.id));
    }
    // No turn storage carrier (v2 MCP/API doors): the same
    // mas_runs resolution over D1, same shared shape.
    if (!(ctx.env as { AGENT_DB?: unknown })?.AGENT_DB) {
      throw new BusinessError("Run registry is unavailable in this MCP context.");
    }
    const { lookupSupraFloId } = await import("../../../services/supraFloJobs");
    return (await lookupSupraFloId({ env: ctx.env, id: input.id })).resolution;
  },
});

export const listAsyncJobsOperation = defineFloOperation({
  operation: "list_async_jobs",
  description: "List recent asynchronous jobs and their status for this session.",
  scope: "read",
  inputSchema: z.object({
    envelope: z.string().optional().describe("JOB_LIST_ENVELOPE run override"),
  }),
  handler: async (input: { envelope?: string }, ctx: FloDoorContext) => {
    const listJobs = ctx.listJobs ?? (async () => {
      if (!ctx.actingLogin || !(ctx.env as { AGENT_DB?: unknown })?.AGENT_DB) {
        throw new BusinessError("Async job listing is unavailable in this MCP context.");
      }
      const { listSupraFloMcpJobs } = await import("../../../services/supraFloJobs");
      const rows = await listSupraFloMcpJobs(ctx.env, { ownerLogin: ctx.actingLogin });
      return rows.map(({ result: _result, ...rest }) => rest);
    });
    const jobs = await Promise.resolve(listJobs());
    const mode = resolveJobListEnvelopeForTool(ctx, input.envelope, "count");
    return applyJobListEnvelope(jobs, mode);
  },
});

export const listScheduledGoalsOperation = defineFloOperation({
  operation: "list_scheduled_goals",
  description: "List the scheduled-goal catalogue from the D1 goal service (the catalogue lives in `unified_schedules`, `kind='goal'` rows), or inspect one goal when goalId is given. Read-only. Requires the chat turn's acting identity; the catalogue is the shared operator catalogue the schedule routes expose to any signed-in user.",
  scope: "read",
  inputSchema: z.object({
    goalId: z.string().min(1).optional().describe("Optional goal id to inspect"),
  }),
  handler: async (input: { goalId?: string }, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    await recordDoorHop(ctx, "list_scheduled_goals", "D1GoalService");
    const result = await listScheduledGoalsViaDoor(ctx.env, actingLogin, input.goalId);
    ctx.audit("list_scheduled_goals", "mcp", {
      actingLogin: actingLogin ?? null,
      goalId: input.goalId ?? null,
      count: result.goals.length,
    });
    return result;
  },
});

export const triggerScheduledGoalOperation = defineFloOperation({
  operation: "trigger_scheduled_goal",
  description: "Trigger one scheduled goal now through the ScheduledAgent door. Returns the agent's real tick outcome (jobs created/skipped, errors) — a budget-denied firing is reported in the tick, never as success. Requires the chat turn's acting identity.",
  scope: "write",
  executionMode: "supraflo",
  inputSchema: z.object({
    goalId: z.string().min(1).describe("The scheduled goal id"),
  }),
  handler: async (input: { goalId: string }, ctx: FloDoorContext) => {
    const actingLogin = ctx.actingLogin;
    await recordDoorHop(ctx, "trigger_scheduled_goal", "ScheduledAgent");
    const result = await triggerScheduledGoalViaDoor(ctx.env, actingLogin, input.goalId);
    ctx.audit("trigger_scheduled_goal", "mcp", {
      actingLogin: actingLogin ?? null,
      goalId: input.goalId,
      jobsCreated: result.tick.jobsCreated,
      jobsSkipped: result.tick.jobsSkipped,
      errors: result.tick.errors.length,
    });
    return result;
  },
});
