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
export {
  DELIVERY_OUTCOME_EVENT_TYPE,
  createDeliveryOutcomeStore,
  type DeliveryOutcomeStore,
} from "./adapters/deliveryOutcomeAuditAdapter";
export { D1JobOutcomeStore } from "./adapters/d1JobOutcomeAdapter";
export { D1RunRegistryStore } from "./adapters/d1RunRegistryAdapter";
export { D1ScreenRunLock } from "./adapters/d1ScreenRunLockAdapter";
export { D1ScreeningActivityStore } from "./adapters/d1ScreeningActivityAdapter";
export type { FitDiscoveryRunOutcome, FitDiscoveryRunner } from "./core/fitDiscoveryRunnerTypes";
export {
  RiskProfileComposite,
  STATUS_TIERS,
  isWrappedEngineCandidate,
  tierOf,
  type KernelBestTradePick,
  type KernelCandidate,
  type KernelProvenance,
  type KernelRankedStrategy,
  type KernelRawOptionsIdeasResponse,
  type KernelRiskProfile,
  type KernelStrategyCandidate,
  type KernelStrategyRequest,
  type KernelStrategyScreenFilter,
  type LlmContractDetail,
  type LlmGeneratorResponse,
  type PanelFetchBand,
  type RankingContext,
  type RankingPolicy,
} from "./core/kernelRanking";
