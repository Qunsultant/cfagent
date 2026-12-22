import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * #7530 consumer-move shrink pin: files referencing doSqlite may only
 * shrink as consumers move onto the D1 adapters (createD1DoExitPorts).
 * Baseline re-derived 2026-12-21 on current main (113 files; SupraDoc move) on the #8011 tree; +4 rows 2026-12-22 for the #8135 deprecated copies of the analyzed/delivery/enriched/generated dataset adapters (117 files; the originals remain until #7531 archives them, so both names are baseline rows like the earlier .deprecated rows); a new doSqlite
 * reference fails, a removed one must delete its baseline row in the
 * same PR. ENEO is done when this list is empty and #7531 archives
 * the DO adapters.
 */
const BASELINE = new Set([
  "src/actors/cfAgentsAdapter.ts",
  "src/agents/orchestrator.ts",
  "src/agents/research-agent.ts",
  "src/data/analyzedDatasetPorts.ts",
  "src/data/challengerPorts.ts",
  "src/data/comparisonLedgerPorts.ts",
  "src/data/createEvidenceSatellitePorts.ts",
  "src/data/createJobPipelinePorts.ts",
  "src/data/createMarketplacePorts.ts",
  "src/data/createOrchestratorTablePorts.ts",
  "src/data/createOrmPorts.ts",
  "src/data/createResearchStorePorts.ts",
  "src/data/createRunRegistryPorts.ts",
  "src/data/createScreenRunLockPorts.ts",
  "src/data/createSettingsPorts.ts",
  "src/data/createStockCopilotStorePorts.ts",
  "src/data/createStrategyClusterPorts.ts",
  "src/data/createUnifiedSchedulePorts.ts",
  "src/data/createUserRequestQuotaPorts.ts",
  "src/data/d1MarketplaceAdapter.ts",
  "src/data/d1RetentionAdapters.ts",
  "src/data/d1UnifiedScheduleAdapter.ts",
  "src/data/deliveryDatasetPorts.ts",
  "src/data/discoveryAlertPorts.ts",
  "src/data/discoveryRunPorts.ts",
  "src/data/discoverySetupPorts.ts",
  "src/data/doSqliteAnalyzedDatasetAdapter.ts",
  "src/data/doSqliteAnalyzedDatasetAdapter.deprecated.ts",
  "src/data/doSqliteDeliveryDatasetAdapter.ts",
  "src/data/doSqliteDeliveryDatasetAdapter.deprecated.ts",
  "src/data/doSqliteEnrichedDatasetAdapter.ts",
  "src/data/doSqliteEnrichedDatasetAdapter.deprecated.ts",
  "src/data/doSqliteEnrichmentAdapter.ts",
  "src/data/doSqliteGeneratedDatasetAdapter.ts",
  "src/data/doSqliteGeneratedDatasetAdapter.deprecated.ts",
  "src/data/doSqliteJobOutcomeAdapter.ts",
  "src/data/doSqliteJobPipelineAdapter.ts",
  "src/data/doSqliteMarketplaceAdapter.ts",
  "src/data/doSqliteOrmAdapters.ts",
  "src/data/doSqlitePausedScheduleAdapter.deprecated.ts",
  "src/data/doSqliteScreeningActivityAdapter.ts",
  "src/data/doSqliteStockCopilotSurfaceAdapter.ts",
  "src/data/doSqliteStrategyWeightsAdapter.ts",
  "src/data/enrichedDatasetPorts.ts",
  "src/data/feedSnapshotPorts.ts",
  "src/data/generatedDatasetPorts.ts",
  "src/data/goalScenarioPorts.ts",
  "src/data/indexListPorts.ts",
  "src/data/ivHistoryPorts.ts",
  "src/data/jobOutcomePorts.ts",
  "src/data/jobPipelinePorts.ts",
  "src/data/jobRunRecordIndexSchema.ts",
  "src/data/orchestratorTablePorts.ts",
  "src/data/ormColumnMaps.ts",
  "src/data/ormFacade.ts",
  "src/data/ormSchema.ts",
  "src/data/outcomeTrackingPorts.ts",
  "src/data/pausedSchedulePorts.deprecated.ts",
  "src/data/providerCapturePorts.ts",
  "src/data/providerConfigPorts.ts",
  "src/data/researchStorePorts.ts",
  "src/data/runRegistryPorts.ts",
  "src/data/scanRunPorts.ts",
  "src/data/schemaComponent/dmlEntries.ts",
  "src/data/schemaComponent/doDmlCatalogue.ts",
  "src/data/schemaComponent/doDmlEntries.ts",
  "src/data/screenRunLockPorts.ts",
  "src/data/screeningActivityPorts.ts",
  "src/data/stockCopilotStorePorts.ts",
  "src/data/strategyPolicyPorts.ts",
  "src/data/strategyProfilePorts.deprecated.ts",
  "src/data/strategyReviewPorts.ts",
  "src/data/strategyWeightsPorts.ts",
  "src/data/unifiedScheduleIndexSchema.ts",
  "src/data/unifiedSchedulePorts.ts",
  "src/enrichment/enrichmentStore.ts",
  "src/server/routes/handlers/enrichment.ts",
  "src/services/adaptationAudit.ts",
  "src/services/cancelPreviewStore.ts",
  "src/services/championChallenger.ts",
  "src/services/comparisonRunner.ts",
  "src/services/feedSnapshotStore.ts",
  "src/services/goalScenarioStore.ts",
  "src/services/jobOutcomes.ts",
  "src/services/ladderStateStore.ts",
  "src/services/learnings.ts",
  "src/services/optionsReportReplay.ts",
  "src/services/outcomeTracking.ts",
  "src/services/recommendationKernel.ts",
  "src/services/scheduleManagement.deprecated.ts",
  "src/services/screenRunLock.ts",
  "src/services/screeningActivity.ts",
  "src/services/screeningFlags.ts",
  "src/services/strategyBankReselection.ts",
  "src/services/strategyPolicyState.ts",
  "src/services/strategyReviews.ts",
  "src/services/strategyWeightsV2.ts",
  "src/supra/supradoc/adapters/createCanonicalReportStorePorts.ts",
  "src/supra/supradoc/adapters/doSqliteCanonicalReportStoreAdapter.ts",
  "src/supra/supradoc/adapters/index.ts",
  "src/supra/supradoc/ports/canonicalReportStorePorts.ts",
  "src/supra/supradoc/storage.ts",
  "src/supra/suprakno/adapters/d1StockCopilotSurfaceAdapter.ts",
  "src/supra/supralin/core/usageEventsDoors.ts",
  "src/supra/supralin/core/usageEventsReconcile.ts",
  "src/supra/suprares/adapters/d1StrategyWeightsAdapter.ts",
  "src/supra/suprares/ports/strategyProfilePorts.ts",
  "src/supra/supratik/adapters/do.ts",
  "src/trading/dataProviders/captureStore.ts",
  "src/trading/dataProviders/providerConfigStore.ts",
  "src/trading/options/discoveryAlertStore.ts",
  "src/trading/options/discoveryRunStore.ts",
  "src/trading/options/discoverySetupStore.ts",
  "src/trading/options/ivHistoryStore.ts",
  "src/trading/options/scanRunStore.ts",
  "src/trading/options/strategyProfileStore.ts",
  "src/workflows/stockScreenCapability.ts",
]);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith(".ts") ? [p] : [];
  });
}

describe("#7530 DO consumer shrink pin", () => {
  it("no new doSqlite references; baseline only shrinks", () => {
    const current = walk("src").filter((f) => readFileSync(f, "utf8").includes("doSqlite"));
    const added = current.filter((f) => !BASELINE.has(f));
    const stale = [...BASELINE].filter((f) => !current.includes(f));
    expect(added, "new doSqlite references are forbidden; use the D1 adapter").toEqual([]);
    expect(stale, "consumer moved: delete its baseline row in the same PR").toEqual([]);
  });
});
