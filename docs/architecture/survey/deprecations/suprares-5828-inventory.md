---
type: survey
status: snapshot
domains: [deprecations, application]
capabilities: [SupraFlo, SupraRec, SupraRes, SupraTik]
issue: "#5828"
adr: []
---

# SupraRes — ScreenerAgent deprecation inventory (#5828)
Base: branch feat/5828-screener-agent-deprecation, main d16b62b22. Agent file: src/agents/screener-agent.ts, 4471 lines, class at :685 extending PortThink. Method follows docs/architecture/solution/suprares-5828-screener-agent-deprecation-solution.md section 4: one row per item, one disposition per row — LIVE (live home named with file evidence), DEAD (no caller, evidence named, removed with the class), MISSING (needed, build named with owning capability and lane, inside the one PR). Owner rulings applied: one PR, no slices, no dependency remaining, no data migration, DO tables deleted, reports from SupraFlo/R2, latest/history from D1 run records, PayPerUse deterministic in D1 decoupled from A2A.
## Counts
| Item | Count |
|---|---|
| Public methods inventoried | 59 |
| LIVE (live home exists) | 24 |
| DEAD (removed with class) | 17 |
| MISSING (build inside the one PR) | 18 |
| Private methods inventoried | 27 |
| Exported types inventoried | 21 |
| Exported values besides the class | 1 (loadPortfolioBook re-export :683) |
| DO SQLite tables reached through the agent | 4 named tables plus provider platform tables (section 3) |
| DO KV and blob key families | 10 (section 3) |
| Config and binding items | 14 (section 4) |
| Usage files mentioning ScreenerAgent / screener-agent / SCREENER_AGENT | 289 total: 111 src, 178 tests |
| src files importing from screener-agent | 24 |
| src files naming SCREENER_AGENT | 9 |

Grep basis: `grep -rnE 'SCREENER_AGENT|ScreenerAgent|screener-agent' src tests --include='*.ts' --include='*.tsx' -l` gives 289 files (111 src, 178 tests) on this base. The design record counted 46 src files on main 467c77719; the 111 count here includes comment and string mentions, and section 5 groups every file so the compiler proof in design section 9 gate 2 remains the deciding check.

## 1. Public methods

