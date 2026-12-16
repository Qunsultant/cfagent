# DO-adapter census — 2026-12-15, main e5107fa

Verified in code (script census.py, data census.json). For user check before amending #7530.

## Headline
- 52 doSqlite files: 47 live, 5 already deprecated (AsyncJob, FeedSnapshot, PausedSchedule, ProviderCapture, ProviderConfig).
- 22 live have a same-name D1 twin; 25 do not (incl. LegacyChat excluded, Orm = #7532).
- 282 methods across live adapters.
- Runtime DDL: no CREATE TABLE in live adapter files, BUT 58 live files import DDL from the deprecated catalogues (doCatalogue.deprecated / remainderCatalogue.deprecated) — runtime schema creation is still live through deprecated modules. #7530 must cut these imports; #7533 pin must cover them.
- 8 live adapters have zero consumers in src: AnalyzedDataset, DeliveryDataset, EnrichedDataset, GeneratedDataset, IndexList, JobRunRecord, JobStageEvent, PendingScheduleApprovals — deprecate+archive in #7531, do not port (verify tests/barrels at build).

## Twin parity (22)
Exact method parity: 17. Gaps: JobPipeline (D1 missing getLegacyStatement/save — factory shape, verify), PendingScheduleApprovals (different API: loadAll/save/saveAll vs decide/ensureSchema/insert; zero consumers), UnifiedSchedule (DO-only ensureTable/ensureUnifiedScheduleIndexes — DDL hooks, drop on port), UserRequestQuota (chargeWindow vs chargeWindowIfBelowLimit — rename/semantics check), Marketplace (D1 extra createIfNotExists).

## No twin — build new D1 adapter in #7530 (23, excl. LegacyChat + Orm)
AdaptationAudit, CancelPreview, CanonicalReportStore (482L/16m), Challenger, ComparisonLedger, Enrichment, GoalScenario, JobOutcome, LadderState, Learnings, OutcomeTracking, Reselection, RunRegistry, ScreenRunLock, ScreenerPreset, ScreeningActivity, StockCopilotStore, StockCopilotSurface, StrategyPolicy, StrategyReview, StrategyWeights, UsageEvent, WorkspaceStore.

## Proposed capability homes (src/supra/<capability>/adapters/, one barrel) — FOR USER CHECK
- SupraTap (WisHub/CDO): IvHistory, IndexList*, Enrichment, Marketplace
- SupraKno (WisHub/CDO): CanonicalReportStore, ResearchStore, Learnings, WorkspaceStore, StockCopilotStore/Surface
- SupraLin (WisHub/CDO): AdaptationAudit, ComparisonLedger, OutcomeTracking, UsageEvent, UserRequestQuota
- SupraRec (WisHub/CDO): RunRegistry, JobOutcome, JobPipeline, JobRunRecord*, JobStageEvent*, ScanRun, ScreeningActivity, ScreenRunLock
- SupraRes (InvHub/CIO — coordinate): DiscoveryAlert/Run/Setup, ScreenerPreset, Challenger, Reselection, StrategyProfile/Policy/Review/Weights, GoalScenario
- SupraFlo (TekHub/CTO — coordinate): UnifiedSchedule, PendingScheduleApprovals*, CancelPreview, AutopilotState
- SupraAud (SecHub/CISO — coordinate): PolicyVerdict, ReportConfirmation
- Datasets (Analyzed/Delivery/Enriched/Generated*): zero consumers — deprecate, no home needed
(* = zero consumers, deprecate+archive not port)

## Optimization in the same pass (single-pass rule)
Per adapter: port to D1 + place in capability folder + cut deprecated-catalogue DDL imports + externalize DML + normalize touched tables + fix twin parity gaps. Dead adapters deprecated, not ported. One barrel per capability; consumers rewired to barrel.
