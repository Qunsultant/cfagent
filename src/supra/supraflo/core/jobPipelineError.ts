/**
 * Coded job-pipeline errors — a leaf module (no imports).
 *
 * Split out of jobPipelineConfig.ts (#7530 DO-exit): that module
 * reaches the SupraSet barrel, whose graph now reaches back
 * through adaptationAudit -> @supra/lin -> discovery ->
 * optionsStepPorts, which SUBCLASSES JobPipelineError at module
 * evaluation time. With the class defined in the config module,
 * that cycle evaluated the subclass while the config module was
 * still initializing and `extends JobPipelineError` saw
 * undefined ("Class extends value undefined"). A leaf home
 * makes the class available regardless of cycle entry order;
 * jobPipelineConfig re-exports it so existing importers are
 * unchanged, and subclassing modules import it from here.
 */

/** Coded pipeline errors (AOP coded messages): the code is the contract, the message is for humans. */
export type JobPipelineErrorCode =
  | "job_config_invalid"
  | "job_execution_mode_unsupported"
  | "job_shards_not_configured"
  | "job_not_found"
  | "job_already_running"
  | "job_not_running"
  | "job_not_pausable"
  | "job_not_resumable"
  | "job_no_checkpoint"
  | "job_not_cancellable"
  | "job_not_retirable"
  | "job_step_unknown"
  | "job_step_failed"
  | "job_stores_unavailable"
  | "job_stage_timed_out"
  | "stage_run_mismatch"
  | "stage_no_run"
  | "stage_action_conflict"
  | "stage_action_in_flight"
  | "stage_already_completed"
  | "stage_not_runnable"
  | "stage_not_rerunnable"
  | "stage_not_stoppable"
  | "stage_not_resumable"
  | "stage_not_cancellable"
  | "stage_not_retirable"
  | "stage_input_missing"
  // Issue #6400 — a past-run stage replay whose target owns downstream
  // stages: a composite is not "one stage"; name a stage, or replay the run.
  | "replay_stage_composite"
  | "stage_already_scheduled"
  | "stage_not_scheduled"
  | "stage_schedule_host_unconfigured"
  | "stage_reschedule_unsupported"
  | "stage_vocabulary_unknown"
  | "stage_vocabulary_ambiguous"
  | "stage_reschedule_failed"
  // Issue #4289: the rebuild refusals, shared by per-stage control
  // (#4066) and the workflow host's resolving steps — thrown from
  // step handlers as JobPipelineError, so the engine rethrows them
  // with their code intact instead of wrapping them job_step_failed
  // (the run record carries the message; the control surface maps
  // the code onto its own error).
  | "stage_request_missing"
  | "stage_request_unrecognized"
  // Issue #4767 (Q6): the resume guard refuses a stage checkpoint
  // stamped under a different trigger than the run's trigger.
  | "job_checkpoint_trigger_mismatch"
  // Issue #4467 — the replay refusals, each naming the fact that is
  // missing rather than substituting a plausible run:
  //  - the run id is not among the job's retained runs;
  //  - the run predates the definition-version stamp (#5887);
  //  - the stamped version is no longer resolvable.
  | "job_run_not_found"
  // Issue #6552 — a platform that rejected the rewind target. #6560 removed
  // the "unaddressable" refusal: the target is now derived from the plan, so a
  // sharded or per-item stage is addressable by its first unit.
  | "stage_restart_rejected"
  // Issue #6395 — a named journal entry that is not one of THIS run's
  // entries (another run's id, or a stage the run never recorded), and a
  // platform that rejected a rewind target. Both refuse by name: the engine
  // never rewinds an entry it could not prove belongs to the run.
  | "journal_entry_not_addressed"
  // Issue #6394 — a child run failed (or outlived its bound) and the parent's
  // step said "fail". The child keeps its own failure; this code names the
  // parent's reaction to it.
  | "job_child_failed"
  | "restart_rejected"
  | "replay_pre_retention_run"
  | "replay_definition_version_unresolved"
  // Issue #5278 â€” the execution half: a resume/replay re-enters the run
  // on the definition version it started under, so the same two facts
  // refuse by name here rather than silently re-reading today's
  // definition:
  //  - the run predates the definition-version stamp (#5887);
  //  - the stamped version is no longer resolvable.
  | "resume_pre_retention_run"
  | "resume_definition_version_unresolved"
  | "stage_port_unavailable"
  // Issue #6554 (F1) — the async mode refuses a capability outside
  // the registered domain by name, before any run is recorded.
  | "async_capability_unknown";

export class JobPipelineError extends Error {
  readonly code: JobPipelineErrorCode;
  constructor(code: JobPipelineErrorCode, message: string) {
    super(message);
    this.name = "JobPipelineError";
    this.code = code;
  }
}
