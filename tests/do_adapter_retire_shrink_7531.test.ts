import { describe, expect, it } from "vitest";
import { readdirSync } from "node:fs";

/**
 * #7531 retire shrink pin: the live DO adapter set may only shrink.
 * Baseline derived 2026-12-20 on the #8011 tree; the canonical-report
 * adapter retired on main (#8089 SupraDoc singularity) and its row is
 * deleted here per the shrink rule, leaving 45; the screener-preset
 * adapter retired in #8015 (D1-only ledger), leaving 44.
 * A new doSqlite adapter fails; retiring one (deprecate-by-rename +
 * archive per gitops §22, after its consumers move) must delete its
 * baseline row in the same PR. Done when this list is empty.
 */
const BASELINE = new Set([
  "src/data/doSqliteAdaptationAuditAdapter.ts",
  "src/data/doSqliteAnalyzedDatasetAdapter.ts",
  "src/data/doSqliteAutopilotStateAdapter.ts",
  "src/data/doSqliteCancelPreviewAdapter.ts",
  "src/data/doSqliteChallengerAdapter.ts",
  "src/data/doSqliteComparisonLedgerAdapter.ts",
  "src/data/doSqliteDeliveryDatasetAdapter.ts",
  "src/data/doSqliteDiscoveryAlertAdapter.ts",
  "src/data/doSqliteDiscoveryRunAdapter.ts",
  "src/data/doSqliteDiscoverySetupAdapter.ts",
  "src/data/doSqliteEnrichedDatasetAdapter.ts",
  "src/data/doSqliteEnrichmentAdapter.ts",
  "src/data/doSqliteGeneratedDatasetAdapter.ts",
  "src/data/doSqliteGoalScenarioAdapter.ts",
  "src/data/doSqliteIndexListAdapter.ts",
  "src/data/doSqliteIvHistoryAdapter.ts",
  "src/data/doSqliteJobOutcomeAdapter.ts",
  "src/data/doSqliteJobPipelineAdapter.ts",
  "src/data/doSqliteJobRunRecordAdapter.ts",
  "src/data/doSqliteJobStageEventAdapter.ts",
  "src/data/doSqliteLadderStateAdapter.ts",
  "src/data/doSqliteLearningsAdapter.ts",
  "src/data/doSqliteLegacyChatAdapter.ts",
  "src/data/doSqliteMarketplaceAdapter.ts",
  "src/data/doSqliteOutcomeTrackingAdapter.ts",
  "src/data/doSqlitePendingScheduleApprovalsAdapter.ts",
  "src/data/doSqlitePolicyVerdictAdapter.ts",
  "src/data/doSqliteReportConfirmationAdapter.ts",
  "src/data/doSqliteResearchStoreAdapter.ts",
  "src/data/doSqliteReselectionAdapter.ts",
  "src/data/doSqliteRunRegistryAdapter.ts",
  "src/data/doSqliteScanRunAdapter.ts",
  "src/data/doSqliteScreenRunLockAdapter.ts",
  "src/data/doSqliteScreeningActivityAdapter.ts",
  "src/data/doSqliteStockCopilotStoreAdapter.ts",
  "src/data/doSqliteStockCopilotSurfaceAdapter.ts",
  "src/data/doSqliteStrategyPolicyAdapter.ts",
  "src/data/doSqliteStrategyProfileAdapter.ts",
  "src/data/doSqliteStrategyReviewAdapter.ts",
  "src/data/doSqliteStrategyWeightsAdapter.ts",
  "src/data/doSqliteUnifiedScheduleAdapter.ts",
  "src/data/doSqliteUsageEventAdapter.ts",
  "src/data/doSqliteUserRequestQuotaAdapter.ts",
  "src/data/doSqliteWorkspaceStoreAdapter.ts",
]);

describe("#7531 DO adapter retire shrink pin", () => {
  it("live DO adapter set only shrinks", () => {
    const current = readdirSync("src/data")
      .filter((f) => /^doSqlite.*Adapter\.ts$/.test(f))
      .map((f) => `src/data/${f}`);
    expect(current.filter((f) => !BASELINE.has(f)), "new DO adapters are forbidden").toEqual([]);
    expect([...BASELINE].filter((f) => !current.includes(f)), "retired: delete baseline row in same PR").toEqual([]);
  });
});
