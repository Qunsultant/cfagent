/**
 * SupraRec public surface — the barrel, only importable entry.
 * Consumers import via the @supra/rec alias; no deep imports (SW-45).
 * Identity export is the #7631 directory-structure marker.
 */
export * from "./core/seedingRunRecord";
export { SUPRAREC_IDENTITY } from "./core/identity";
// Delivery-outcome record port + event-log adapter (#7890, #7861).
export {
  deliveryOutcomeRecordId,
  isDeliveryOutcomeRecord,
  type DeliveryOutcomeReader,
  type DeliveryOutcomeRecord,
  type DeliveryOutcomeRecorder,
  type DeliveryOutcomeStatus,
  type DeliveryRetryPayload,
} from "./ports/deliveryOutcome";
// Records/data doors + core (#7793): moved off PlatformCommandRegistry.
export * from "./doors/operations";
export {
  ALLOWED_QUERY_TABLES,
  computeMemoryReadCapMode,
  executeGetAuditEvents,
  executeListDatabaseTables,
  executeManageSessionMemory,
  executeQueryTableData,
} from "./core/recordsData";
export {
  auditHistoryForMcp,
  auditToMcpResult,
  chainStatusForMcp,
  chainStatusToMcpResult,
  jobsHistoryForMcp,
  jobsToMcpResult,
  reportsListForMcp,
  reportsToMcpResult,
  traceForMcp,
  type AgentDbAuditHistoryResult,
  type AgentDbChainStatusResult,
  type AgentDbJobsHistoryResult,
  type AgentDbReportsListResult,
  type AgentDbTraceGetResult,
  type TraceForMcpDeps,
} from "./core/agentDbReads";
export {
  DELIVERY_OUTCOME_EVENT_TYPE,
  createDeliveryOutcomeStore,
  type DeliveryOutcomeStore,
} from "./adapters/deliveryOutcomeAuditAdapter";
