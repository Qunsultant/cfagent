/**
 * Issue #3534 (Pipeline J1) — the workflow-side flow for pipeline
 * jobs: the durable execution substrate's half of the engine.
 * Every decision lives here, behind fakeable interfaces; the
 * workflow class (jobPipelineWorkflow.ts) is the thin adapter
 * that builds deps from the environment.
 *
 * The flow dispatches the job through the SAME control plane the
 * UX and copilot doors use — a workflow run is one dispatch
 * surface, not a second engine. The workflow's step object
 * becomes the engine's journal: each step invocation is wrapped
 * in step.do, so a workflow replay re-uses journaled step
 * results while the engine's persisted checkpoints carry the
 * resume semantics.
 *
 * Claim-check discipline: the payload carries ids and the
 * trigger only — never configuration or data. The definition is
 * read from the job stores at run start (configuration is read
 * at run start, on every surface).
 */
import {
  type JobPipelineDeps,
  type JobRunOutcome,
} from "../core/jobPipelineEngine";
import {
  sleepChannelFromStep,
  waitChannelFromStep,
  type WorkflowDurableSleepStep,
  type WorkflowEventWaitStep,
} from "../ports/workflowEventWait";

import { createJobPipelineControl } from "../core/jobPipelineControlFactory";
import { ensureFeedPipelineJobs } from "@supra/tap";
import { ensureCleanReseedJobDefinition, ensureSeedingJobDefinition } from "@supra/flo";
import { resolveSeedingCadenceMinutes } from "@supra/set";
import { ensureEnrichPipelineJobs } from "./enrichPipelineJobs";
import { ensureAnalyzePipelineJobs } from "./analyzePipelineJobs";
import { ensureGeneratePipelineJobs } from "./generatePipelineJobs";
import { ensureDeliverPipelineJobs } from "@supra/pub/jobs";
import { ensureChainPipelineJobs } from "./chainPipelineJobs";
import { envStrings as envStringsFromEnv } from "../core/envStrings";
import type { Env } from "../../../types";
import { JobPipelineError } from "../core/jobPipelineConfig";

import type {
  PlatformStepContext,
  StepExecutionConfig,
} from "../core/stepExecutionPolicy";
import type { JobRunTrigger } from "../../../data/jobRunRecordPorts";
import { normalizeJobRunTrigger } from "../../../data/jobRunRecordPorts";
import {
  normalizeRunProvenance,
  type JobRunProvenance,
} from "../../../data/jobPipelinePorts";
import {
  composeScreenerCollation,
  projectScreenerAnnounce,
  screenCommandFromArtifact,
  type ScreenerCollationTailDeps,
} from "../../../workflows/screenerCollation";
import {
  buildScreenerRunInputs,
  screenerDefinitionJobId,
} from "./screenerPipelineJobs";

export interface JobPipelineWorkflowPayload {
  jobId: string;
  trigger?: JobRunTrigger;
  scopePath?: string;
  /**
   * Issue #4171 — the dispatch facts a workflow-resident run
   * needs for parity with the host door: the acting login (the
   * per-login providers resolve through it), the firing
   * schedule's id (the terminal record joins to it), and the
   * operation the door dispatched (a feed resume/retry/stage
   * action executes in workflow residency, not on the host).
   * Ids and names only — the claim-check discipline holds.
   */
  userLogin?: string;
  scheduleId?: string;
  operation?: JobPipelineWorkflowOperation;
  nodePath?: string;
  /** Issue #4171 — the past run a replay operation reproduces. */
  replayRunId?: string;
  /**
   * Issue #6584 — the four provenance facts the start seam resolved for
   * this run (broker, data provider, mode, mode source). This is the
   * run's own fact, not configuration: the definition stays read from the
   * job stores at run start, and the carrier never decides what executes.
   * Absent for a start seam that resolved none — the engine then records
   * explicit nulls (#6557's "never inferred" rule).
   */
  provenance?: JobRunProvenance;
  /**
   * Issue #8436 — door-stamped run params for a plain run (the
   * clean+reseed guard's confirmation + role, stamped by the run
   * door after its platform-admin check — never caller-supplied
   * role). They ride the engine's runInputs.params into each
   * step's ctx.params, the same merge screen params use.
   */
  runParams?: Record<string, string>;
}

