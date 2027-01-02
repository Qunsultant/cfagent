/**
 * Issue #6836 — screen dispatch through the generic host.
 *
 * The dispatch seam every screen start now passes through:
 * ND admission + ND head run HERE, before dispatch (decisions
 * belong before dispatch), the per-run screener job is
 * defined in the D1 stores, and the command is persisted as
 * a D1 artifact keyed by jobId (claim-check: the workflow
 * payload carries ids only; the generic host's collation
 * tail reads the command back from D1 at run start). The
 * caller then starts JobPipelineWorkflow with the generic
 * payload — or, on an ND refusal, starts nothing: the Failed
 * collation is finalized here and the run's record stands.
 *
 * This module replaces the retired bespoke workflow host's
 * dispatch half (its engine run + collation tail now live in
 * the generic flow, jobPipelineWorkflowFlow.ts).
 */
import type { Env } from "../types";
import { JobPipelineControl } from "../supra/supraflo/core/jobPipelineEngine";
import { createJobPipelineControl } from "../supra/supraflo/core/jobPipelineControlFactory";
import type { JobPipelineDeps } from "../supra/supraflo/core/jobPipelineEngine";
import type { JobPipelineStores   } from "@supra/flo/data/ports/jobPipelinePorts";
import type { ShardJobStore   } from "@supra/flo/data/ports/shardJobPorts";
import {
  resolveScreenerNdGate,
  SCREENER_ND_MODE_SWITCH,
  screenerNdConfigErrorEvent,
} from "../config/screenerModes";
import { createScreenIntentInterpreter } from "./screenIntentInterpreter";
import {
  validateScreenCriteriaArtifact,
  type ScreenIntentInterpreter,
  type ScreenInterpretationAuditRecord,
} from "./screenCriteriaArtifact";
import {
  createJobPipelineWorkflowDeps,
  createScreenCollationTailDeps,
} from "../supra/supraflo/adapters/jobPipelineWorkflow";
import type { ResolvedFeedJobConfig } from "@supra/tap";
import { ensureStableScreenerJob } from "../supra/supraflo/adapters/screenerPipelineJobs";
import { runJobPipelineWorkflowFlow } from "../supra/supraflo/adapters/jobPipelineWorkflowFlow";
import {
  finalizeScreenerCollation,
  projectScreenerAnnounce,
  screenCommandFromArtifact,
  stageTransitionsForShard,
  SCREENER_COLLATION_ARTIFACT_KEY,
  SCREENER_COMMAND_ARTIFACT_KEY,
  SCREENER_ND_REFUSAL_ARTIFACT_KEY,
} from "./screenerCollation";
import {
  workflowIdForJob,
  type ParentScreenReportInput,
  type ParentScreenReportOutcome,
  type ScreenMode,
  type ShardOutcome,
  type WorkflowCollation,
  type WorkflowJobCommand,
} from "../supra/supraflo/ports/workflowPorts";
import { createWorkerAuditFn } from "../server/routes/workerApiDispatch";
import { SHARED_ORCHESTRATOR_INSTANCE } from "@supra/sec/identity/serviceIdentity";
import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";
/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "workflows/screenDispatch",
});

/** Minimal step surface the ND head needs (fakeable in tests). */
export interface ScreenerEngineStep {
  do<T>(name: string, fn: () => Promise<T>): Promise<T>;
}

