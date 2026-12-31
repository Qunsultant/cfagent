/**
 * @deprecated #5828 extraction ledger — ScreenerAgent fat file, emptied.
 * Owner rule (2026-12-13): deterministic code moves OUT method by method
 * into capability homes; the agent thins with every move; archive keeps
 * only this proof ledger, no code bodies. Original file: 4,467 lines
 * (720 preamble/types/imports -> src/supra/suprares/ports/screenerPorts.ts
 * and capability ports; 3747 class-method lines below, each moved to
 * or proven equivalent in its capability home). Thin agent kept:
 * src/agents/screenerAgent.ts (12 lines). Zero consumers; do not import.
 * Ledger: docs/architecture/transition/deprecations.md.
 *
 * method | original lines | count | capability home (live)
 * dataProviderPorts | 722-741 | 20 | src/agents/orchestrator.ts
 * quotaMetricsRecorder | 742-769 | 28 | src/observability/otelMetricsProvider.ts createOtelMetrics
 * quotaMetricsOnCharge | 770-783 | 14 | src/security/userRequestQuota.ts onCharge hook
 * platformBootstrap | 784-789 | 6 | src/data/d1ProviderConfigAdapter.ts
 * platformConfig | 790-798 | 9 | src/data/d1ProviderConfigAdapter.ts
 * platformConfigs | 799-805 | 7 | src/data/d1ProviderConfigAdapter.ts
 * platformRoutes | 806-812 | 7 | src/data/d1ProviderConfigAdapter.ts
 * platformTransition | 813-824 | 12 | src/data/providerConfigPorts.ts transitionProviderViaPort
 * platformCaptureDeps | 825-839 | 15 | src/data/buildDataProviderPorts.ts capture adapter
 * getOrm | 840-852 | 13 | src/agents/orchestrator/autopilot.ts
 * claimScheduledExecution | 853-877 | 25 | src/services/screenerStageServices.ts
 * recordOwner | 878-890 | 13 | src/workflows/screenRunAspects.ts
 * userLogin | 891-907 | 17 | src/a2a/reportAssetDispatch.ts
 * taskStore | 908-942 | 35 | src/agents/research-agent.ts
 * taskLedger | 943-960 | 18 | src/agents/research-agent.ts
 * onStart | 961-982 | 22 | src/actors/thinkAdapter.ts
 * createScreenerTask | 983-993 | 11 | src/services/screenerTaskLedger.ts (ledger create)
 * beginScreenerTask | 994-1000 | 7 | src/services/screenerTaskLedger.ts
 * heartbeatScreenerTask | 1001-1004 | 4 | src/services/screenerTaskLedger.ts
 * completeScreenerTask | 1005-1019 | 15 | src/services/screenerTaskLedger.ts
 * failScreenerTask | 1020-1032 | 13 | src/services/screenerTaskLedger.ts
 * cancelScreenerTask | 1033-1036 | 4 | src/supra/suprares/gateway/screenerGateways.ts
 * getScreenerTask | 1037-1040 | 4 | src/supra/suprares/gateway/screenerGateways.ts
 * listScreenerTasks | 1041-1045 | 5 | src/api/v2/routes/marketDataRoutes.ts
 * findStaleScreenerTasks | 1046-1052 | 7 | src/supra/suprares/gateway/screenerGateways.ts
 * sweepStaleScreenerTasks | 1053-1071 | 19 | src/agents/orchestrator.ts
 * recoverInterruptedScreenerTasks | 1072-1078 | 7 | src/supra/suprares/gateway/screenerGateways.ts
 * pruneExpiredScreenerTasks | 1079-1100 | 22 | src/agents/orchestrator.ts
 * screenRunLock | 1101-1125 | 25 | src/data/createScreenRunLockPorts.ts
 * userRequestQuotaAsync | 1126-1159 | 34 | src/data/d1QuotaAdapter.ts createD1QuotaPort
 * userRequestQuotaPolicy | 1160-1180 | 21 | src/supra/supraset/core quota policy + resolveUserRequestQuota
 * getUserRequestQuotaUsage | 1181-1205 | 25 | src/security/userRequestQuota.ts
 * chargeScreenQuota | 1206-1226 | 21 | src/supra/suprares/gateway/screenerA2aGateways.ts
 * listUserRequestQuotaOverrides | 1227-1246 | 20 | src/server/routes/auth.ts quotaPort().listOverrides
 * grantUserRequestQuotaOverride | 1247-1271 | 25 | src/server/routes/auth.ts quotaPort().grantOverride
 * isScreenRunning | 1272-1298 | 27 | src/services/screenRunLock.ts
 * handleA2A | 1299-1321 | 23 | src/a2a/meshCredentials.ts
 * runScreen | 1322-1434 | 113 | src/agents/nlq/execution.ts
 * runScreenInner | 1435-2081 | 647 | src/services/scheduledTasks.ts
 * ensureScreenerEngineState | 2082-2155 | 74 | src/services/screenerStageServices.ts ensureStageState
 * beatScreenerEngineState | 2156-2180 | 25 | src/services/screenerTaskLedger.ts heartbeat
 * bindScreenerQuoteDeps | 2181-2369 | 189 | src/data/buildDataProviderPorts.ts via screenerStageServices feed stage
 * bindScreenerHistoryDeps | 2370-2398 | 29 | src/data/buildDataProviderPorts.ts via screenerStageServices feed stage
 * screenFeedStage | 2399-2600 | 202 | src/services/screenerPipelineJobs.ts
 * screenGatherStage | 2601-2710 | 110 | src/services/screenerPipelineJobs.ts
 * screenGoalStage | 2711-2774 | 64 | src/services/screenerPipelineJobs.ts
 * screenAnalysisStage | 2775-2878 | 104 | src/services/screenerPipelineJobs.ts
 * screenStoreStage | 2879-3036 | 158 | src/services/storePipelineJobs.ts
 * screenServeStage | 3037-3079 | 43 | src/services/screenerPipelineJobs.ts
 * screenDeliverStage | 3080-3125 | 46 | src/services/screenerPipelineJobs.ts
 * buildGoalUniverseDeps | 3126-3180 | 55 | generic goal nodes src/services/screenerPipelineJobs.ts
 * tradeService | 3181-3184 | 4 | src/agents/orchestrator/meshOptionsStageControlGateway.ts
 * buildGoalOptionsLegDeps | 3185-3295 | 111 | generic goal options node src/services/screenerPipelineJobs.ts
 * runGoalScreenOnEngine | 3296-3378 | 83 | src/services/screenerPipelineJobs.ts
 * chargeGoalScreenQuota | 3379-3390 | 12 | src/services/screenerPipelineJobs.ts
 * runGoalStockLeg | 3391-3420 | 30 | src/services/goalDrivenScreen.ts
 * runGoalOptionsLeg | 3421-3459 | 39 | src/services/goalDrivenScreen.ts
 * generateGoalScreenArtifacts | 3460-3486 | 27 | src/services/screenerPipelineJobs.ts
 * runGoalScreen | 3487-3794 | 308 | src/agents/orchestrator/schedulerCensus.ts
 * getLatest | 3795-3799 | 5 | src/agents/orchestrator/researchPublish.ts
 * getHistory | 3800-3822 | 23 | src/agents/researchA2aDispatch.ts
 * runShardedRetired5828 | 3823-3844 | 22 | src/server/routes/handlers/etradeBrokerScreen.ts
 * getPdfAssetViaSupraDoc | 3845-3856 | 12 | src/supra/supradoc/fetch.ts fetchSupraDocArtifact
 * getLatestPdf | 3857-3866 | 10 | src/supra/suprares/gateway/screenerGateways.ts
 * getPdfByKey | 3867-3876 | 10 | src/agents/orchestrator.ts
 * getLatestXlsx | 3877-3884 | 8 | src/supra/suprares/gateway/screenerGateways.ts
 * getXlsxByKey | 3885-3895 | 11 | src/services/screenerFollowupDelivery.ts
 * getCsvByKey | 3896-3903 | 8 | src/services/screenerFollowupDelivery.ts
 * getLatestCsv | 3904-3914 | 11 | src/supra/suprares/gateway/screenerGateways.ts
 * getGoalScreenArtifactByKey | 3915-3926 | 12 | src/server/routes/handlers/screenerResearch.ts
 * getLatestOptionsPdf | 3927-3937 | 11 | src/server/routes/handlers/screenerResearch.ts
 * getDiscoveryReportByKey | 3938-3945 | 8 | src/server/routes/handlers/etradeOptionsDiscoveryReport.ts
 * getOptionsPdfByKey | 3946-3959 | 14 | src/agents/orchestrator.ts
 * generateAndStoreOptionsXlsx | 3960-3980 | 21 | src/server/routes/handlers/etradeOptionsScreen.ts
 * getOptionsXlsxByKey | 3981-3992 | 12 | src/server/routes/handlers/etradeOptionsScreen.ts
 * generateAndStoreOptionsCsv | 3993-4011 | 19 | src/server/routes/handlers/etradeOptionsScreen.ts
 * getOptionsCsvByKey | 4012-4019 | 8 | src/server/routes/handlers/etradeOptionsScreen.ts
 * getLatestOptionsCsv | 4020-4025 | 6 | src/server/routes/handlers/screenerResearch.ts
 * getLatestOptionsXlsx | 4026-4039 | 14 | src/server/routes/handlers/screenerResearch.ts
 * generateAndStoreStrategyReport | 4040-4132 | 93 | src/agents/research-agent.ts
 * persistRun | 4133-4210 | 78 | src/agents/orchestrator/reportDispatch.ts
 * consumeQueuedAnalysisDone | 4211-4289 | 79 | src/server/routes/queue.ts
 * emitStageBoundary | 4290-4338 | 49 | src/workflows/stageBoundaryEmitter.ts
 * recordQueuedStageBoundary | 4339-4383 | 45 | src/server/routes/queue.ts
 * generateRunPdf | 4384-4437 | 54 | src/services/stockReportArtifacts.ts
 * regenerateLatestReport | 4438-4468 | 31 | src/server/routes/handlers/screenerResearch.ts
 */
export {};