/** The control-plane operation one workflow dispatch executes (#4171). */
export type JobPipelineWorkflowOperation =
  | "run"
  | "resume"
  | "retry"
  | "runStage"
  | "rerunStage"
  | "resumeStage"
  | "replayRun"
  | "replayStage";

const WORKFLOW_OPERATIONS: readonly JobPipelineWorkflowOperation[] = [
  "run",
  "resume",
  "retry",
  "runStage",
  "rerunStage",
  "resumeStage",
  "replayRun",
  "replayStage",
];

/** Fail-closed operation read: absent means a plain run; anything undeclared refuses by name. */
function resolveWorkflowOperation(
  raw: JobPipelineWorkflowOperation | undefined,
): JobPipelineWorkflowOperation {
  if (raw === undefined) return "run";
  if ((WORKFLOW_OPERATIONS as readonly string[]).includes(raw)) return raw;
  throw new JobPipelineError(
    "job_config_invalid",
    `Job pipeline workflow payload operation "${String(raw)}" is not a declared operation (${WORKFLOW_OPERATIONS.join(", ")}).`,
  );
}

/** Minimal structural step surface the flow needs (fakeable in tests). */
export interface JobPipelineWorkflowStep extends WorkflowDurableSleepStep {
  /** Issue #5781 — configured step: the platform ctx rides into the callback. */
  do<T>(
    name: string,
    config: { retries: { limit: number; delay: number; backoff: "exponential" }; timeout: number },
    fn: (ctx: PlatformStepContext) => Promise<T>,
  ): Promise<T>;
  do<T>(name: string, fn: () => Promise<T>): Promise<T>;
  /**
   * Issue #3955 — the platform's step-level event wait. Optional at the
   * seam: a step without it leaves the engine's wait stage refusing by
   * name rather than silently skipping the wait.
   */
  waitForEvent?: WorkflowEventWaitStep["waitForEvent"];
}

/**
 * Run one pipeline job dispatch to settlement inside a workflow.
 * The workflow is the async boundary: whatever the job's
 * configured delivery mode, the flow awaits the run's outcome
 * and returns it as the workflow result.
 *
 * Issue #4454 — eviction replay: when the runtime evicts a
 * workflow mid-run and replays it, this flow re-enters with the
 * persisted instance still `running`, and runJob refuses
 * `job_already_running`. When the caller passes the workflow
 * instance id, the flow answers that refusal with a replay
 * attempt: the engine resumes the run only when the recorded
 * dispatching instance id matches the caller's — the replay
 * proof. Every unproven case re-throws the ORIGINAL refusal,
 * so the concurrent-dispatch behavior is byte-identical to
 * before: only a proven replay changes the outcome.
 */