/** Dependencies the dispatch receives (all injected; no bindings here). */
export interface ScreenerEngineDispatchDeps {
  control: JobPipelineControl;
  stores: JobPipelineStores;
  /** Projection store, or null when unbound (projection skipped, run continues). */
  shardStore: ShardJobStore | null;
  /**
   * Issue #2910 (G3): the parent canonical row — one
   * mas_reports row per parent run (generationId = jobId)
   * carrying the collation summary + child linkage.
   */
  storeParentReport?: (
    input: ParentScreenReportInput,
    userLogin: string,
  ) => Promise<ParentScreenReportOutcome>;
  /** Issue #2530: the ND mode's three deps (consulted only by ND commands). */
  ndModeEnabled?: boolean;
  intentInterpreter?: ScreenIntentInterpreter;
  auditInterpretation?: (record: ScreenInterpretationAuditRecord) => Promise<void>;
  /** Issue #2428 (Agent Mesh S17): step hops for this run (best-effort; tracing degrades, the run does not). */
  traceHop?: (
    command: WorkflowJobCommand,
    event: { kind: "workflow-step" | "projection"; operation: string },
  ) => Promise<void>;
  nowMs: () => number;
}

async function traceDispatchStep(
  deps: ScreenerEngineDispatchDeps,
  command: WorkflowJobCommand,
  operation: string,
): Promise<void> {
  try {
    await deps.traceHop?.(command, { kind: "workflow-step", operation });
  } catch {
    // Tracing degrades; the run does not (the #1743 rule).
  }
}

/**
 * Issue #2530 — the ND head: interpret → validate → audit.
 * All three run at dispatch, before any workflow start; a
 * refused artifact starts ZERO shards (the caller finalizes
 * failed outcomes for every shard, so collation and
 * projection proceed through the one existing tail).
 * Deterministic runs never call this.
 *
 * The step surface is retained so the head's two journaled
 * operations keep their names; at dispatch the step executes
 * immediately (there is no workflow journal yet — the
 * refusal marker artifact + the command artifact are the
 * dispatch's exactly-once guards on retry).
 */
export async function runScreenerNdHead(
  step: ScreenerEngineStep,
  deps: ScreenerEngineDispatchDeps,
  command: WorkflowJobCommand,
): Promise<
  | { ok: true; command: WorkflowJobCommand }
  | { ok: false; reasons: string[] }
> {
  const interpreter = deps.intentInterpreter!;
  const intent = command.screenIntent!;
  const artifact = await step.do("interpret-screen-intent", () =>
    interpreter.interpret({
      intent,
      ...(command.filters ? { baseFilters: command.filters } : {}),
      shardUniverses: command.shards.map((s) => s.universe ?? s.shardId),
    }),
  );
  await traceDispatchStep(deps, command, "interpret-screen-intent");
  // Deterministic validation: a pure function of the
  // interpreted artifact — the same verdict on every retry.
  const verdict = validateScreenCriteriaArtifact(artifact);
  const effectiveFilters = verdict.ok
    ? {
        ...(command.filters ?? {}),
        ...(verdict.filters as unknown as Record<string, unknown>),
      }
    : undefined;
  // Audit: the run does not proceed without it (no audit,
  // no execution). The record carries prompt + raw artifact
  // + verdict either way.
  await step.do("audit-screen-interpretation", async () => {
    await deps.auditInterpretation!({
      jobId: command.jobId,
      userLogin: command.userLogin,
      intent,
      artifact,
      validation: verdict.ok ? { ok: true } : { ok: false, reasons: verdict.reasons },
      ...(effectiveFilters ? { effectiveFilters } : {}),
    });
  });
  await traceDispatchStep(deps, command, "audit-screen-interpretation");
  if (verdict.ok) {
    // The artifact refines the command's filters per field;
    // shards, universe, provider, and deliver never change.
    return { ok: true, command: { ...command, filters: effectiveFilters } };
  }
  return { ok: false, reasons: verdict.reasons };
}

/** The dispatch outcome: ready to start the generic host, or refused with its finalized collation. */
export type ScreenDispatchPreparation =
  | { kind: "ready"; command: WorkflowJobCommand; existing: boolean }
  | { kind: "refused"; collation: WorkflowCollation; existing: boolean };

const immediateStep: ScreenerEngineStep = {
  do: async (_name, fn) => fn(),
};