| Method | Line | Capability | Lane | Disposition | Evidence / home / build |
|---|---|---|---|---|---|
| claimScheduledExecution | 843 | SupraTik | CFO SupraTech | DEAD | Zero src callers outside the class; D1 slot claim lives at src/services/screenerStageServices.ts:171 claimScheduledSlot, called at :215, on mas_delivery_claims via createD1DeliveryClaims |
| onStart | 951 | SupraRec | CDO | DEAD | DO lifecycle hook only; recovery duty moves to the D1 task ledger sweep (sweepStaleScreenerTasks row); no external caller exists by construction |
| createScreenerTask | 973 | SupraRec | CDO | LIVE | D1 ledger: src/data/d1ScreenerTaskStoreAdapter.ts:51 D1ScreenerTaskStore, src/services/screenerTaskLedger.ts:208 ScreenerTaskLedger; engine stage state creates/begins at src/services/screenerStageServices.ts:122 ensureStageState |
| beginScreenerTask | 984 | SupraRec | CDO | LIVE | Same D1 ledger home as createScreenerTask; ensureStageState src/services/screenerStageServices.ts:122 |
| heartbeatScreenerTask | 991 | SupraRec | CDO | LIVE | ScreenerTaskLedger src/services/screenerTaskLedger.ts:208 over D1ScreenerTaskStore src/data/d1ScreenerTaskStoreAdapter.ts:51 |
| completeScreenerTask | 995 | SupraRec | CDO | LIVE | ScreenerTaskLedger src/services/screenerTaskLedger.ts:208 over D1 store src/data/d1ScreenerTaskStoreAdapter.ts:51 |
| failScreenerTask | 1010 | SupraRec | CDO | LIVE | ScreenerTaskLedger src/services/screenerTaskLedger.ts:208 over D1 store src/data/d1ScreenerTaskStoreAdapter.ts:51 |
| cancelScreenerTask | 1023 | SupraRec | CDO | DEAD | Zero src callers outside the class (grep .cancelScreenerTask); ledger transition remains available in src/services/screenerTaskLedger.ts:208 if a door needs it |
| getScreenerTask | 1027 | SupraRec | CDO | DEAD | Zero src callers outside the class; A2A reads listScreenerTasks instead (src/agents/screenerA2aDispatch.ts:449) |
| listScreenerTasks | 1031 | SupraRec | CDO | LIVE | Caller src/agents/screenerA2aDispatch.ts:437,449; home D1ScreenerTaskStore src/data/d1ScreenerTaskStoreAdapter.ts:51 filtered by service login in the A2A shell (section 7) |
| findStaleScreenerTasks | 1036 | SupraRec | CDO | DEAD | Zero src callers outside the class; sweepStaleScreenerTasks is the called entry (src/agents/orchestrator.ts:2035) |
| sweepStaleScreenerTasks | 1043 | SupraRec | CDO | LIVE | Caller src/agents/orchestrator.ts:2035 re-points to ScreenerTaskLedger src/services/screenerTaskLedger.ts:208 over D1 store src/data/d1ScreenerTaskStoreAdapter.ts:51 |
| recoverInterruptedScreenerTasks | 1062 | SupraRec | CDO | DEAD | Only caller is onStart in the same class (:951); D1 ledger sweep covers interrupted records |
| pruneExpiredScreenerTasks | 1069 | SupraRec | CDO | LIVE | Caller src/agents/orchestrator.ts:2058; retention in ScreenerTaskLedger src/services/screenerTaskLedger.ts:208 (DEFAULT_RETENTION_MS :130) over D1 store |
| getUserRequestQuotaUsage | 1171 | SupraPay | CFO SupraTech | LIVE | getUserRequestQuotaUsageAsync src/security/userRequestQuota.ts (imported :51) over createD1QuotaPort src/data/d1QuotaAdapter.ts (imported :45); iaaa_user_quotas src/data/drizzleSchema.ts:891 |
| chargeScreenQuota | 1196 | SupraPay | CFO SupraTech | LIVE | checkAndChargeUserRequestQuotaAsync src/security/userRequestQuota.ts:50 over D1 quota port; engine gate seam src/workflows/runStockScreenViaEngine.ts:595, A2A gate src/agents/screenerA2aDispatch.ts:316 |
| listUserRequestQuotaOverrides | 1217 | SupraPay | CFO SupraTech | LIVE | UserRequestQuotaAsyncPort.listOverrides src/data/userRequestQuotaPorts.ts over createD1QuotaPort; admin door re-points from the class to the port |
| grantUserRequestQuotaOverride | 1237 | SupraPay | CFO SupraTech | LIVE | validateQuotaOverrideInput + port.grantOverride (src/security/userRequestQuota.ts:54, src/data/userRequestQuotaPorts.ts) over D1; audited row in D1 quota tables |
| isScreenRunning | 1262 | SupraTik | CFO SupraTech | MISSING | Caller src/services/scheduledTasks.ts:1399 probes the DO lock and skips scheduled sharded screens on a hit. Build: delete the probe; scheduled admission is the D1 slot claim src/services/screenerStageServices.ts:171 plus engine idempotent start. A2A gate src/agents/screenerA2aDispatch.ts:316 drops this gate, keeps chargeScreenQuota |
| handleA2A | 1289 | SupraVia | CTO | MISSING | Dispatch logic exists src/agents/screenerA2aDispatch.ts:61 operations, :454 dispatchScreenerA2A. Build: Worker service dispatch shell in section 7 replacing src/a2a/index.ts:112 stub.handleA2A and src/a2a/resolution.ts:79 SCREENER_AGENT binding |
| runScreen | 1326 | SupraFlo | CFO SupraTech | DEAD | Retired in place: class comment :1313 names runStockScreenViaEngine src/workflows/runStockScreenViaEngine.ts:666 on JobPipelineWorkflow; no live caller routes through the method |
| bindScreenerQuoteDeps | 2185 | SupraTap | CIO SupraRes | DEAD | Only caller is runScreenInner :1632 in the retired path; stage services bind provider deps in src/services/screenerStageServices.ts:202 screenFeedStage |
| bindScreenerHistoryDeps | 2374 | SupraTap | CIO SupraRes | DEAD | Only caller is runScreenInner :1652 in the retired path; history deps bind inside stage services src/services/screenerStageServices.ts:202 |
| screenFeedStage | 2403 | SupraRes | CIO SupraRes | LIVE | src/services/screenerStageServices.ts:202, bound at src/supra/supraflo/adapters/screenerPipelineJobs.ts:2338 createScreenerStageServices, called :1169 |
| screenGatherStage | 2605 | SupraRes | CIO SupraRes | LIVE | src/services/screenerStageServices.ts:362; pipeline call src/supra/supraflo/adapters/screenerPipelineJobs.ts:1190 |
| screenGoalStage | 2715 | SupraRes | CIO SupraRes | DEAD | Workflow residency refuses the legacy dispatch by name src/services/screenerStageServices.ts:510; goal composition runs on generic nodes (#6072-#6074 per that error text) |
| screenAnalysisStage | 2779 | SupraRes | CIO SupraRes | LIVE | src/services/screenerStageServices.ts:440; pipeline call src/supra/supraflo/adapters/screenerPipelineJobs.ts:1209 |
| screenStoreStage | 2883 | SupraDoc | CEO SupraDoc | LIVE | src/services/screenerStageServices.ts:516; pipeline call src/supra/supraflo/adapters/screenerPipelineJobs.ts:1596; artifact write through SupraDoc writer src/supra/supradoc/writer.ts:70 |
| screenServeStage | 3041 | SupraDoc | CEO SupraDoc | LIVE | src/services/screenerStageServices.ts:665; pipeline call src/supra/supraflo/adapters/screenerPipelineJobs.ts:1611; serve seam src/supra/supradoc/serve.ts:30 |
| screenDeliverStage | 3084 | SupraPub | CLO SupraPub | LIVE | src/services/screenerStageServices.ts:699; pipeline call src/supra/supraflo/adapters/screenerPipelineJobs.ts:1631; delivery adapters src/supra/suprapub/adapters/screenerSlackDelivery.ts, deliver src/supra/suprapub/deliver.ts |
| runGoalScreenOnEngine | 3300 | SupraRes | CIO SupraRes | DEAD | Zero src callers outside the class; generic goal nodes replace it (src/services/screenerStageServices.ts:510 error text); entry is runGoalScreenViaEngine src/workflows/runGoalScreenViaEngine.ts:119 |
| chargeGoalScreenQuota | 3383 | SupraPay | CFO SupraTech | LIVE | src/services/screenerStageServices.ts:738 over createD1QuotaPort; pipeline call src/supra/supraflo/adapters/screenerPipelineJobs.ts:1273 |
| runGoalStockLeg | 3395 | SupraRes | CIO SupraRes | DEAD | Port implementation refuses by name src/services/screenerStageServices.ts:765; leg runs on generic nodes (#6073 per that error text) |
| runGoalOptionsLeg | 3425 | SupraRes | CIO SupraRes | DEAD | Port implementation refuses by name src/services/screenerStageServices.ts:771; leg runs on generic nodes (#6074); pipeline comment src/supra/supraflo/adapters/screenerPipelineJobs.ts:1426 |
| generateGoalScreenArtifacts | 3464 | SupraDoc | CEO SupraDoc | LIVE | src/services/screenerStageServices.ts:777 generateAndStoreGoalScreenArtifacts over R2 REPORTS_BUCKET; pipeline call src/supra/supraflo/adapters/screenerPipelineJobs.ts:1561 |
| runGoalScreen | 3491 | SupraFlo | CFO SupraTech | DEAD | Port implementation refuses by name src/services/screenerStageServices.ts:732; entry runGoalScreenViaEngine src/workflows/runGoalScreenViaEngine.ts:119; A2A comment src/agents/screenerA2aDispatch.ts:403 |
| getLatest | 3799 | SupraRec | CDO | MISSING | Reads DO key screener:latest (:662, :3800). Build: D1 latest reader over job run records, service-login filtered for A2A (caller src/agents/screenerA2aDispatch.ts:444); merge logic exists src/services/runSummaries.ts, reports handler src/server/routes/handlers/reports.ts:1460 |
| getHistory | 3804 | SupraRec | CDO | MISSING | Reads DO key screener:history (:665, :3805). Build: D1 history reader over job run records, service-login filtered for A2A (caller src/agents/screenerA2aDispatch.ts:446); mergeRunSummaries src/services/runSummaries.ts |
| runShardedRetired5828 | 3827 | SupraFlo | CFO SupraTech | DEAD | Name records retirement; zero live callers, only comments src/server/routes/handlers/etradeBrokerScreen.ts:257 and marketDataResearch.ts:533; sharding is JobPipelineWorkflow |
| getLatestPdf | 3861 | SupraDoc | CEO SupraDoc | LIVE | fetchSupraDocArtifact src/supra/supradoc/fetch.ts:69 already serves the R2 fallback (:3849 getPdfAssetViaSupraDoc); door re-points to fetch with the latest key from D1 run record |
| getPdfByKey | 3871 | SupraDoc | CEO SupraDoc | LIVE | fetchSupraDocArtifact src/supra/supradoc/fetch.ts:69; callers src/agents/orchestrator.ts:1261, src/server/routes/handlers/etradeOptionsScreen.ts:647 re-point to the fetch seam |
| getLatestXlsx | 3881 | SupraDoc | CEO SupraDoc | MISSING | getReportPdf src/services/reportBlobStore.ts:178 needs DO meta storage. Build: SupraDoc fetch by key for xlsx plus latest-pointer resolution from the D1 run record (fetch.ts:69 covers pdf keys today) |
| getXlsxByKey | 3889 | SupraDoc | CEO SupraDoc | MISSING | Caller src/services/screenerFollowupDelivery.ts:228. Build: SupraDoc fetch by key for xlsx in src/supra/supradoc/fetch.ts, R2 direct, no DO meta |
| getCsvByKey | 3900 | SupraDoc | CEO SupraDoc | MISSING | Caller src/services/screenerFollowupDelivery.ts:230. Build: SupraDoc fetch by key for csv in src/supra/supradoc/fetch.ts |
| getLatestCsv | 3908 | SupraDoc | CEO SupraDoc | MISSING | Build: SupraDoc fetch for csv plus latest-pointer resolution from the D1 run record, as getLatestXlsx |
| getGoalScreenArtifactByKey | 3919 | SupraDoc | CEO SupraDoc | MISSING | Caller src/server/routes/handlers/screenerResearch.ts:924. Build: SupraDoc fetch by key covering goal artifact keys in src/supra/supradoc/fetch.ts |
| getLatestOptionsPdf | 3931 | SupraDoc | CEO SupraDoc | LIVE | fetchSupraDocArtifact src/supra/supradoc/fetch.ts:69 fallback at :3935; caller src/server/routes/handlers/screenerResearch.ts:1018 re-points to fetch |
| getDiscoveryReportByKey | 3942 | SupraDoc | CEO SupraDoc | MISSING | Caller src/server/routes/handlers/etradeOptionsDiscoveryReport.ts:30. Build: SupraDoc fetch by key covering discovery keys in src/supra/supradoc/fetch.ts |
| getOptionsPdfByKey | 3950 | SupraDoc | CEO SupraDoc | LIVE | fetchSupraDocArtifact src/supra/supradoc/fetch.ts:69; callers src/agents/orchestrator.ts:1265, screenerResearch.ts:1017 re-point to fetch |
| generateAndStoreOptionsXlsx | 3964 | SupraDoc | CEO SupraDoc | MISSING | Callers src/server/routes/handlers/etradeOptionsScreen.ts:694, src/workflows/manualOptionsScreen.ts via getScreenerAgent. Generation exists (optionsReportXlsx import :3976); build: store through writeSupraDocReport src/supra/supradoc/writer.ts:70 to R2, key recorded in D1, no putReportPdf DO meta (:3978) |
| getOptionsXlsxByKey | 3985 | SupraDoc | CEO SupraDoc | MISSING | Callers etradeOptionsScreen.ts:698, screenerResearch.ts:961. Build: SupraDoc fetch by key for options xlsx |
| generateAndStoreOptionsCsv | 3997 | SupraDoc | CEO SupraDoc | MISSING | Caller etradeOptionsScreen.ts:715. Generation exists (screenerReportCsv import :4011); build: store through writeSupraDocReport src/supra/supradoc/writer.ts:70 |
| getOptionsCsvByKey | 4016 | SupraDoc | CEO SupraDoc | MISSING | Callers etradeOptionsScreen.ts:719, screenerResearch.ts:990. Build: SupraDoc fetch by key for options csv |
| getLatestOptionsCsv | 4024 | SupraDoc | CEO SupraDoc | MISSING | Caller screenerResearch.ts:990. Build: SupraDoc fetch plus latest pointer from D1 run record |
| getLatestOptionsXlsx | 4030 | SupraDoc | CEO SupraDoc | MISSING | Caller screenerResearch.ts:961. Build: SupraDoc fetch plus latest pointer from D1 run record |
| generateAndStoreStrategyReport | 4044 | SupraDoc | CEO SupraDoc | MISSING | Callers etradeOptions.ts:735, etradeOptionsScreen.ts:865. Generation exists (strategy report imports :4051); build: store pdf/xlsx/csv through writeSupraDocReport src/supra/supradoc/writer.ts:70, keys in D1 |
| consumeQueuedAnalysisDone | 4215 | SupraQue | CTO | DEAD | Worker consumer exists: consumeQueuedAnalysisDoneInWorker src/server/routes/queue.ts:126, called :802; zero src callers of the class method outside comments |
| recordQueuedStageBoundary | 4343 | SupraQue | CTO | DEAD | Worker function exists: recordQueuedStageBoundary src/server/routes/queue.ts:181, called :837; zero src callers of the class method outside comments |
| regenerateLatestReport | 4442 | SupraDoc | CEO SupraDoc | MISSING | Caller screenerResearch.ts:823; reads DO screener:latest (:4448). Build: regenerate from the D1 latest run record through generateReport src/supra/supradoc/engine.ts:71 and writeSupraDocReport writer.ts:70, updating the D1 artifact key |

## 2. Private methods, exported types, exported values

### Private methods and fields

Fields: orm :686, screenerEngineStates :695, dataProviderPortsPromise :705, otelMetricsRecorderCache :730, OWNER_STORAGE_KEY :861, screenRunLockCache :1082, userRequestQuotaAsyncCache :1101. Each field deletes with the class; caches become module state in the owning service named in the method rows.

| Method | Line | Capability | Lane | Home |
|---|---|---|---|---|
| dataProviderPorts | 712 | SupraTap | CIO SupraRes | buildDataProviderPorts src/data/buildDataProviderPorts.ts:147 import; D1 adapters when bound |
| quotaMetricsRecorder | 732 | SupraPay | CFO SupraTech | createOtelMetrics src/observability/otelMetricsProvider.ts:57; recorder cache becomes module state in the quota service |
| quotaMetricsOnCharge | 760 | SupraPay | CFO SupraTech | onCharge hook passed to checkAndChargeUserRequestQuotaAsync; moves with chargeScreenQuota |
| platformBootstrap | 774 | SupraTap | CIO SupraRes | D1ProviderConfigAdapter.bootstrapDataProviders when bound; DO fallback bootstrapDataProviders(ctx.storage.sql) :777 deletes |
| platformConfig | 780 | SupraTap | CIO SupraRes | D1 provider config adapter; DO fallback getProviderConfig(ctx.storage.sql) :786 deletes |
| platformConfigs | 789 | SupraTap | CIO SupraRes | D1 provider config adapter; DO fallback :793 deletes |
| platformRoutes | 796 | SupraTap | CIO SupraRes | D1 provider config adapter; DO fallback :800 deletes |
| platformTransition | 803 | SupraTap | CIO SupraRes | transitionProviderViaPort; DO fallback :812 deletes |
| platformCaptureDeps | 815 | SupraTap | CIO SupraRes | D1ProviderCaptureAdapter; sql/blobStorage DO fields :823-824 delete |
| getOrm | 830 | SupraRec | CDO | DatabaseORM over ctx.storage.sql :838; no initializeSchema call (src/data/ormSchema.ts:43); deletes with the class, ETradeService takes D1 ports |
| recordOwner | 868 | SupraWho | CISO | Writes screener:owner-login :870; identity arrives as validated context per call, no stored owner |
| userLogin | 881 | SupraWho | CISO | Reads screener:owner-login :882 and instance name; replaced by SupraWho context login, service identity getServiceUserLogin src/security/serviceIdentity.ts:29 |
| taskStore | 898 | SupraRec | CDO | DO KV adapter screener:task:/screener:idem: :899-932; replaced by D1ScreenerTaskStore src/data/d1ScreenerTaskStoreAdapter.ts:51 |
| taskLedger | 933 | SupraRec | CDO | ScreenerTaskLedger over the D1 store |
| screenRunLock | 1091 | SupraTik | CFO SupraTech | createScreenRunLockPort over ctx.storage.sql :1094; deletes with isScreenRunning probe, D1 slot claim governs |
| userRequestQuotaAsync | 1116 | SupraPay | CFO SupraTech | createD1QuotaPort over AGENT_DB :1120; fail-closed stub retained in the quota service |
| userRequestQuotaPolicy | 1150 | SupraPay | CFO SupraTech | readUserRequestQuotaSettingsFromStore src/supra/supraflo/config/quotaPolicy.ts:47 plus resolveUserRequestQuota; moves with quota service, config in SupraSet |
| runScreenInner | 1439 | SupraRes | CIO SupraRes | Retired runScreen body; stage services src/services/screenerStageServices.ts:200 carry the live logic |
| ensureScreenerEngineState | 2086 | SupraFlo | CFO SupraTech | ensureStageState src/services/screenerStageServices.ts:122 |
| beatScreenerEngineState | 2160 | SupraRec | CDO | Task heartbeat through D1 ledger; SCREENER_HEARTBEAT_MIN_MS :664 becomes SupraSet config |
| buildGoalUniverseDeps | 3130 | SupraRes | CIO SupraRes | Generic goal nodes; DO sql/storage fields :3143-3144 delete |
| tradeService | 3185 | SupraTap | CIO SupraRes | ETradeService construction with D1 ports, no getOrm |
| buildGoalOptionsLegDeps | 3189 | SupraRes | CIO SupraRes | Generic goal options node; DO storage/claims :3254-3256 delete, claims in D1 mas_stage_claims |
| getPdfAssetViaSupraDoc | 3849 | SupraDoc | CEO SupraDoc | fetchSupraDocArtifact src/supra/supradoc/fetch.ts:69 is the home |
| persistRun | 4137 | SupraRec | CDO | Writes screener:latest/history :4158-4162; D1 run record write in the store stage src/services/screenerStageServices.ts:516 |
| emitStageBoundary | 4294 | SupraQue | CTO | Stage boundary publish to SCREENER_EVENTS queue; Worker emitter src/workflows/stageBoundaryEmitter.ts |
| generateRunPdf | 4388 | SupraDoc | CEO SupraDoc | generateReport src/supra/supradoc/engine.ts:71 plus writeSupraDocReport writer.ts:70 |

### Exported types

Every type moves to the owning capability ports folder (Flex structure, design section 6); consumers import the barrel, nothing imports from the deprecated file. ScreenerAgentPort renames to the SupraRes stage-services port name in src/supra/suprares/ports/; its runGoalScreen, runGoalStockLeg, runGoalOptionsLeg members delete with the DEAD rows, screenGoalStage member deletes, remaining members keep their shapes.

| Type | Line | Capability | Lane |
|---|---|---|---|
| ScreenerRunRequest | 189 | SupraRes | CIO SupraRes |
| ScreenerQuoteDepsBundle | 300 | SupraTap | CIO SupraRes |
| ScreenerEngineRunState | 308 | SupraFlo | CFO SupraTech |
| ScreenerFeedStageInput | 329 | SupraRes | CIO SupraRes |
| ScreenerFeedStageOutput | 339 | SupraRes | CIO SupraRes |
| ScreenerGatherStageInput | 358 | SupraRes | CIO SupraRes |
| ScreenerGatherStageOutput | 366 | SupraRes | CIO SupraRes |
| ScreenerGoalRunner | 390 | SupraRes | CIO SupraRes |
| ScreenerAnalysisStageInput | 407 | SupraRes | CIO SupraRes |
| ScreenerGoalStageInput | 413 | SupraRes | CIO SupraRes |
| ScreenerAnalysisStageOutput | 420 | SupraRes | CIO SupraRes |
| ScreenerStoreDoor | 431 | SupraDoc | CEO SupraDoc |
| ScreenerStoreStageInput | 435 | SupraDoc | CEO SupraDoc |
| ScreenerStoreStageOutput | 442 | SupraDoc | CEO SupraDoc |
| ScreenerServeStageInput | 451 | SupraDoc | CEO SupraDoc |
| ScreenerServeStageOutput | 455 | SupraDoc | CEO SupraDoc |
| ScreenerDeliverDoor | 463 | SupraPub | CLO SupraPub |
| ScreenerDeliverStageInput | 479 | SupraPub | CLO SupraPub |
| ScreenerDeliverStageOutput | 494 | SupraPub | CLO SupraPub |
| ScreenerAgentPort | 503 | SupraRes | CIO SupraRes |
| ScreenerRunResult | 528 | SupraRec | CDO |

Exported value loadPortfolioBook :683 re-exports src/services/portfolioBook.ts; consumers import that module through its SupraRes home, the re-export deletes. Class ScreenerAgent :685 renames to screener-agent.deprecated.ts frozen with header and deprecation-ledger entry after gates 1-4 of design section 9, then deleted_classes removes the namespace.

## 3. DO tables, SQLite schema, KV keys

The agent file contains zero CREATE TABLE statements. Tables reach the instance through helpers over ctx.storage.sql. Every table and key below deletes with the class under deleted_classes; no migration, no backfill, history frozen and unread per owner ruling. D1 replacements name the live record home.

| Storage item | Reached via | Disposition | D1 / R2 replacement |
|---|---|---|---|
| screen_run_locks table | createScreenRunLockPort src/data/createScreenRunLockPorts.ts over ctx.storage.sql :1094; schema src/data/drizzleSchema.ts:4937 | Delete with class | None: probe deleted (isScreenRunning MISSING row); admission is the D1 slot claim on mas_delivery_claims, screenerStageServices.ts:171 |
| mas_stage_claims table (DO copy) | createSqlStageClaimStore src/data/stageClaimsStore.ts:36,47 over ctx.storage.sql :3256, :4364; schema drizzleSchema.ts:5251 | Delete DO copy | D1 mas_stage_claims through the data layer, drizzle schema single source |
| Provider platform tables (provider configs, capability routes, captures) | bootstrapDataProviders / getProviderConfig / listCapabilityRoutes over ctx.storage.sql :777-824 when D1 ports unbound | Delete DO copies | D1ProviderConfigAdapter and D1ProviderCaptureAdapter via buildDataProviderPorts src/data/buildDataProviderPorts.ts; unbound AGENT_DB fails closed by name instead of DO fallback |
| mas_* ORM tables (mas_messages, mas_events, mas_memory, mas_referrals, mas_ads, mas_watchlists, mas_transactions, mas_promotions; ORM-only mas_categories, mas_external_ads, webhook_replay_nonces, mas_trades, mas_options_chain_cache) | DatabaseORM over ctx.storage.sql :838, getOrm :830 | Delete with class; agent never calls initializeSchema and writes no mas_reports rows (src/data/ormSchema.ts:43-48), so no guaranteed schema exists in screener instances | D1 tables of the same names under drizzleSchema.ts where the concern lives; ETradeService consumes D1 ports |
| screener:latest KV | LATEST_KEY :662, write :4158, read :3800, :4448 | Delete | D1 job run records; latest reader build in getLatest row |
| screener:history KV | HISTORY_KEY :665, write :4161, read :3805 | Delete | D1 job run records; history reader build in getHistory row |
| screener:owner-login KV | OWNER_STORAGE_KEY :861, write :870, read :882 | Delete | SupraWho validated context per call; service identity from getServiceUserLogin |
| screener:task:* and screener:idem:* KV | taskStore :898-932 | Delete | D1ScreenerTaskStore src/data/d1ScreenerTaskStoreAdapter.ts:51 |
| screening:scheduled:last-slot:* KV | claimScheduledExecution :843-859 | Delete | D1 mas_delivery_claims slot claim screenerStageServices.ts:171 |
| screener:pdf:* and screener:latest.pdf KV meta | PDF_KEY_PREFIX :668, PDF_LATEST_KEY :669, putReportPdf/getReportPdf reportBlobStore.ts:146,178 | Delete meta; R2 bodies stay | R2 through fetchSupraDocArtifact src/supra/supradoc/fetch.ts:69; key and file name recorded in D1 run record |
| screener:latest.xlsx, screener:latest.csv KV meta | :671-672 | Delete | R2 bodies stay; latest pointer from D1 run record (MISSING rows) |
| options:latest.pdf, options:xlsx:*, options:latest.xlsx, options:latest.csv KV meta | :677-681 | Delete | R2 bodies stay; SupraDoc fetch by key build (MISSING rows) |
| Stage boundary summary keys | emitStageBoundary :4294, storage put :4304, queue publish SCREENER_EVENTS | Delete | Worker queue consumer src/server/routes/queue.ts:181 records boundaries; artifact existence checked in R2 |
| Analysis-done artifact keys | consumeQueuedAnalysisDone :4215, storage put of generated result | Delete | Worker consumer queue.ts:126 writes through SupraDoc writer to R2 |
| Capture blobs | platformCaptureDeps blobStorage ctx.storage :824 | Delete | D1ProviderCaptureAdapter plus R2 capture store |

## 4. Configuration and bindings

| Item | Location | Disposition |
|---|---|---|
| SCREENER_AGENT Durable Object binding, class ScreenerAgent | wrangler.jsonc:163 | Remove binding in the same change as deleted_classes |
| Migration v4 new_sqlite_classes ScreenerAgent | wrangler.jsonc:221 | Historical entry stays; new tag v17 (next after v16 wrangler.jsonc:264) carries deleted_classes: ["ScreenerAgent"] |
| Env field SCREENER_AGENT: DurableObjectNamespace | src/types.ts:175 | Remove; compiler proof gate |
| Class export chain | src/server/exports.ts:59, src/server.ts:93, src/containerWorkerEntry.ts:21 | Remove all three re-exports |
| Instance naming resolveScreenerAgentName, screener:<login> / default | src/agents/screenerAgentName.ts:28 | Delete module; identity is SupraWho context, service login for A2A |
| SCREENER_ND_AGENT_CLASS = "ScreenerAgent" | src/config/screenerModes.ts:72 | Repoint the non-deterministic mode gate to the SupraRes capability identity in SupraSet config; class name leaves config |
| SCREENER_ND_MODE switch and screener_nd_mode setting key | src/config/screenerModes.ts:65,81; src/config/environment.ts:283,697 | Keep the mode switch as SupraSet config (agent.screenerNdMode in environment.config.json); per-class setting key becomes per-capability |
| SCREENER_EVENTS queue binding reads | agent :4312 emitStageBoundary; also orchestrator and scheduled callbacks | Keep queue as SupraQue transport; publisher becomes the Worker stage-boundary emitter, consumer queue.ts:126,181 |
| AGENT_DB D1 binding reads | agent :1120 quota, :1151 policy; stage services claim and quota | Keep; the one D1 home for quota, claims, tasks, run records |
| REPORTS_BUCKET R2 binding | generateGoalScreenArtifacts stageServices :777; reportBlobStore | Keep; SupraDoc writer/fetch fail closed by name when unbound |
| getScreenerConfig values (acquisition.defaultMaxItems, historyLimit) | agent :1328, :2832, :4163 | Externalized already through config; values live in SupraSet environment.config.json, historyLimit retires with screener:history |
| SCREENER_HEARTBEAT_MIN_MS = 60000 | agent :664 | Move to SupraSet config for the D1 task heartbeat |
| Registry entry className ScreenerAgent, bindings [SCREENER_AGENT], status live | src/agents/registry.ts:205-210 area | SupraReg tombstone: entry records deprecation, binding list empties, role text names SupraRes stage services as successor |
| Capability manifest entry ScreenerAgent: {} | src/actors/capabilityManifest.ts:382 | Delete entry; capability registered under SupraRes |

Feature flags: no feature-flag read exists inside screener-agent.ts (grep featureFlag / isEnabled returns only the metrics recorder fallback :747). Mode switches SCREENER_ND_MODE and PREMIUM_SCREENER_MODE (src/config/agenticPaymentsModes.ts:178) are config switches, handled in the rows above and section 5 config group; PREMIUM_SCREENER_MODE stays as the SupraPay paid-screen switch, decoupled from the agent class.

## 5. Usage sites grouped

111 src files and 178 test files mention the agent. Groups below partition the 111 src files; every group carries one disposition. Test files follow the src group they pin: a test naming the class, binding, or a DEAD method deletes or re-pins to the live home in the same PR; blast-radius run covers every test importing a changed module (design section 9 gate 4).

| Group | src files | Disposition |
|---|---:|---|
| Routes and doors (src/server.ts, src/server/routes/**, src/supra/supravia/routeDispatch.ts) | 18 | SupraVia: getScreenerAgent dep fields (reports.ts:139, screenerResearch.ts:557, etradeOptions.ts:149, etradeBroker.ts:115, brokerScreen.ts:63, marketDataResearch.ts:96, premium.ts:122) replace with SupraDoc fetch/writer, SupraRec latest/history/regenerate, and engine seams; schedules.ts:3681,4338 screenerAgentFor binding re-points to createScreenerStageServices; queue.ts Worker consumers stay; trading.ts:568 accessor deletes |
| Orchestrator and scheduled (orchestrator.ts, orchestrator/*, scheduled-agent.ts, scheduledTasksPipelineDoors.ts, scheduledTasks.ts, scheduledReports.ts, supratik core/doors) | 14 | SupraTik/SupraFlo: createScreenerAgentDoor (scheduledTasksPipelineDoors.ts:154, stub :47-48 on SCREENER_AGENT) re-points to stage services; getScreenerAgent casts (orchestrator.ts:1392, scheduled-agent.ts:5498, scheduledTasks.ts:906) delete; isScreenRunning probe scheduledTasks.ts:1399 deletes; sweep/prune orchestrator.ts:2035,2058 re-point to D1 ledger; mesh doors keep chat surfaces over engine seams |
| A2A, catalogue, registry (a2a/resolution.ts, capabilityManifest.ts, registry.ts, screenerA2aDispatch.ts, productCatalogue.ts) | 5 | SupraVia/SupraReg: section 7 shell; catalogue decoupling below; registry tombstone; manifest entry deletes |
| Agents other (nlq execution/types, nlqOptionsStrategy, research-agent, report-asset-agent.deprecated, screenerAgentName, screener-agent itself) | 7 | SupraExp/SupraRes: NLQ stockScreenPort already calls the engine seam (nlq/execution.ts:2126); type imports move to SupraRes ports; screenerAgentName deletes; research-agent comment references update; deprecated report-asset file stays frozen, its mention is historical text |
| Services | 17 | Split by concern: screenerStageServices and screenerPipelineJobs become the SupraRes/SupraFlo home (imports move to ports); screenerFollowupDelivery.ts:58,215 artifact reads re-point to SupraDoc fetch, delivery stays SupraPub; runSummaries and stockReportArtifacts type imports move to SupraRec/SupraDoc ports; screeningRuntime goal path re-points to runGoalScreenViaEngine; scheduledTasks counted in orchestrator group; remaining mentions are comments and type names updated in place |
| Workflows and engine | 18 | SupraFlo: runStockScreenViaEngine and runGoalScreenViaEngine are the live entries; manualOptionsScreen/RecordBuilder/Residency artifact deps re-point to SupraDoc writer/fetch; stageMessage/stageQueueTransport/stageReportProduction comments naming class consumers update to queue.ts Worker consumers; screenerWorkflowFlow.deprecated stays frozen |
| UI client | 5 | SupraExp: panels keep calling the same HTTP routes; mentions are labels, endpoint catalogue entries, and comments (ReportsPanel, ScheduleControlsPanel, ScreenerResultsView, StockCriteriaPanel, iaaaEndpointCatalog); no client code resolves the DO |
| Config | 4 | SupraSet: screenerModes class constant repoints per section 4; agenticPaymentsModes, etradeModes, nlqModes mentions are mode-switch text, switches stay |
| Data | 4 | CDO data layer: d1ScreenerTaskStoreAdapter is the live task home; drizzleSchema and ormSchema comments update; userRequestQuotaPorts is the SupraPay port home |
| Other src (containerWorkerEntry, events, mcps, privacy, security, server/exports, supraflo, trading, types) | 19 | Exports delete (section 4); trading report generators (screenerReportPdf/Csv/Xlsx, strategyReport) move under SupraDoc with type imports from ports; screenerPublishers delivery stays SupraPub; MCP commands keep tool names over engine seams; privacyDsar prune note updates to D1 ledger; openapiSpec and userRequestQuota text updates; types.ts Env field deletes |
| Tests | 178 | Each test re-pins to the live home of the group it covers or deletes with its DEAD method; neutrality census, dead-agent-classes, do_schema_marker, and unidirectional_do_boundary pins update to the tombstone state |

Direct binding sites (SCREENER_AGENT named in src, 9 files): src/a2a/resolution.ts:79, src/agents/orchestrator.ts:1397, src/agents/registry.ts:205, src/agents/scheduled-agent.ts:5503 area, src/agents/scheduledTasksPipelineDoors.ts:42-48,159, src/client/ScheduleControlsPanel.tsx (label text), src/data/ormSchema.ts:43 (comment), src/services/scheduledTasks.ts:910 (error text), src/types.ts:175. Every site is covered by the group rows above; zero remain after the Env field removal, proven by typecheck.

Catalogue listing decoupling: src/data/productCatalogue.ts:83 imports AGENT_CARDS, :138-146 maps stock/goal to the screener card and ScreenerAgent class, :247-253 checks card presence for listing, :309 reports missing serving card. Build: listing reads SupraReg/SupraSku registry data (product, serving capability SupraRes, door operations) with no AGENT_CARDS import and no class name; stock and goal stay listed, options and strategy mapping unchanged in outcome. PayPerUse listing and charging read D1 only.

## 6. MISSING builds summary by lane

| Lane | Capability | Build |
|---|---|---|
| CEO | SupraDoc | Fetch by key for xlsx/csv/goal/discovery/options keys plus latest-pointer resolution from D1 run record; writer doors for options xlsx/csv and strategy report; regenerate from D1 latest record. Files: src/supra/supradoc/fetch.ts, writer.ts, engine.ts |
| CDO | SupraRec | D1 latest and history readers over job run records, service-login filter for A2A; artifact key and file name columns read from the run record |
| CFO SupraTech | SupraTik | Delete isScreenRunning probe from scheduledTasks.ts:1399; scheduled admission on D1 slot claim plus engine idempotent start |
| CTO | SupraVia | Worker A2A dispatch shell (section 7); catalogue listing from SupraReg data with AGENT_CARDS import removed |
| CEO-aimp coordination | SupraRes | Binding re-points, shared-type extraction to ports, rename to screener-agent.deprecated.ts, ledger entry, deleted_classes v17, verification proof |

## 7. Thin-agent shell: A2A surface

The A2A surface remains as a delegation shell with no logic, no data, no schema, and no state. It is Worker service dispatch, not a Durable Object class: src/a2a resolution maps the screener name to a Worker handler instead of the SCREENER_AGENT binding (resolution.ts:79), and src/a2a/index.ts:112 stub.handleA2A becomes a direct call to dispatchScreenerA2A (src/agents/screenerA2aDispatch.ts:454) with injected doors. The card operations stay exactly SCREENER_A2A_OPERATIONS (screenerA2aDispatch.ts:61): screener.run_screen, screener.run_goal_screen, screener.latest, screener.history, screener.list_tasks.

| Operation | Shell delegates to | Identity and gates |
|---|---|---|
| screener.run_screen | runStockScreenViaEngine src/workflows/runStockScreenViaEngine.ts:666 | Service login from getServiceUserLogin, caller login overridden (screenerA2aDispatch.ts:234); chargeScreenQuota through D1 SupraPay gate; isScreenRunning gate deleted |
| screener.run_goal_screen | runGoalScreenViaEngine src/workflows/runGoalScreenViaEngine.ts:119 | Service login; goal quota through chargeGoalScreenQuota stageServices :738; read-back from D1 run record, getSql DO binding deleted (screenerA2aDispatch.ts:413 check becomes D1 record check) |
| screener.latest | SupraRec D1 latest reader (MISSING build) | Service-login filtered |
| screener.history | SupraRec D1 history reader (MISSING build) | Service-login filtered |
| screener.list_tasks | D1ScreenerTaskStore list through ScreenerTaskLedger | Service-login filtered, limit argument kept |

Shell rules: envelope extraction and error-token mapping stay in screenerA2aDispatch.ts; the shell holds no storage handle, no SQL, no KV, no cache; every door validates through SupraSec and carries SupraWho context; catalogue listing never reads this card (section 5). The same five operations register as V2 API and MCP doors from one Zod schema per operation under supravia-SW-2 (design section 7), generated from the Drizzle schema where a table is read.

## 8. Verification tied to this inventory

Gate order from design section 9: MISSING builds land first, bindings re-point, SCREENER_AGENT leaves wrangler.jsonc and src/types.ts with typecheck green, behavior proof for scheduled/manual/goal screens, reports, latest/history, A2A, catalogue, PayPerUse, blast-radius tests plus Tier 1, then rename, ledger entry, and deleted_classes v17 last. Live proof after deploy closes #5828 with the owner close decision and the section 15 report.

## 8. Dual-mode capability framing

Every capability in this inventory is both deterministic and agentic:
a deterministic core, with a thin agent managing it over its doors.
SupraPay is the worked example: the PayPerUse/quota gate computes and
authorizes deterministically in D1 (arithmetic and authorization are
never agent-decided), while an agent manages catalogue, pricing, and
operations through the same doors. The thin screener agent shell
(section 7) manages screening over SupraRes/SupraFlo/SupraDoc/SupraPub
doors; it decides nothing the doors do not enforce.

## 9. Tech-stack substitution table

Off custom code, onto libraries/frameworks from the approved stack.
New technology enters only from this stack, named with the capability
it serves.

| Custom-code piece encountered | Replacement (approved stack) | Capability served |
|---|---|---|
| DO SQLite tables + hand-written SQL in the agent | Drizzle ORM schema (single source) + drizzle-kit generated migrations on D1 | SupraRec, SupraTik, SupraPay |
| Hand-written request/response validation | drizzle-zod generated schemas, one schema per operation | SupraVia, SupraRes |
| Hand-rolled REST route handlers for screen/report operations | OpenAPIHono + Zod V2 API doors generated from the one schema | SupraVia |
| Hand-rolled MCP tool definitions | MCP SDK tools generated from the same Zod schema | SupraVia |
| Custom GraphQL resolvers over ledger data | drizzle-graphql over the Drizzle schema | SupraRec |
| Agent-resident run orchestration, sharding, retries | JobPipelineWorkflow on SupraFlo (idempotent start, D1 run records) | SupraFlo, SupraRes |
| Agent-resident scheduling claims and locks | SupraTik triggers + D1 slot claims (Drizzle upsert) | SupraTik |
| Custom report rendering/writing in the agent | SupraDoc engine: registered content renderers, FOSS format renderers, canonical R2 writer | SupraDoc |
| Custom Slack/email sends in the agent | SupraPub delivery adapters, one send path | SupraPub |
| Raw D1 `.prepare(` statements | Drizzle query builder / batch API (chunked bulk insert for variable cap) | SupraRec, SupraTap |
| schemaComponent DML entry hand-rolled inserts | Drizzle insert with chunking inside `db.batch` | SupraTap |
| Hand-written migration SQL | drizzle-kit generate only | All data capabilities |
| Raw HTML controls / inline styles in screener surfaces | Existing UI primitives in `src/client/components/ui/` | SupraExp |
| Custom A2A dispatch plumbing | Worker service dispatch shell over SupraVia doors; A2A card from SupraReg registration | SupraVia, SupraReg |
| Screen stage logic itself (stock/options/goal/strategy rules) | Custom-with-justification: domain logic no library covers; lives in SupraRes ports/adapters, deterministic, tested | SupraRes |
| Quota arithmetic and authorization decisions | Custom-with-justification: deterministic domain rules in SupraPay over D1; never agent-decided, never library-delegated | SupraPay |

### Tech-stack opportunities for #5828 (docs/architecture/foundations/technology/tech-stack.md)

Status is the tech-stack.md status. A technology at that status
needs an owner decision before adoption — marked opportunity, not
adopted.

| Technology | tech-stack.md status | #5828 opportunity | Capability |
|---|---|---|---|
| @tanstack/react-table 9.3.1 | Used | Replace hand-rolled tables in screener/latest/history panels | SupraExp |
| AG-UI protocol | Proposed — opportunity, owner decision needed | Thin-agent UX surface protocol | SupraExp, SupraVia |
| A2UI protocol | Proposed — opportunity, owner decision needed | Thin-agent UX surface protocol | SupraExp, SupraVia |
| Agents SDK (`agents`) + Cloudflare Think | Used | Thin screener agent shell host (judgment + delegation only) | SupraRes shell, SupraVia |
| @hono/mcp 0.4.0 | Used | MCP doors from the same Zod schemas as REST | SupraVia |
| @hono/zod-openapi 1.6.4 | Used | V2 API doors, validation + OpenAPI from one schema | SupraVia |
| cockatiel 4.0.0 | Used | Retry/circuit-breaker/timeout behind resilience ports for provider and delivery calls | SupraTap, SupraPub |
| croner 11.1.0 | Used | Timezone-aware cron parsing/next-run for scheduled screens | SupraTik |
| big.js 7.0.1 | Used | Decimal-exact monetary boundaries in quota/pricing arithmetic | SupraPay |
| csv-stringify ^6.9.0 | Used | CSV report rendering | SupraDoc |
| @hono/otel | Decided, not installed | Automatic HTTP spans on door routes into OTLP pipeline | SupraVia, SupraLin |
| @hono/cloudflare-workers | Decided, not installed | upgradeWebSocket replacing manual WebSocketPair plumbing | SupraVia, SupraExp |

### Scope addition: @hono/otel platform-wide (owner, 2026-12-12)

@hono/otel (tech-stack.md Decided, not installed) is in #5828 scope,
built platform-wide at the shared SupraVia door layer so the entire
platform benefits — no one-off solution. Automatic HTTP spans feed the
existing OTel pipeline/exporter (Grafana + R2 archive); hand-written
span creation in handlers is replaced; one pipeline, one exporter.
@hono/cloudflare-workers is adapter-isolated behind a SupraVia port
only (Node adapter via @hono/node-server) for cloud portability; it is
never imported by capability code.

### Owner ruling: use all of them in #5828 (2026-12-12)

All Used-status technologies in the opportunity table are adopted in
the #5828 build: @tanstack/react-table (SupraExp panels), Agents
SDK/Think (thin shell host), @hono/mcp + @hono/zod-openapi (doors),
cockatiel (resilience ports), croner (SupraTik), big.js (SupraPay
boundaries), csv-stringify (SupraDoc CSV), plus @hono/otel
platform-wide at the door layer. Platform-wide where the piece is
shared, no one-offs, portability preserved through adapter isolation
for cloud-specific pieces. AG-UI/A2UI remain opportunity status
pending owner decision.

## Owner audit 2026-12-13: no-caller != dead (17 preserved)
- claimScheduledExecution -> exported claimScheduledExecution in src/services/screenerStageServices.ts over D1 mas_delivery_claims
- onStart -> recoverInterruptedScreenerTasks door (below); Think shell onStart no-op
- cancelScreenerTask -> ScreenerDoors.cancelScreenerTask owner-checked over ScreenerTaskLedger.cancel
- getScreenerTask -> ScreenerDoors.getScreenerTask owner-checked
- findStaleScreenerTasks -> ScreenerDoors.findStaleScreenerTasks
- recoverInterruptedScreenerTasks -> ScreenerDoors.recoverInterruptedScreenerTasks over ledger.recoverInterrupted
- runScreen -> runStockScreenViaEngine src/workflows/runStockScreenViaEngine.ts:667 JobPipelineWorkflow
- bindScreenerQuoteDeps / bindScreenerHistoryDeps -> buildDataProviderPorts bound inside screenFeedStage screenerStageServices.ts:275
- screenGoalStage / runGoalScreenOnEngine -> runGoalScreenComposition screenerPipelineJobs.ts:931 generic goal nodes; entry runGoalScreenViaEngine.ts:119
- runGoalStockLeg -> runGoalStockLegViaWorkflow goalDrivenScreen.ts:379 + runGoalStockLegOnGenericNodes screenerPipelineJobs.ts:657
- runGoalOptionsLeg -> runGoalOptionsLegViaWorkflow goalDrivenScreen.ts:179 + runGoalOptionsLegOnEngineNodes screenerPipelineJobs.ts:786
- runGoalScreen -> runGoalScreenViaEngine src/workflows/runGoalScreenViaEngine.ts:119
- runShardedRetired5828 -> JobPipelineWorkflow sharding via runStockScreenViaEngine
- consumeQueuedAnalysisDone -> consumeQueuedAnalysisDoneInWorker src/server/routes/queue.ts:126
- recordQueuedStageBoundary -> recordQueuedStageBoundary src/server/routes/queue.ts:181


## Extraction proof (owner correction 2026-12-13)

Fat file 4,467 lines emptied method by method: 720 preamble/types/imports to capability ports, 3747 class-method lines (86 methods: 59 public + 27 private) each moved to or proven equivalent in live capability home below. Archive remainder is the proof ledger only, no code bodies. Thin agent: src/agents/screenerAgent.ts, 12 lines.

| Method | Original lines | Count | Capability home |
|---|---|---|---|
| dataProviderPorts | 722-741 | 20 | src/agents/orchestrator.ts |
| quotaMetricsRecorder | 742-769 | 28 | src/observability/otelMetricsProvider.ts createOtelMetrics |
| quotaMetricsOnCharge | 770-783 | 14 | src/security/userRequestQuota.ts onCharge hook |
| platformBootstrap | 784-789 | 6 | src/data/d1ProviderConfigAdapter.ts |
| platformConfig | 790-798 | 9 | src/data/d1ProviderConfigAdapter.ts |
| platformConfigs | 799-805 | 7 | src/data/d1ProviderConfigAdapter.ts |
| platformRoutes | 806-812 | 7 | src/data/d1ProviderConfigAdapter.ts |
| platformTransition | 813-824 | 12 | src/data/providerConfigPorts.ts transitionProviderViaPort |
| platformCaptureDeps | 825-839 | 15 | src/data/buildDataProviderPorts.ts capture adapter |
| getOrm | 840-852 | 13 | src/agents/orchestrator/autopilot.ts |
| claimScheduledExecution | 853-877 | 25 | src/services/screenerStageServices.ts |
| recordOwner | 878-890 | 13 | src/workflows/screenRunAspects.ts |
| userLogin | 891-907 | 17 | src/a2a/reportAssetDispatch.ts |
| taskStore | 908-942 | 35 | src/agents/research-agent.ts |
| taskLedger | 943-960 | 18 | src/agents/research-agent.ts |
| onStart | 961-982 | 22 | src/actors/thinkAdapter.ts |
| createScreenerTask | 983-993 | 11 | src/services/screenerTaskLedger.ts (ledger create) |
| beginScreenerTask | 994-1000 | 7 | src/services/screenerTaskLedger.ts |
| heartbeatScreenerTask | 1001-1004 | 4 | src/services/screenerTaskLedger.ts |
| completeScreenerTask | 1005-1019 | 15 | src/services/screenerTaskLedger.ts |
| failScreenerTask | 1020-1032 | 13 | src/services/screenerTaskLedger.ts |
| cancelScreenerTask | 1033-1036 | 4 | src/supra/suprares/doors/screenerDoors.ts |
| getScreenerTask | 1037-1040 | 4 | src/supra/suprares/doors/screenerDoors.ts |
| listScreenerTasks | 1041-1045 | 5 | src/api/v2/routes/marketDataRoutes.ts |
| findStaleScreenerTasks | 1046-1052 | 7 | src/supra/suprares/doors/screenerDoors.ts |
| sweepStaleScreenerTasks | 1053-1071 | 19 | src/agents/orchestrator.ts |
| recoverInterruptedScreenerTasks | 1072-1078 | 7 | src/supra/suprares/doors/screenerDoors.ts |
| pruneExpiredScreenerTasks | 1079-1100 | 22 | src/agents/orchestrator.ts |
| screenRunLock | 1101-1125 | 25 | src/data/createScreenRunLockPorts.ts |
| userRequestQuotaAsync | 1126-1159 | 34 | src/data/d1QuotaAdapter.ts createD1QuotaPort |
| userRequestQuotaPolicy | 1160-1180 | 21 | src/supra/supraset/core quota policy + resolveUserRequestQuota |
| getUserRequestQuotaUsage | 1181-1205 | 25 | src/security/userRequestQuota.ts |
| chargeScreenQuota | 1206-1226 | 21 | src/supra/suprares/doors/screenerA2aDoors.ts |
| listUserRequestQuotaOverrides | 1227-1246 | 20 | src/server/routes/auth.ts quotaPort().listOverrides |
| grantUserRequestQuotaOverride | 1247-1271 | 25 | src/server/routes/auth.ts quotaPort().grantOverride |
| isScreenRunning | 1272-1298 | 27 | src/services/screenRunLock.ts |
| handleA2A | 1299-1321 | 23 | src/a2a/meshCredentials.ts |
| runScreen | 1322-1434 | 113 | src/agents/nlq/execution.ts |
| runScreenInner | 1435-2081 | 647 | src/services/scheduledTasks.ts |
| ensureScreenerEngineState | 2082-2155 | 74 | src/services/screenerStageServices.ts ensureStageState |
| beatScreenerEngineState | 2156-2180 | 25 | src/services/screenerTaskLedger.ts heartbeat |
| bindScreenerQuoteDeps | 2181-2369 | 189 | src/data/buildDataProviderPorts.ts via screenerStageServices feed stage |
| bindScreenerHistoryDeps | 2370-2398 | 29 | src/data/buildDataProviderPorts.ts via screenerStageServices feed stage |
| screenFeedStage | 2399-2600 | 202 | src/supra/supraflo/adapters/screenerPipelineJobs.ts |
| screenGatherStage | 2601-2710 | 110 | src/supra/supraflo/adapters/screenerPipelineJobs.ts |
| screenGoalStage | 2711-2774 | 64 | src/supra/supraflo/adapters/screenerPipelineJobs.ts |
| screenAnalysisStage | 2775-2878 | 104 | src/supra/supraflo/adapters/screenerPipelineJobs.ts |
| screenStoreStage | 2879-3036 | 158 | src/services/storePipelineJobs.ts |
| screenServeStage | 3037-3079 | 43 | src/supra/supraflo/adapters/screenerPipelineJobs.ts |
| screenDeliverStage | 3080-3125 | 46 | src/supra/supraflo/adapters/screenerPipelineJobs.ts |
| buildGoalUniverseDeps | 3126-3180 | 55 | generic goal nodes src/supra/supraflo/adapters/screenerPipelineJobs.ts |
| tradeService | 3181-3184 | 4 | src/agents/orchestrator/meshOptionsStageControlDoor.ts |
| buildGoalOptionsLegDeps | 3185-3295 | 111 | generic goal options node src/supra/supraflo/adapters/screenerPipelineJobs.ts |
| runGoalScreenOnEngine | 3296-3378 | 83 | src/supra/supraflo/adapters/screenerPipelineJobs.ts |
| chargeGoalScreenQuota | 3379-3390 | 12 | src/supra/supraflo/adapters/screenerPipelineJobs.ts |
| runGoalStockLeg | 3391-3420 | 30 | src/services/goalDrivenScreen.ts |
| runGoalOptionsLeg | 3421-3459 | 39 | src/services/goalDrivenScreen.ts |
| generateGoalScreenArtifacts | 3460-3486 | 27 | src/supra/supraflo/adapters/screenerPipelineJobs.ts |
| runGoalScreen | 3487-3794 | 308 | src/agents/orchestrator/schedulerCensus.ts |
| getLatest | 3795-3799 | 5 | src/agents/orchestrator/researchPublish.ts |
| getHistory | 3800-3822 | 23 | src/agents/researchA2aDispatch.ts |
| runShardedRetired5828 | 3823-3844 | 22 | src/server/routes/handlers/brokerBrokerScreen.ts |
| getPdfAssetViaSupraDoc | 3845-3856 | 12 | src/supra/supradoc/fetch.ts fetchSupraDocArtifact |
| getLatestPdf | 3857-3866 | 10 | src/supra/suprares/doors/screenerDoors.ts |
| getPdfByKey | 3867-3876 | 10 | src/agents/orchestrator.ts |
| getLatestXlsx | 3877-3884 | 8 | src/supra/suprares/doors/screenerDoors.ts |
| getXlsxByKey | 3885-3895 | 11 | src/services/screenerFollowupDelivery.ts |
| getCsvByKey | 3896-3903 | 8 | src/services/screenerFollowupDelivery.ts |
| getLatestCsv | 3904-3914 | 11 | src/supra/suprares/doors/screenerDoors.ts |
| getGoalScreenArtifactByKey | 3915-3926 | 12 | src/server/routes/handlers/screenerResearch.ts |
| getLatestOptionsPdf | 3927-3937 | 11 | src/server/routes/handlers/screenerResearch.ts |
| getDiscoveryReportByKey | 3938-3945 | 8 | src/server/routes/handlers/brokerOptionsDiscoveryReport.ts |
| getOptionsPdfByKey | 3946-3959 | 14 | src/agents/orchestrator.ts |
| generateAndStoreOptionsXlsx | 3960-3980 | 21 | src/server/routes/handlers/brokerOptionsScreen.ts |
| getOptionsXlsxByKey | 3981-3992 | 12 | src/server/routes/handlers/brokerOptionsScreen.ts |
| generateAndStoreOptionsCsv | 3993-4011 | 19 | src/server/routes/handlers/brokerOptionsScreen.ts |
| getOptionsCsvByKey | 4012-4019 | 8 | src/server/routes/handlers/brokerOptionsScreen.ts |
| getLatestOptionsCsv | 4020-4025 | 6 | src/server/routes/handlers/screenerResearch.ts |
| getLatestOptionsXlsx | 4026-4039 | 14 | src/server/routes/handlers/screenerResearch.ts |
| generateAndStoreStrategyReport | 4040-4132 | 93 | src/agents/research-agent.ts |
| persistRun | 4133-4210 | 78 | src/agents/orchestrator/reportDispatch.ts |
| consumeQueuedAnalysisDone | 4211-4289 | 79 | src/server/routes/queue.ts |
| emitStageBoundary | 4290-4338 | 49 | src/workflows/stageBoundaryEmitter.ts |
| recordQueuedStageBoundary | 4339-4383 | 45 | src/server/routes/queue.ts |
| generateRunPdf | 4384-4437 | 54 | src/services/stockReportArtifacts.ts |
| regenerateLatestReport | 4438-4468 | 31 | src/server/routes/handlers/screenerResearch.ts |
