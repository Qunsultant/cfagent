/**
 * SupraLin public surface — the ONE capability barrel
 * (docs/supra/suprahub.md §4: one barrel per capability,
 * implementation under src/supra/supralin/).
 *
 * Owner: WisHub (CDO). SupraLin: lineage, observability and
 * audit trace over SupraRec records; it never owns the ledger.
 *
 * #7790 (Thin Orchestrator slice 4, #7456): the Orchestrator
 * reconcile estate (usage-events projection + doors, shard-job
 * reconcile) and the mas_events audit door move into this home,
 * composed on the structure landed 2026-12-15 — no duplicate
 * skeleton. Consumers import via the barrel alias only.
 */
export {
  reconcileUsageEventsProjection,
  resolveBackfillTenant,
  USAGE_EVENTS_RECONCILE_LIMIT,
  type ReconcileUsageEventsResult,
  type UsageEventsReconcileError,
  type UsageEventsReconcileSource,
  type UsageEventsTransactionTenant,
  type BackfillTenantTier,
} from "./core/usageEventsReconcile";
export {
  reconcileUsageEvents,
  pruneUsageEvents,
  eraseUsageEvents,
  countUsageEvents,
  pruneUsageEventsMaintenance,
  type UsageEventsDoorsDeps,
} from "./core/usageEventsDoors";
export {
  runShardJobReconcile,
  type ReconcileShardJobsReport,
  type RailsJobInput,
  type ShardJobReconcileDeps,
} from "./core/shardJobReconcile";
export {
  reconcileUsageEventsFromD1Source,
  createD1UsageEventsSource,
  D1_USAGE_EVENTS_SOURCE_INSTANCE,
} from "./core/usageEventsFromD1";
export { recordSupraLinAudit, type SupraLinAuditBoundary } from "./doors/auditDoor";
export * from "./config/reconcileSchemas";
export {
  supraLinDoorCatalogue,
  SupraLinDoorCatalogueSchema,
  SUPRALIN_DOOR_OPERATIONS,
  SUPRALIN_API_ENDPOINTS,
  SUPRALIN_MCP_TOOLS,
  SUPRALIN_MCP_TOOL_METADATA,
  supraLinOperation,
  type SupraLinDoorCatalogue,
  type SupraLinDoorOperation,
} from "./doorCatalogue";
export { SUPRALIN_OPERATION_DECLARATIONS, SUPRALIN_REGISTRY_ENTRY } from "./doorCatalogue";
export { registerSupraLinMcpTools } from "./mcp/reconcileTools";
export { SUPRALIN_IDENTITY } from "./core/identity";
export { D1AdaptationAuditStore } from "./adapters/d1AdaptationAuditAdapter";
export { D1ComparisonLedgerStore } from "./adapters/d1ComparisonLedgerAdapter";
export { D1OutcomeTrackingStore } from "./adapters/d1OutcomeTrackingAdapter";
export { D1UsageEventStore } from "./adapters/d1UsageEventAdapter";