/**
 * Issue #6836 — prepare one screen dispatch: ND admission,
 * announce, ND head, per-run job definition, command
 * artifact. Throws on ND admission refusal (gate closed, no
 * interpreter, no audit sink — exactly the retired host's
 * boundary refusals, now at the dispatch door). An ND-head
 * refusal finalizes the Failed collation and returns
 * "refused" — the caller starts no workflow.
 *
 * Idempotency: a jobId whose command artifact already exists
 * was already prepared (the artifact carries the ND-merged
 * filters), so preparation returns it without re-running
 * admission, the head, or the announce; a jobId with an ND
 * refusal marker re-finalizes the same refusal without
 * re-interpreting or re-auditing.
 */
export async function prepareScreenDispatch(
  deps: ScreenerEngineDispatchDeps,
  command: WorkflowJobCommand,
): Promise<ScreenDispatchPreparation> {
  // Shard-role commands no longer exist: nothing creates
  // child workflows anymore. A shard command reaching the
  // dispatch refuses by name instead of fanning out.
  if (command.role === "shard") {
    throw new Error(
      "SCREENER_SHARD_ROLE_RETIRED: shard-role screen commands are retired with the bespoke flow (issue #4192) — the engine dispatches the parent command's shards as job units, never as child workflows.",
    );
  }
  const screenMode: ScreenMode = command.screenMode ?? "deterministic";
  const startedAtMs = deps.nowMs();

  // Already prepared: the persisted command is the dispatch's
  // record (its filters are the ND-merged set).
  const existingCommand = await screenCommandFromArtifact(deps.stores, command.jobId);
  if (existingCommand) {
    return { kind: "ready", command: existingCommand, existing: true };
  }

  // Issue #2530: ND admission is checked HERE, at the
  // dispatch door, before anything is announced or started:
  // gate closed, no interpreter, or no audit sink each
  // refuse the run — a direct dispatch cannot bypass the
  // flag, invent criteria, or run unaudited.
  if (screenMode === "non-deterministic") {
    if (deps.ndModeEnabled !== true) {
      throw new Error(
        "Non-deterministic screen run refused: the SCREENER_ND_MODE gate is closed in this environment (issue #2530: the mode ships flag-OFF; seams and direct starts alike are refused while it is off).",
      );
    }
    if (!deps.intentInterpreter) {
      throw new Error(
        "Non-deterministic screen run refused: no screen-intent interpreter is configured for this workflow (issue #2530: without a model seam the run fails closed — it never falls back to a deterministic execution the caller did not ask for).",
      );
    }
    if (!deps.auditInterpretation) {
      throw new Error(
        "Non-deterministic screen run refused: no interpretation audit sink is configured for this workflow (issue #2530: no audit, no execution).",
      );
    }
    if (typeof command.screenIntent !== "string" || command.screenIntent.trim().length === 0) {
      throw new Error(
        "Non-deterministic screen run refused: the command carries no screenIntent (issue #2530: assertWorkflowJobCommand normally guarantees one).",
      );
    }
  }

  // Announce: the parent row exists from the start, so
  // jobs/history shows progress while the run executes.
  await projectScreenerAnnounce(
    { shardStore: deps.shardStore, nowMs: deps.nowMs },
    command,
    screenMode,
  );
  await traceDispatchStep(deps, command, "announce");

  // Issue #2530 — the ND head: interpret → validate → audit.
  // A refused artifact starts ZERO shards. Every shard is a
  // failed outcome carrying the refusal reasons, so the
  // run's record is a Failed collation — a business refusal,
  // not an infra error.
  let runCommand = command;
  if (screenMode === "non-deterministic") {
    const priorRefusal = await deps.stores.artifacts.getArtifact(
      command.jobId,
      SCREENER_ND_REFUSAL_ARTIFACT_KEY,
    );
    const priorReasons =
      priorRefusal &&
      typeof priorRefusal === "object" &&
      Array.isArray((priorRefusal as { reasons?: unknown }).reasons)
        ? ((priorRefusal as { reasons: string[] }).reasons)
        : null;
    const head = priorReasons
      ? { ok: false as const, reasons: priorReasons }
      : await runScreenerNdHead(immediateStep, deps, command);
    if (!head.ok) {
      if (!priorReasons) {
        await deps.stores.artifacts.putArtifact(
          command.jobId,
          SCREENER_ND_REFUSAL_ARTIFACT_KEY,
          { reasons: head.reasons },
        );
      }
      const outcomes: ShardOutcome[] = command.shards.map((shard) => ({
        shardId: shard.shardId,
        status: "failed",
        error: `Non-deterministic screen refused before execution: ${head.reasons.join("; ")}`,
      }));
      const collation = await finalizeScreenerCollation(
        {
          shardStore: deps.shardStore,
          storeParentReport: deps.storeParentReport,
          nowMs: deps.nowMs,
          ...(deps.traceHop ? { traceHop: deps.traceHop } : {}),
        },
        {
          command,
          outcomes,
          lifecycleTransitions: [
            { lifecycle: "Idle", atMs: startedAtMs },
            { lifecycle: "Running", atMs: startedAtMs },
          ],
          stageTransitions: outcomes.flatMap((o) => stageTransitionsForShard(o, startedAtMs)),
          screenMode,
          startedAtMs,
        },
      );
      return { kind: "refused", collation, existing: priorReasons !== null };
    }
    runCommand = head.command;
  }

  // Issue #7146 — the engine job is the seeded stable definition
  // (`screener` / `goalScreen`, migration 0007), so the dispatch
  // defines nothing: the FKs depend on the seed, never on a
  // dispatch-time per-run definition save. The command is
  // persisted claim-check style (the generic host reads it back
  // from D1 at run start) and its job id stays the run identity
  // (the chain id / idempotency key); the workflow resolves the
  // stable definition id and the run's inputs from it.
  await deps.stores.artifacts.putArtifact(
    runCommand.jobId,
    SCREENER_COMMAND_ARTIFACT_KEY,
    runCommand,
  );
  return { kind: "ready", command: runCommand, existing: false };
}

