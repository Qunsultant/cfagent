/**
 * Issue #3534 (Pipeline J1) — the platform step library: the
 * named step handlers a job's CONFIGURATION references. A job is
 * defined by configuration alone; the steps it names are platform
 * code (the built-ins here, and the stage steps J2–J6 register
 * for feed/enrich/analyze/generate/deliver). An unknown step name
 * at dispatch is a named refusal (`job_step_unknown`) — the
 * engine never guesses.
 *
 * Step contract: a step receives the previous step's output (the
 * persisted hand-off, read back from the artifact store unless
 * the job configured in-memory processing), its configured
 * params, and its item/shard coordinates under the online and
 * sharded modes. It returns the output the next step consumes.
 * Steps are idempotent at their boundaries: a resume may
 * re-invoke a step whose segment was in flight at checkpoint
 * time, and the persisted artifact is simply rewritten.
 */
import { JobPipelineError } from "../supra/supraflo/config/jobPipelineConfig";
import {
  resolveStepExecutionConfig,
  type StepExecutionConfig,
} from "../supra/supraflo/config/stepExecutionPolicy";
import type {
  JobRunKind,
  JobRunTrigger,
} from "../data/jobRunRecordPorts";
import type { StageUnitRefs } from "../supra/supraflo/ports/stageRunnerPorts";

export interface JobStepContext {
  jobId: string;
  runId: string;
  /**
   * Issue #7146 — the run's chain identity: the dispatch's
   * asyncJobId when it supplied one (the run-scoped chain id a
   * screen run is keyed by), else the jobId. The definition id
   * is `jobId`; the chain id is what the run's command,
   * delivery, and collation are keyed by. A step that needs the
   * run identity (not the definition) reads this, never
   * `jobId`: after the seed fix a screen run's `jobId` is the
   * seeded stable definition (`screener` / `goalScreen`) while
   * the chain id stays the per-run identity.
   */
  chainId: string;
  /** Child-index path of the executing node ("" = root). */
  nodePath: string;
  kind: string;
  stepIndex: number;
  /** Online pacing: the item being processed and its index. Null under batch pacing. */
  item: unknown;
  itemIndex: number | null;
  /** Batch pacing: the full configured item list. Empty under online pacing. */
  items: readonly unknown[];
  /** Sharded shape: the shard key this execution unit owns. Null under monolith. */
  shardKey: string | null;
  params: Record<string, unknown>;
  /** The previous step's output (the hand-off), or the node's input artifact. */
  input: unknown;
  /**
   * Issue #6558 — the unit's stage-deadline abort signal, threaded
   * by the engine (`withUnitDeadline` aborts it when the deadline
   * fires, with the timeout error as its reason). A step that
   * fetches with it (or checks it) stops when the deadline fires
   * instead of running on after the unit is timed_out; a step
   * that ignores it is unaffected. Unset → the step runs outside
   * any deadline (wait steps, which bypass the stage deadline by
   * design, and async units submitted without a signal).
   */
  signal?: AbortSignal;
  now: string;
  /** Issue #4767 — the dispatch trigger of the run this step executes in, threaded by the engine. */
  trigger: JobRunTrigger;
  /**
   * Issue #4767 — the run kind of the run this step executes in
   * (original / re-run / resume / replay), threaded by the engine
   * alongside the trigger. Named `runKind`, not `kind`: `kind` is
   * already the NODE kind (e.g. "feed") on this context.
   */
  runKind: JobRunKind;
  /**
   * Issue #5781 — the platform attempt (1-indexed count of platform
   * executions of this step). One meaning platform-wide: on workflow
   * residency it is the platform's own attempt; elsewhere the
   * engine's recorded unit attempt. Consumers may branch on it
   * (attempt-aware fallback) without residency-specific meaning.
   */
  attempt: number;
  /** Issue #5781 — the step's declared name and its position count within the node. */
  stepName: string;
  stepCount: number;
  /** Issue #5781 — the step's resolved execution config (SupraSet policy via the one resolver). */
  config: StepExecutionConfig;
}

