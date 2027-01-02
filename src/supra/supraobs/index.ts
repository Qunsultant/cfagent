/**
 * SupraObs public surface — the ONE capability barrel
 * (docs/supra/suprahub.md: one barrel per capability).
 * Owner: TekHub (CTO).
 */
export { SUPRAOBS_IDENTITY } from "./core/identity";
export { SUPRAOBS_DEFINITION } from "./core/definition";
export { ingestRetrievalCompleted } from "./core/retrievalStats";
export { writeEnvelopeToSink } from "./ports/observabilityPorts";
export { D1ResourceUsageAdapter, ResourceD1Db } from "./adapters/d1ResourceUsageAdapter";
export { maybeAlertServeFailure } from "./core/alertingList";
export { withObservability } from "./core/aspects";
export {
  childContextOfTraceparent,
  recordWorkflowTraceHop,
  traceIdOfTraceparent,
} from "./core/meshTrace";
export { createAlertingPort } from "./core/otelAlerting";
export type { AlertingPort } from "./core/otelAlerting";
export {
  createOtelIngestionLog,
  handleOtelLogsIngestion,
  handleOtelMetricsIngestion,
  handleOtelTracesIngestion,
} from "./core/otelIngestion";
export { getOtelJobPipelineObservers } from "./core/otelJobPipelineObservers";
export type { OtelJobPipelineObservers } from "./core/otelJobPipelineObservers";
export {
  OBS_ALERTING_CAP_BREACH,
  OBS_ALERTING_CI_FAILURE,
  OBS_ALERTING_DESTINATION_MISSING,
  OBS_ALERTING_STUCK_RUN,
  OBS_AUDIT_CHAIN_APPEND_FAILED,
  OBS_LEDGER_WRITE_FAILED,
  formatCatalogMessage,
} from "./core/otelMessages";
export { createOtelMetrics } from "./core/otelMetricsProvider";
export {
  buildComparisonReport,
  buildTierAlertText,
  evaluateCapAlert,
  evaluateCapTiers,
  previousUtcDay,
  rollupRowsFromTotals,
  tierAlertKey,
  utcDayBounds,
  utcDayOf,
} from "./core/resourceRollup";
export type { CapBreach, ComparisonReport, DailyRollupRow } from "./core/resourceRollup";
export {
  ensureResourceRollupTables,
  getAlertState,
  latestCompletedRollupDay,
  markAlerted,
  readDailyRollup,
  writeComparisonReport,
  writeDailyRollup,
} from "./core/resourceRollupStore";
export { observeDoRouteDispatch, sanitizeScheduledJobErrorCode } from "./core/scheduledJobOutcomes";
export { createStructuredLogger } from "./core/structuredLogger";
export type { StructuredLogger } from "./core/structuredLogger";
export { projectEvaluationRealizations } from "./core/telemetryProjection";
export { createObservabilitySink } from "./ports/createObservabilityPorts";
export { createResourceUsagePort } from "./ports/createResourceUsagePorts";
export { createTelemetryAdapter, ensureTelemetryTables } from "./ports/createTelemetryPorts";
export {
  ConsoleObservabilitySink,
  formatTraceparent,
  newTraceContext,
  parseTraceparent,
  sessionRefFor,
  timestampIsoFor,
  traceContextFromHeaders,
} from "./ports/observabilityPorts";
export type { ObservabilityEvent, ObservabilitySink } from "./ports/observabilityPorts";
export type { ResourceAttribution, ResourceUsagePort } from "./ports/resourceUsagePorts";