/**
 * Issue #6836 — run one screen through the generic host in
 * process: prepare the dispatch, then drive the generic
 * flow (announce + engine run + collation tail) and return
 * the composed collation. The in-memory adapter and the
 * cutover suites drive screens through this composition —
 * the same prepare + flow the production start seam and
 * JobPipelineWorkflow run, never a test-only parallel host.
 */
export async function runScreenOnGenericHost(
  step: ScreenerEngineStep & {
    do<T>(name: string, fn: () => Promise<T>): Promise<T>;
  },
  deps: ScreenerEngineDispatchDeps,
  flowDeps: JobPipelineDeps,
  command: WorkflowJobCommand,
): Promise<WorkflowCollation> {
  const prepared = await prepareScreenDispatch(deps, command);
  if (prepared.kind === "refused") return prepared.collation;
  // Issue #7146 — the generic host defines the STABLE screener
  // definition (the seeded spec id) from the command before the
  // flow runs: the flow dispatches a screen run under the stable
  // id, and the in-memory stores carry no seed. This is the
  // generic host's fixture setup (the host is the test /
  // in-memory path — no production caller); it is not the seed,
  // and the production dispatch path never calls it.
  await ensureStableScreenerJob(deps.control, deps.stores, prepared.command);
  const outcome = await runJobPipelineWorkflowFlow(
    flowDeps,
    {
      ...step,
      // Issue #5781 — configured-step adapter over the 2-arg step:
      // one platform attempt, config carried for the callback.
      do: async <T,>(name: string, configOrFn: unknown, maybeFn?: (ctx: never) => Promise<T>): Promise<T> =>
        typeof configOrFn === "function"
          ? step.do(name, configOrFn as () => Promise<T>)
          : step.do(name, () =>
              (maybeFn as (ctx: never) => Promise<T>)({
                step: { name, count: 1 },
                attempt: 1,
                config: configOrFn,
              } as never),
            ),
    },
    {
      jobId: prepared.command.jobId,
      trigger: prepared.command.trigger,
      userLogin: prepared.command.userLogin,
      ...(prepared.command.scheduleId
        ? { scheduleId: prepared.command.scheduleId }
        : {}),
    },
    {
      screenTail: {
        shardStore: deps.shardStore,
        ...(deps.storeParentReport
          ? { storeParentReport: deps.storeParentReport }
          : {}),
        nowMs: deps.nowMs,
        ...(deps.traceHop ? { traceHop: deps.traceHop } : {}),
      },
    },
  );
  const collation = await flowDeps.stores.artifacts.getArtifact(
    outcome.runId,
    SCREENER_COLLATION_ARTIFACT_KEY,
  );
  if (!collation || typeof collation !== "object") {
    throw new Error(
      `Screen run ${prepared.command.jobId} settled without a collation artifact (run ${outcome.runId}) — the generic flow tail did not record its collation.`,
    );
  }
  return collation as WorkflowCollation;
}

