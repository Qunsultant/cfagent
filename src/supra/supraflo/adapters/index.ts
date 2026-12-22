/** SupraFlo adapters — D1 adapters landing per DO-exit census 2026-12-15 (#7530): UnifiedSchedule, CancelPreview, AutopilotState. */
/**
 * SupraFlo adapters (#7654 §4 layout): implementations of
 * SupraFlo ports against platform services live with their
 * hosts (Workflow runtime R2, D1 stores); no adapter is
 * constructed in core. This barrel names the seam.
 *
 * Slice 3 (#7948): stage transport/consumers live here —
 * stageQueueTransport, stageBoundaryEmitter,
 * stageReportConsumer, stageReportProduction,
 * stageTabularConsumer, stageRunnerCheckpointAdapter.
 * Consumers execute claim/generate work, so they are
 * adapters, not doors (doors execute nothing).
 */
export * from "./stageQueueTransport";
export * from "./stageBoundaryEmitter";
export * from "./stageReportConsumer";
export * from "./stageTabularConsumer";
export * from "./stageRunnerCheckpointAdapter";
export {
  consumeAnalysisDoneMessage,
  generateRunPdfViaStageConsumer,
  type StagePdfRun,
  type StagePdfBlobStore,
  type StagePdfGenerate,
  type StagePdfOutcomeStatus,
  type StagePdfOutcome,
} from "./stageReportProduction";
export const SUPRAFLO_ADAPTERS = [] as const;
export * from "./d1CancelPreviewAdapter";
export * from "./storePipelineJobs";