export interface JobStepResult {
  output?: unknown;
  descriptor?: string;
  /**
   * Issue #6763 — the counts this step recorded for its work (rows
   * requested/received, ranked/screened-out/output rows). The engine
   * merges them across the unit's steps onto the unit's checkpoint
   * entry, so a stage's counts live in its stage record, not only in
   * a report body.
   */
  counts?: Record<string, number>;
  /**
   * Issue #6763 — minted refs to the durable objects this step produced
   * (captures, artifacts, the persisted report and its R2 keys). The
   * engine merges them onto the unit's checkpoint entry alongside its
   * own artifact keys.
   */
  refs?: StageUnitRefs;
}

export type JobStepHandler = (ctx: JobStepContext) => Promise<JobStepResult>;

/**
 * Issue #5781 — the step-context fields for direct (non-engine)
 * invocations: a single platform attempt under the job-stage
 * default bucket, resolved through the one resolver.
 */
export function directStepContextFields(stepName: string): Pick<JobStepContext, "attempt" | "stepName" | "stepCount" | "config"> {
  return { attempt: 1, stepName, stepCount: 1, config: resolveStepExecutionConfig("report") };
}

/**
 * Issue #5886 (#4437 slice 6d) — the coded refusal a market-only
 * generic step fails with when its params carry a goalScreen
 * command. A goal run executes on the goalScreen definition (its
 * analyze node is the goal dispatch, screener.goal); the market
 * definition's generic nodes are market-only and must never
 * silently ignore a goal param — a goal run mis-routed onto the
 * market chain would run the market screen, then reach the sink's
 * goal path, which reads payload.result.goalKind from a goal
 * envelope the generic chain never builds. The refusal fires at
 * the step's entry, before any fetch or compute, so the run fails
 * named instead of mis-routing.
 */
export const GOAL_SCREEN_ON_MARKET_CHAIN = "GOAL_SCREEN_ON_MARKET_CHAIN";
export function refuseGoalScreenParam(params: Record<string, unknown>, step: string): void {
  if (params.goalScreen !== undefined) {
    throw new Error(
      `${GOAL_SCREEN_ON_MARKET_CHAIN}: step "${step}" is a market step — it received a goalScreen param, so a goal run was mis-routed onto the market chain (#5886). Goal runs execute on the goalScreen definition; refusing rather than silently ignoring the goal.`,
    );
  }
}

/** The step registry: name → handler. Hosts extend it; the engine resolves through it. */
export class JobStepRegistry {
  private readonly handlers = new Map<string, JobStepHandler>();

  register(name: string, handler: JobStepHandler): this {
    this.handlers.set(name, handler);
    return this;
  }

  has(name: string): boolean {
    return this.handlers.has(name);
  }

  names(): string[] {
    return [...this.handlers.keys()].sort();
  }

  resolve(name: string): JobStepHandler {
    const handler = this.handlers.get(name);
    if (!handler) {
      throw new JobPipelineError(
        "job_step_unknown",
        `Unknown job step "${name}". Registered steps: ${this.names().join(", ") || "(none)"}.`,
      );
    }
    return handler;
  }
}

/**
 * The built-in steps every host gets. `record` is the dummy-work
 * step the foundation's acceptance runs on: it produces a
 * persisted artifact naming what it saw (params, item/shard
 * coordinates, input), so tests and operators can prove what
 * executed without any job code.
 */
export function createBuiltinStepRegistry(): JobStepRegistry {
  const registry = new JobStepRegistry();
  registry.register("noop", async (ctx) => ({ output: ctx.input }));
  registry.register("record", async (ctx) => ({
    output: {
      recordedBy: "record",
      kind: ctx.kind,
      nodePath: ctx.nodePath,
      stepIndex: ctx.stepIndex,
      params: ctx.params,
      item: ctx.item,
      itemIndex: ctx.itemIndex,
      itemCount: ctx.items.length,
      shardKey: ctx.shardKey,
      input: ctx.input ?? null,
      at: ctx.now,
    },
    descriptor: `recorded ${ctx.kind} step ${ctx.stepIndex}`,
  }));
  registry.register("echo", async (ctx) => ({
    output: { echo: ctx.input ?? null, params: ctx.params },
  }));
  registry.register("fail", async (ctx) => {
    const message =
      typeof ctx.params.message === "string" && ctx.params.message
        ? ctx.params.message
        : "Configured step failure (the job's configuration named the \"fail\" step).";
    throw new Error(message);
  });
  return registry;
}