/** The workflow instance id a refused dispatch reports (no instance exists; the id derivation is unchanged). */
export function refusedDispatchWorkflowId(jobId: string): string {
  return workflowIdForJob(jobId);
}

/**
 * Build the dispatch deps from the worker environment: the
 * D1 control/stores through the ONE workflow-residency
 * construction (createJobPipelineWorkflowDeps), the shared
 * collation tail deps, and the ND mode's three deps (gate
 * from env, the gateway-backed interpreter, the mas_events
 * audit sink on the shared orchestrator — consulted only by
 * ND commands at this dispatch door; the R2-started run
 * itself never crosses to a Durable Object).
 */
export function screenDispatchDepsForEnv(
  env: Env,
  userLogin: string,
  // #6799 — the resolved feed-job config, when the caller resolved
  // it (one read path: env > D1 row > file default). Omitted ⇒
  // env knobs + file defaults, exactly as before.
  feedJobConfig?: ResolvedFeedJobConfig,
): ScreenerEngineDispatchDeps {
  const engineDeps = createJobPipelineWorkflowDeps(env, {
    userLogin,
    ...(feedJobConfig ? { feedJobConfig } : {}),
  });
  const control = createJobPipelineControl(engineDeps, { env });
  const tail = createScreenCollationTailDeps(env);
  return {
    control,
    stores: engineDeps.stores,
    shardStore: tail.shardStore,
    storeParentReport: tail.storeParentReport,
    nowMs: tail.nowMs,
    ...(tail.traceHop ? { traceHop: tail.traceHop } : {}),
    ndModeEnabled: (() => {
      const gate = resolveScreenerNdGate(
        (env as unknown as Record<string, unknown> | undefined)?.[SCREENER_ND_MODE_SWITCH],
      );
      if (gate.invalid) {
        structuredLog.warn("screenDispatch.nd_mode_invalid_value", {
          message: `[screen-dispatch] ${screenerNdConfigErrorEvent()}: SCREENER_ND_MODE value ${JSON.stringify(gate.raw)} is not "on"/"off" — failing closed to off.`,
          rawValue: gate.raw,
        });
      }
      return gate.enabled;
    })(),
    intentInterpreter: createScreenIntentInterpreter(env),
    ...(env.AGENT_DB
      ? {
          auditInterpretation: async (record: ScreenInterpretationAuditRecord) => {
            const audit = createWorkerAuditFn(env, SHARED_ORCHESTRATOR_INSTANCE);
            await audit("screener.interpretation", "orchestrator", {
              jobId: record.jobId,
              userLogin: record.userLogin,
              mode: "non-deterministic",
              intent: record.intent,
              artifact: record.artifact ?? null,
              validation: record.validation,
              ...(record.effectiveFilters
                ? { effectiveFilters: record.effectiveFilters }
                : {}),
            });
          },
        }
      : {}),
  };
}
