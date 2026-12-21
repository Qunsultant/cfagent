/**
 * #7530 consumer wiring — composition root for the DO-exit D1
 * adapters. Domain code imports this helper and the port types,
 * never a store client. Additive: DO composition roots stay
 * until each consumer moves onto these conforming write paths, then #7531 retires
 * the DO adapters. One D1 handle (AGENT_DB) serves every family.
 */
import { D1EnrichmentStore } from "../supra/supratap/adapters/d1EnrichmentAdapter";
import { D1CanonicalReportStore } from "../supra/suprakno/adapters/d1CanonicalReportStoreAdapter";
import { D1LearningsStore } from "../supra/suprakno/adapters/d1LearningsAdapter";
import { D1StockCopilotPositionStore } from "../supra/suprakno/adapters/d1StockCopilotStoreAdapter";
import {
  D1StockCopilotActivityStore,
  D1StockCopilotControlStore,
  D1StockCopilotMemoryStore,
} from "../supra/suprakno/adapters/d1StockCopilotSurfaceAdapter";
import { D1AdaptationAuditStore } from "../supra/supralin/adapters/d1AdaptationAuditAdapter";
import { D1ComparisonLedgerStore } from "../supra/supralin/adapters/d1ComparisonLedgerAdapter";
import { D1OutcomeTrackingStore } from "../supra/supralin/adapters/d1OutcomeTrackingAdapter";
import { D1UsageEventStore } from "../supra/supralin/adapters/d1UsageEventAdapter";
import { D1JobOutcomeStore } from "../supra/suprarec/adapters/d1JobOutcomeAdapter";
import { D1RunRegistryStore } from "../supra/suprarec/adapters/d1RunRegistryAdapter";
import { D1ScreenRunLock } from "../supra/suprarec/adapters/d1ScreenRunLockAdapter";
import { D1ScreeningActivityStore } from "../supra/suprarec/adapters/d1ScreeningActivityAdapter";
import { D1ChallengerStore } from "../supra/suprares/adapters/d1ChallengerAdapter";
import { D1GoalScenarioStore } from "../supra/suprares/adapters/d1GoalScenarioAdapter";
import { D1ReselectionStore } from "../supra/suprares/adapters/d1ReselectionAdapter";
import { D1ScreenerPresetStore } from "../supra/suprares/adapters/d1ScreenerPresetAdapter";
import { D1StrategyPolicyStore } from "../supra/suprares/adapters/d1StrategyPolicyAdapter";
import { D1StrategyReviewStore } from "../supra/suprares/adapters/d1StrategyReviewAdapter";
import { D1StrategyWeightsStore } from "../supra/suprares/adapters/d1StrategyWeightsAdapter";
import { createD1CancelPreviewStore } from "../supra/supraflo/adapters/d1CancelPreviewAdapter";
import { createD1LadderStateStore } from "../supra/supraexe/adapters/d1LadderStateAdapter";
import type { GoalScenarioStore } from "./goalScenarioPorts";

export interface D1DoExitPorts {
  enrichment: D1EnrichmentStore;
  canonicalReports: D1CanonicalReportStore;
  learnings: D1LearningsStore;
  stockCopilotPositions: D1StockCopilotPositionStore;
  stockCopilotActivity: D1StockCopilotActivityStore;
  stockCopilotControl: D1StockCopilotControlStore;
  stockCopilotMemory: D1StockCopilotMemoryStore;
  adaptationAudit: D1AdaptationAuditStore;
  comparisonLedger: D1ComparisonLedgerStore;
  outcomeTracking: D1OutcomeTrackingStore;
  usageEvents: D1UsageEventStore;
  jobOutcomes: D1JobOutcomeStore;
  runRegistry: D1RunRegistryStore;
  screenRunLock: D1ScreenRunLock;
  screeningActivity: D1ScreeningActivityStore;
  challenger: D1ChallengerStore;
  goalScenarios: D1GoalScenarioStore;
  reselection: D1ReselectionStore;
  screenerPresets: D1ScreenerPresetStore;
  strategyPolicy: D1StrategyPolicyStore;
  strategyReview: D1StrategyReviewStore;
  strategyWeights: D1StrategyWeightsStore;
  cancelPreviews: ReturnType<typeof createD1CancelPreviewStore>;
  ladderStates: ReturnType<typeof createD1LadderStateStore>;
}

/** Compose every DO-exit D1 adapter over the AGENT_DB handle. */
export function createD1DoExitPorts(db: D1Database, goals: GoalScenarioStore): D1DoExitPorts {
  return {
    enrichment: new D1EnrichmentStore(db),
    canonicalReports: new D1CanonicalReportStore(db),
    learnings: new D1LearningsStore(db),
    stockCopilotPositions: new D1StockCopilotPositionStore(db),
    stockCopilotActivity: new D1StockCopilotActivityStore(db),
    stockCopilotControl: new D1StockCopilotControlStore(db),
    stockCopilotMemory: new D1StockCopilotMemoryStore(db),
    adaptationAudit: new D1AdaptationAuditStore(db),
    comparisonLedger: new D1ComparisonLedgerStore(db),
    outcomeTracking: new D1OutcomeTrackingStore(db, goals),
    usageEvents: new D1UsageEventStore(db),
    jobOutcomes: new D1JobOutcomeStore(db),
    runRegistry: new D1RunRegistryStore(db),
    screenRunLock: new D1ScreenRunLock(db),
    screeningActivity: new D1ScreeningActivityStore(db),
    challenger: new D1ChallengerStore(db),
    goalScenarios: new D1GoalScenarioStore(db),
    reselection: new D1ReselectionStore(db),
    screenerPresets: new D1ScreenerPresetStore(db),
    strategyPolicy: new D1StrategyPolicyStore(db),
    strategyReview: new D1StrategyReviewStore(db),
    strategyWeights: new D1StrategyWeightsStore(db),
    cancelPreviews: createD1CancelPreviewStore(db),
    ladderStates: createD1LadderStateStore(db),
  };
}
