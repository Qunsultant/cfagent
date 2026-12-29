/**
 * SupraFlo async-job + scheduled-goal operation services (#7793),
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
 * operations read the unified_schedules scheduled-goal catalogue and
 * trigger a tick that submits jobs — job submission is SupraFlo's
 * verb, and no tik operation is duplicated here. Likewise the
 * feed schedule operations (pipelineJobs.ts) configure a job's stored
 * schedule, not a tik schedule record.
 */
import { BusinessError } from "../../../../outcomes/outcomeAspects";
import { z } from "zod";
import type { FloJobCaller } from "./types";
import { createD1RunRegistryPorts } from "../../../../data/createRunRegistryPorts";
import { resolveAgentDbBinding } from "../../../../data/d1RetentionAdapters";
import { toIdResolution } from "../../../../services/idResolution";
import {
  JOB_LIST_ENVELOPE_SWITCH,
  applyJobListEnvelope,
  jobsConfigErrorEvent,
  levelsForJobListEnvelope,
  resolveJobListEnvelope,
  type JobListEnvelope,
} from "../asyncJobModes";
import { listScheduledGoalsViaGateway, triggerScheduledGoalViaGateway } from "@supra/tik";
import { recordTraceHopBestEffort } from "../../../../data/createMeshTracePorts";
import { childContextOfTraceparent } from "../../../../observability/meshTrace";
import { createStructuredLogger } from "../../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../../observability/createObservabilityPorts";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "supra/supraflo/core/jobOperations/asyncJobs",
});

/** #1724 envelope resolution, moved with list_async_jobs. */
function resolveJobListEnvelopeForTool(
  ctx: FloJobCaller,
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

/** #2428 mesh-trace hop, moved with the scheduled-goal operations. */
async function recordDoorHop(
  ctx: FloJobCaller,
  commandName: string,
  targetClass: string,
): Promise<void> {
  const child = childContextOfTraceparent(ctx.traceparent?.());
  if (!child) return;
  await recordTraceHopBestEffort(ctx.env, {
    traceId: child.traceId,
    spanId: child.spanId,
    parentSpanId: child.parentSpanId,
    kind: "door",
    operation: commandName,
    timestampMs: Date.now(),
    caller: ctx.actingLogin?.() ?? undefined,
    agent: targetClass,
  });
}

export const getAsyncJobSchema = z.object({
  jobId: z
    .string()
    .refine(
      (v) => {
        const body = v.startsWith("job:") ? v.slice("job:".length) : v;
        return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body);
      },
      { message: "jobId must be a UUID or a job:<uuid> id" },
    )
    .describe("Async job ID returned when work was submitted"),
});

export const getAsyncJobRun = async (input: { jobId: string }, ctx: FloJobCaller) => {
  // Chat-turn carrier when supplied; otherwise the owner-scoped
  // D1 read the /mcp worker handler used (dynamic import: the
  // service composes over this home, a static import cycles).
  const actingLogin = ctx.actingLogin?.();
  const getJob =
    ctx.getJob ??
    (async (jobId: string) => {
      if (!actingLogin || !(ctx.env as { AGENT_DB?: unknown })?.AGENT_DB) return undefined;
      const { getSupraFloMcpJob } = await import("../../index");
      return getSupraFloMcpJob(ctx.env, { jobId, ownerLogin: actingLogin });
    });
  const job = await Promise.resolve(getJob(input.jobId));
  if (!job) throw new BusinessError("Async job not found.");
  return job;
};

export const resolveIdSchema = z.object({
  id: z
    .string()
    .min(1, "id must not be empty")
    .describe(
      "Run, alias, or derived id to resolve (e.g. run:<time>-<counter>, a legacy screener:<timestamp> id, or stage:<runBody>:<stage>:<unit>)",
    ),
});

export const resolveIdRun = async (input: { id: string }, ctx: FloJobCaller) => {
  // #7530 DO-exit (current main): run registry D1 only,
  // fail-closed unbound — no storage carrier read.
  const db = resolveAgentDbBinding(ctx.env as { AGENT_DB?: unknown } | undefined);
  if (!db) {
    throw new BusinessError(
      "Run registry is unavailable in this MCP context (AGENT_DB unbound, #7530).",
    );
  }
  const resolve = createD1RunRegistryPorts(db).resolve;
  return toIdResolution(input.id, await resolve.resolveId(input.id));
};

export const listAsyncJobsSchema = z.object({
  envelope: z.string().optional().describe("JOB_LIST_ENVELOPE run override"),
});

export const listAsyncJobsRun = async (input: { envelope?: string }, ctx: FloJobCaller) => {
  const actingLogin = ctx.actingLogin?.();
  const listJobs =
    ctx.listJobs ??
    (async () => {
      if (!actingLogin || !(ctx.env as { AGENT_DB?: unknown })?.AGENT_DB) {
        throw new BusinessError("Async job listing is unavailable in this MCP context.");
      }
      const { listSupraFloMcpJobs } = await import("../../index");
      const rows = await listSupraFloMcpJobs(ctx.env, {
        ownerLogin: actingLogin,
      });
      return rows.map(({ result: _result, ...rest }) => rest);
    });
  const jobs = await Promise.resolve(listJobs());
  const mode = resolveJobListEnvelopeForTool(ctx, input.envelope, "count");
  return applyJobListEnvelope(jobs, mode);
};

export const listScheduledGoalsSchema = z.object({
  goalId: z.string().min(1).optional().describe("Optional goal id to inspect"),
});

export const listScheduledGoalsRun = async (input: { goalId?: string }, ctx: FloJobCaller) => {
  const actingLogin = ctx.actingLogin?.();
  await recordDoorHop(ctx, "list_scheduled_goals", "D1GoalService");
  const result = await listScheduledGoalsViaGateway(ctx.env, actingLogin, input.goalId);
  ctx.audit("list_scheduled_goals", "mcp", {
    actingLogin: actingLogin ?? null,
    goalId: input.goalId ?? null,
    count: result.goals.length,
  });
  return result;
};

export const triggerScheduledGoalSchema = z.object({
  goalId: z.string().min(1).describe("The scheduled goal id"),
});

export const triggerScheduledGoalRun = async (input: { goalId: string }, ctx: FloJobCaller) => {
  const actingLogin = ctx.actingLogin?.();
  await recordDoorHop(ctx, "trigger_scheduled_goal", "ScheduledAgent");
  const result = await triggerScheduledGoalViaGateway(ctx.env, actingLogin, input.goalId);
  ctx.audit("trigger_scheduled_goal", "mcp", {
    actingLogin: actingLogin ?? null,
    goalId: input.goalId,
    jobsCreated: result.tick.jobsCreated,
    jobsSkipped: result.tick.jobsSkipped,
    errors: result.tick.errors.length,
  });
  return result;
};