export async function runJobPipelineWorkflowFlow(
  deps: JobPipelineDeps,
  step: JobPipelineWorkflowStep,
  payload: JobPipelineWorkflowPayload,
  opts?: {
    workflowInstanceId?: string;
    /**
     * Issue #6836 — the screen collation tail deps. When the
     * job carries a persisted screen command artifact (a
     * screen dispatch), a plain run announces before dispatch
     * and composes the screener collation after settlement,
     * exactly as the retired bespoke host did. Absent deps or
     * absent artifact → the generic flow is unchanged.
     */
    screenTail?: ScreenerCollationTailDeps;
  },
): Promise<JobRunOutcome> {
  if (!payload || typeof payload.jobId !== "string" || !payload.jobId.trim()) {
    throw new JobPipelineError(
      "job_config_invalid",
      "Job pipeline workflow payload requires a non-empty jobId (claim-check: ids only).",
    );
  }
  // Issue #6250 — the workflow flow builds through the ONE factory,
  // with the deps' env: the workflow step journal stays as the
  // journal and the factory threads it as the inner journal, so a
  // workflow-dispatched run emits `job.run.settled` and its steps
  // stay replay-safe through step.do.
  const control = createJobPipelineControl({
    ...waitChannelFromStep(step),
    // Issue #6393 — the park channel beside the event channel: a
    // `wait.sleep` step parks on the platform's timer, not in-process.
    ...sleepChannelFromStep(step),
    ...deps,
    journal: {
      do: async <T>(
        name: string,
        fn: (platform?: PlatformStepContext) => Promise<T>,
        meta?: { config?: StepExecutionConfig },
      ): Promise<T> => {
        // Issue #6681 — terminal coded failures fail fast: the
        // platform honors errors named "NonRetryableError" by
        // skipping remaining attempts. The engine's terminal
        // classification is reused exactly (a coded error other
        // than job_step_failed can never succeed on retry); the
        // instance is preserved so the engine still settles the
        // run with its coded error named.
        const guarded = async (platform?: PlatformStepContext): Promise<T> => {
          try {
            return await fn(platform);
          } catch (error) {
            if (
              error instanceof JobPipelineError &&
              error.code !== "job_step_failed"
            ) {
              error.name = "NonRetryableError";
            }
            throw error;
          }
        };
        return meta?.config
          ? step.do(name, meta.config, (ctx) => guarded(ctx))
          : step.do(name, () => guarded(undefined));
      },
    },
  }, { ...(deps.env ? { env: deps.env } : {}) });
  // #7422 — file-first (switch OFF, `definitionsFromFile`):
  // the workflow's in-memory definitions store starts empty —
  // a workflow-resident run would refuse job_not_found before
  // any provider is reached. Seed every family's definitions
  // from their file catalogues (the same ensures the host runs,
  // over the same gated stores) before dispatch, so the run
  // resolves without the D1 definitions store. The screen
  // dispatch never sets the flag (its per-run definition lives
  // in D1), switch ON never sets it, and no resolved config
  // never sets it: D1 is the source then, exactly as before.
  const feedEnvStrings = deps.env
    ? envStringsFromEnv(deps.env as unknown as Env)
    : {};
  if (deps.definitionsFromFile === true) {
    await ensureFeedPipelineJobs(
      control,
      deps.stores,
      feedEnvStrings,
      deps.feedJobConfig,
    );
    // Issue #7523 — the seeding job's definition composes here too,
    // so a file-first dispatch of the seeding job resolves.
    await ensureSeedingJobDefinition(
      control,
      resolveSeedingCadenceMinutes(feedEnvStrings),
    );
    // #8436 — clean+reseed chain composes file-first too.
    await ensureCleanReseedJobDefinition(control);
    await ensureEnrichPipelineJobs(control, deps.stores, feedEnvStrings);
    await ensureAnalyzePipelineJobs(control, deps.stores, feedEnvStrings);
    await ensureGeneratePipelineJobs(control, deps.stores, feedEnvStrings);
    await ensureDeliverPipelineJobs(control, deps.stores, feedEnvStrings);
    await ensureChainPipelineJobs(control, deps.stores, feedEnvStrings);
  }
  const workflowInstanceId = opts?.workflowInstanceId;
  const operation = resolveWorkflowOperation(payload.operation);
  const nodePath = payload.nodePath ?? "";
  // Issue #6836 — the screen tail: a screen dispatch persists
  // its command as a D1 artifact at dispatch; the tail runs
  // only for a plain run of such a job (stage operations and
  // replays keep the generic behavior, exactly as the retired
  // host only ever ran plain runs).
  // Issue #7146 — the command is read for every plain run, not
  // only when the tail is present: a screen run's engine job is
  // the seeded stable definition and its inputs ride the run, so
  // the flow needs the command to resolve both. A non-screen job
  // has no command artifact and reads null, exactly as before.
  const screenTail = opts?.screenTail;
  const screenCommand =
    operation === "run"
      ? await screenCommandFromArtifact(deps.stores, payload.jobId)
      : null;
  // Issue #7146 — the engine job id for this dispatch: a screen
  // run's is its stable definition id (`screener` /
  // `goalScreen`); any other job's is the payload job id. The
  // dispatch, the eviction replay, and the settled outcome below
  // all address the same job.
  const engineJobId = screenCommand
    ? screenerDefinitionJobId(screenCommand)
    : payload.jobId;
  if (screenCommand && screenTail) {
    // Announce: the parent row exists from the start, so
    // jobs/history shows progress while the run executes.
    await step.do("announce", () =>
      projectScreenerAnnounce(
        { shardStore: screenTail.shardStore, nowMs: screenTail.nowMs },
        screenCommand,
        screenCommand.screenMode ?? "deterministic",
      ),
    );
    try {
      await screenTail.traceHop?.(screenCommand, {
        kind: "workflow-step",
        operation: "announce",
      });
    } catch {
      // Tracing degrades; the run does not (the #1743 rule).
    }
  }
  const dispatchOperation = async () => {
    switch (operation) {
      case "resume":
        return control.resumeJob(payload.jobId, {
          ...(workflowInstanceId ? { workflowInstanceId } : {}),
        });
      case "retry":
        return control.retryJob(payload.jobId, {
          ...(workflowInstanceId ? { workflowInstanceId } : {}),
        });
      case "runStage":
        return control.runStage(payload.jobId, nodePath, {
          ...(workflowInstanceId ? { workflowInstanceId } : {}),
        });
      case "rerunStage":
        return control.rerunStage(payload.jobId, nodePath, {
          ...(workflowInstanceId ? { workflowInstanceId } : {}),
        });
      case "resumeStage":
        return control.resumeStage(payload.jobId, nodePath, {
          ...(workflowInstanceId ? { workflowInstanceId } : {}),
        });
      case "replayRun":
        if (!payload.replayRunId) {
          throw new JobPipelineError(
            "job_config_invalid",
            "Job pipeline workflow replayRun operation requires a replayRunId.",
          );
        }
        return control.replayRun(payload.jobId, payload.replayRunId, {
          ...(workflowInstanceId ? { workflowInstanceId } : {}),
        });
      case "replayStage":
        if (!payload.replayRunId) {
          throw new JobPipelineError(
            "job_config_invalid",
            "Job pipeline workflow replayStage operation requires a replayRunId.",
          );
        }
        return control.replayStage(payload.jobId, payload.replayRunId, nodePath, {
          ...(workflowInstanceId ? { workflowInstanceId } : {}),
        });
      default:
        // Issue #7146 — a screen run executes the seeded stable
        // definition (`screener` / `goalScreen`), not a per-run
        // job: the payload job id is the run identity (the chain
        // id / idempotency key) and stays the async-job join key,
        // while the run's shards, mode and step params ride the
        // run inputs. A non-screen job has no command and runs
        // under its own (stable) job id, exactly as before.
        return control.runJob(engineJobId,
          {
            // Issue #4767 — the workflow payload's trigger, all five
            // modes, fail-closed through normalize (absent ⇒ "manual").
            trigger: normalizeJobRunTrigger(payload.trigger),
            ...(payload.scopePath ? { scopePath: payload.scopePath } : {}),
            // Issue #4171 — the firing schedule's id joins the
            // terminal record to its schedule, as on the host.
            ...(payload.scheduleId ? { scheduleId: payload.scheduleId } : {}),
            // Issue #4357/#6836 — the join key: a screen run's
            // engine job id IS its bridge id, so the terminal
            // record carries it and links to the dispatching
            // bridge row (the retired host passed it explicitly).
            // #7523 — NOT asyncJobId: the payload id is the run's
            // chain identity, and run_async_job_id is an FK to
            // agent_async_jobs, where no row for a workflow command
            // exists. It rides the run inputs below.

            ...(workflowInstanceId ? { workflowInstanceId } : {}),
            // Issue #6584 — the carrier the start seam resolved, normalized
            // through the carrier's own rule: a malformed payload records
            // nulls rather than a half-parsed fact, and never fails the run.
            provenance: normalizeRunProvenance(payload.provenance),
            // Issue #7146 — the screen run's inputs. #8436:
            // door-stamped run params ride the same runInputs
            // carrier (screen params win on overlap).
            ...(screenCommand || payload.runParams
              ? {
                  runInputs: {
                    ...(screenCommand
                      ? buildScreenerRunInputs(screenCommand)
                      : {}),
                    ...(payload.runParams
                      ? {
                          params: {
                            ...payload.runParams,
                            ...(screenCommand
                              ? buildScreenerRunInputs(screenCommand).params
                              : {}),
                          },
                        }
                      : {}),
                    ...(screenCommand ? { chainId: payload.jobId } : {}),
                  },
                }
              : {}),
          },
        );
    }
  };
  let dispatch;
  try {
    dispatch = await dispatchOperation();
  } catch (error) {
    // Issue #4454/#4171 — eviction replay: a replayed flow
    // re-enters against a still-running instance and its
    // operation refuses (already running / not resumable / not
    // retirable / stage conflict). The replay proof — the
    // recorded workflow instance id equals this instance's —
    // is the engine's replayJob check; every unproven case
    // re-throws the ORIGINAL refusal.
    const replayableCodes = new Set([
      "job_already_running",
      "job_not_resumable",
      "job_not_retirable",
      "stage_action_conflict",
      "stage_action_in_flight",
      "stage_not_resumable",
    ]);
    if (
      workflowInstanceId &&
      error instanceof JobPipelineError &&
      replayableCodes.has(error.code)
    ) {
      try {
        // Issue #7146 — the replay re-enters the job the dispatch
        // addressed: the stable definition for a screen run, the
        // payload job id otherwise.
        dispatch = await control.replayJob(engineJobId, {
          workflowInstanceId,
          ...(payload.scopePath ? { scopePath: payload.scopePath } : {}),
        });
      } catch (replayError) {
        // Unproven: the original refusal stands, exactly as
        // before. Only a coded refusal is swallowed — an
        // infrastructure failure surfaces as itself.
        if (replayError instanceof JobPipelineError) throw error;
        throw replayError;
      }
    } else {
      throw error;
    }
  }
  const outcome: JobRunOutcome = dispatch.completion
    ? await dispatch.completion
    : {
        // Issue #7146 — the settled outcome carries the engine job
        // id the dispatch addressed (the stable definition for a
        // screen run), not the payload's run identity.
        jobId: dispatch.jobId,
        runId: dispatch.runId,
        state: dispatch.state,
        artifactKeys:
          (await control.getJob(dispatch.jobId)).instance?.checkpoint
            ?.artifactKeys ?? [],
      };
  if (screenCommand && screenTail) {
    // Issue #6836 — collate after settlement: project-final
    // legs + the parent canonical row (D1-direct) + the
    // collation artifact, journaled so a replay re-uses the
    // composed collation instead of re-recording it.
    const collation = await step.do("screener-collation", () =>
      composeScreenerCollation(
        {
          control,
          stores: deps.stores,
          shardStore: screenTail.shardStore,
          ...(screenTail.storeParentReport
            ? { storeParentReport: screenTail.storeParentReport }
            : {}),
          nowMs: screenTail.nowMs,
          ...(screenTail.traceHop ? { traceHop: screenTail.traceHop } : {}),
        },
        screenCommand,
        outcome.runId,
        outcome,
      ),
    );
    return { ...outcome, screenLifecycle: collation.lifecycle };
  }
  return outcome;
}
