/**
 * SupraFlo public surface (#7504) — the barrel, only importable entry.
 * Consumers import via the @supra/flo alias; no deep imports (SW-45).
 */
export {
  ensureAsyncJobTables,
  ensureAsyncJobGraphColumns,
  asyncJobTriggerFromStored,
  resolveJobProvenance,
  AsyncJobTenantUnresolvedError,
  submitAsyncJob,
  recoverQueuedAsyncJobs,
  hostVersionFromEnv,
  emitOrphanRunSettled,
  recoverStaleRunningAsyncJobs,
  maybeAlertStuckRunning,
  getAsyncJob,
  resolveStaleReapPolicy,
  ASYNC_JOB_HEARTBEAT_MS,
  HEARTBEAT_STALE_MS,
  isHeartbeatStale,
  ASYNC_JOB_MAX_RUNTIME_ENV_VAR,
  DEFAULT_ASYNC_JOB_MAX_RUNTIME_MS,
  FAILURE_ASYNC_JOB_TIMEOUT_CODE,
  resolveAsyncJobMaxRuntimeMs,
  createExecutionDeadline,
  resolveJobFailureCode,
  heartbeatAsyncJob,
  sweepStaleAsyncJobs,
  listAsyncJobs,
  recordScreenerRunMainJob,
  scheduleScreenerFollowups,
  retryFailedChainJobs,
  retryAsyncJob,
  ASYNC_CAPABILITY_HANDLERS,
  asyncJobTriggerToRunTrigger,
  createAsyncCapabilityEngine,
  executeAsyncJob,
  type AsyncJobsDeps,
  type StuckRunAlertInfo,
  type StaleAsyncJobSweepResult,
} from "./core/asyncJobs";
export {
  SUPRAFLO_ASYNC_JOB_OPERATIONS,
  SupraFloAsyncJobsCatalogueSchema,
  supraFloAsyncJobsCatalogue,
  SUPRAFLO_REGISTRY_ENTRY,
  SUPRAQUE_REGISTRY_ENTRY,
  SUPRAREC_REGISTRY_ENTRY,
  type SupraFloAsyncJobsCatalogue,
} from "./core/asyncJobCatalogue";
export * from "./core/seeding/index";
export * from "./core/verificationAspect";
export * from "./core/jobSequence";
export * from "./core/startupGate";
export * from "./core/stageBatching";
export * from "./core/stageConfig";
export * from "./core/stageAdvice";
export { stageEventFromEnvelope } from "./core/jobStageEvents";

export { createD1CancelPreviewStore } from "./adapters/d1CancelPreviewAdapter";
export * from "./core/stageRuntimeIds";
export * from "./core/stageMessage";
export * from "./core/stageRunnerPlan";
export * from "./core/stageRunnerCheckpoint";
export * from "./ports/stageRunnerPorts";
export * from "./adapters/index";
export * from "./core/shardJobs";
export * from "./adapters/storePipelineJobs";
export * from "./doors/supraFloJobs";
export * from "./core/jobPipelineConfig";
export * from "./core/screenerExecutionMode";
export * from "./core/stepExecutionPolicy";
export * from "./core/pipeline";
export * from "./core/workflowCatalog";
export * from "./core/envStrings";
export * from "./core/blocks/blockContract";
export * from "./core/blocks/contractStack";
export * from "./core/blocks/uniformExecution";
export * from "./ports/workflowPorts";
export * from "./ports/workflowEventWait";
export * from "./ports/workflowCommandEnvelope";
export * from "./ports/legRegistry";
export * from "./ports/plannerPort";
export * from "./adapters/cfWorkflowAdapter";
export * from "./adapters/inMemoryWorkflowAdapter";
export * from "./adapters/createWorkflowPorts";
export * from "./adapters/workflowInstanceSeam";
export * from "./adapters/runBridge";
export * from "./core/pipelineDispatcher";
export * from "./doors/pipelineTick";

export * from "./seeds/index";
// Scheduled-callback + gateway operations (#7614 architecture
// conformance): gateway/dispatch consumers use the narrow
// @supra/flo/gateway-operations entry (cycle evidence: the full
// barrel seeding graph TDZ-fails scheduled leaf entries).
export { workflowStageId } from "./core/workflowStageSchedule";
export {
  paymentWorkflowInstanceId,
  type PaymentWorkflowBinding,
} from "./ports/paymentWorkflowSubmission";
export {
  chainRunSettledObservers,
  identityJobStepJournal,
  type JobRunSettledInfo,
  type JobStepJournal,
  type JobStepJournalMeta,
} from "./core/jobPipelineEngine";
