---
type: survey
status: snapshot
domains: [platform]
capabilities: [SupraReg, SupraRes]
issue: null
adr: [platform/0006]
---

# Platform Capabilities Inventory — what OODA (and every capability) must reuse

**Survey only. Read-only, no code changes, no GitHub writes, no filing.**
**Tree:** `~/workspace/ooda-followups/platform-capabilities/src-main`, head `2eea3b4a`
(verified 2026-11-24 via authenticated `list_commits`; includes `feat(6035b)` residency dispatch,
`feat(773b)` history-reorders-structures, `feat(6006)` D1 `job_run_records` as the one run source,
`feat(6173)` MCP carries the validated ExecutionContext). Repo `AGENTS.md` read first (house rules:
gitops.md governs; one of everything, reuse don't recreate; no hard-coding; UX from `ui/` primitives).
**Method:** four parallel read-only sweeps of the tree; part files in
`~/workspace/ooda-followups/platform-capabilities/parts/` (`01-engine-core.md`,
`02-cross-cutting.md`, `03-catalogs-pickers.md`, `04-admin-surface.md`). Every claim carries
file:line evidence from that tree. "OODA uses it today?" means the autonomous options-research
dispatch path (OODA button / nightly tick / MCP research door → `dispatchResearchEngineRun`).

## Counts

**104 distinct inventory rows** (105 table rows; one row — one-trace-per-run — appears in both §1 and §2, counted once):

| Section | Table rows | Notes |
|---|---|---|
| §1 Engine core | 17 | incl. one-trace-per-run (also in §2 — counted once in the distinct total) |
| §2 Observability | 6 | incl. one-trace-per-run |
| §3 Identity, IAAA, audit | 6 | |
| §4 Delivery + notifications | 7 | |
| §5 Config, vocabulary, feeds | 9 | |
| §6 Reports + HITL | 7 | |
| §7 Settings + flags | 4 | |
| §8 Catalogs + registries | 30 | |
| §9 Pickers | 19 rows (18 distinct pickers) | broker option builders is a seam row, not a picker |
| **Total** | **105 table rows = 104 distinct** | |

Plus §10: 36 ranked + backlog + cross-lane **candidate** capabilities from
`docs/architecture/enterprise/platform-improvements.md` (doc only, not code-verified entries).

## §1 Engine core

| Capability | Kind | Location | OODA uses it today? | Reuse gap | Owner |
|---|---|---|---|---|---|
| Uniform id authority / leaf minter | standard + factory (leaf) | `src/services/executionTreeIds.ts:370` (`newRunId`), `:271` (`FAMILY_SHORT_IDS`), `:445` (`jobInstanceId`), `:546` (`parseId`) | Yes — dispatch mints via it, `src/workflows/researchScreenEngine.ts:287` (`input.runId?.trim() \|\| newRunId()`); no live `rsr_` minter remains | `researchEngineJobId` uses kind `research:`, NOT the family short id `resrch:` (`src/workflows/researchDataPorts.ts:23-27`, strips the `run:` marker). Two spellings for one family. Leaf header `:50-58` still claims research mints `rsr_…` — false in this head | #5175, #4774; CFO lane owns the research-surface migration |
| `researchEngineJobId` / checkpoint artifact keys | seam | `src/workflows/researchDataPorts.ts:20-31` | Yes — every dispatch/control/read site (`researchScreenEngine.ts:288,485,591`) | Job id kind (`research`) vs family short id (`resrch`) split; checkpoint key scheme is research-specific, not the engine's `<nodePath>/stage-output` key | #5121, #5911 |
| ONE job-pipeline control factory | factory | `src/services/jobPipelineControlFactory.ts:146` (`createJobPipelineControl`); resolver registered `src/server.ts:38` | Yes — sync dispatch (`researchScreenEngine.ts:408`), read-only stages view (`:596`), stage control (`:772`), MCP door (`src/mcps/openaimp/researchJobCommands.ts:210`), residency controls (`researchWorkflowHost.ts:95,155`), workflow flow (`jobPipelineWorkflowFlow.ts:75`) | Bare engine factory still exists (`jobPipelineEngine.ts:4034`); `env` path is silently bare when no resolver is registered — OTEL absence is silent, not loud. No direct `new JobPipelineControl` outside the engine | #6250; pinned by `tests/job_pipeline_control_factory_6250.test.ts` |
| Job-pipeline engine / control plane | capability (engine) | `src/services/jobPipelineEngine.ts:953` (`JobPipelineControl`, 4,036 lines) | Yes — research is an engine job (`research:<runId>`, six stages) on both sync and residency paths | None in the engine itself; gaps are in how research reaches it (§1 rows 8, 10) | #3534, #3549 (absorbing #3069) |
| Execution modes + invocation modes | standard | `src/data/jobPipelinePorts.ts:93` (`DEFAULT_JOB_EXECUTION_MODE`); `src/services/jobPipelineConfig.ts:133,167`; `src/workflows/stageRunnerPorts.ts:198` (`StageRunnerInvocation = "sync" \| "async-alarm" \| "workflow-shard"`) | Partially — research spec declares NO `executionMode` (`src/supra/supraflo/core/jobDefinitionCatalog.ts:323-400`), so it resolves to the engine default (async delivery); dispatch control is built `invocation: "sync"` (`researchScreenEngine.ts:408`) and awaits `dispatch.completion`, so it behaves sync-awaited | Two things both called "sync" (invocation vs delivery) — easy to misread. Research never explicitly sets delivery `sync`; sync behaviour is emergent from awaiting the completion handle | #3534; #4773; #5282 |
| Per-stage timeouts + retry buckets (Fix 2) | standard (config) | `src/config/researchJobConfig.ts:155` (timeouts: feed 240s, analyze/enrich/generate/evaluate 600s, deliver 300s), `:170` (retry buckets); `src/supra/supraflo/adapters/researchPipelineJobs.ts:445` (`perStage` carrier) | Yes — dispatch resolves both tables from env (`researchScreenEngine.ts:354`); stage re-run gets the same defaults | None in the carrier; analyze stays on `report`, never `acquisition`, by recorded decision | #5109 Fix 2; #4775 S1 |
| Workflow residency (durable execution substrate) | capability | `src/workflows/jobPipelineWorkflow.ts:283` (deps), `:423` (`JobPipelineWorkflow extends PortThinkWorkflow`); `src/workflows/jobPipelineWorkflowFlow.ts:75`; `src/workflows/portThinkWorkflow.ts:34` (sole `@cloudflare/think/workflows` import site) | Yes, since #6035(b) — see next row | Residency is D1-backed while the sync path's stores are caller-supplied (DO SQLite / in-memory); the two paths write stage state to different stores — the ledger read split (§1, run ledger row) | #3534, #4454, #4924, #5237 |
| Research residency start seam + managed start seam | seam | `src/supra/supraflo/adapters/researchWorkflowHost.ts:41` (`researchWorkflowResidencyAvailable`), `:86` (`startResearchJobWorkflow`), `:146` (`awaitResearchJobSettlement`); `src/workflows/workflowInstanceSeam.ts:142` (`startManagedWorkflowInstance`) | Yes — `dispatchResearchEngineRun` takes the durable branch when `!input.forceSync && researchWorkflowResidencyAvailable(input.durableEnv)` (`researchScreenEngine.ts:364-402`); `durableEnv` IS passed by manual + scheduled-tick routes (`src/agents/routes/screenerResearch.ts:669,877`) and the MCP door (`researchJobCommands.ts:130`). NOT passed by the mesh research door or the Orchestrator scheduled path | Durable dispatch still blocks the caller on settlement polling (default 120s cap); a poll timeout throws while the run may still be in flight. Durability is conditional on bindings — absent bindings silently fall back to in-process sync | #6035(b); #2989 (managed seam) |
| Durable waits + child runs / fan-out | capability (absent / partial) | Engine: no `step.sleep`/`waitForEvent` (only a plain timer dep, `jobPipelineEngine.ts:968,3694,3755`). `step.sleep` only in `src/workflows/sagaWorkflowFlow.ts:456`; `step.waitForEvent` only in `src/agents/trading-trade-workflow.ts:180` + payment/saga flows. Fan-out = intra-run sharding (`src/workflows/stageRunnerPlan.ts:152`, `planStageFanout`); no child-run API in the engine | No — OODA uses none: no durable wait, no child runs, no fan-out (six sequential stages, one unit each) | Genuine capability gap, not a wiring gap: the engine has no durable-wait primitive and no child-run/fan-out-as-independent-runs seam. Any OODA need for either is new engine work, not reuse | Wait seam: capability manifest + trade/payment/saga flows; fan-out cap #4781 S2; replay #4467/#4454 |
| ONE scheduler + schedule store | standard + capability | Store: `ScheduleStore` port `src/data/unifiedSchedulePorts.ts:164`, `unified_schedules` table (`src/data/doSqliteUnifiedScheduleAdapter.ts:152,189`); alarm substrate: Agents SDK Think scheduler; pipeline schedules `declarePipelineTasks` (`src/agents/scheduledTasksPipeline.ts:913`) | Partially, split across two paths. (1) Think callback `runResearchSchedule` (`src/agents/orchestrator/scheduleCallbacks.ts:47`; handler `src/agents/orchestrator.ts:1296`) → `runResearchAndPublish` → `ResearchAgent.runResearch` (`src/agents/research-agent.ts:730`) → `runResearchPipeline` DIRECTLY — bypasses the engine entirely. (2) `POST /research/scheduled-tick` (`src/agents/routes/screenerResearch.ts:16,831`) → `dispatchResearchEngineRun` with `trigger: "scheduled"` + `durableEnv`, gated by `shouldFireResearchTick` (`src/services/researchScheduleGuard.ts:95`) | Two scheduled-research paths with different execution (direct pipeline vs engine/durable) — the nightly run's durability, stage visibility and ledger shape depend on which path fires. Research is NOT scheduled through the pipeline's `registerSchedules` (deliberately: stage deps live only in the engine seam, `scheduleCallbacks.ts:40`) | #3121/#3123 (unified store), #3543, #6298/#6029(a) |
| Schedule backfill (missed tick catch-up) | capability (absent by design) | `src/services/consolidatedScheduling.ts:456` (watchdog `missed_fire`), `:192` ("No silent backfill"); `src/agents/scheduled-agent.ts:716` ("never backfills"); `src/schedule.ts:44` | No — a missed nightly research tick is skipped (watchdog finding only) | Explicit policy, not an oversight: no backfill exists for pipeline/research schedules. If a missed nightly OODA run must be caught up, that is new work (re-fire once vs skip-and-flag) | #3788 |
| Breaker / retry / timeout policy | standard | Breaker `src/breakers/breakerDecorator.ts:33` (`withBreaker`, #1745); retry `src/services/pipelinePolicy.ts` (`DEFAULT_PIPELINE_POLICY`); engine `timed_out` never retried (`jobPipelineEngine.ts:3645-3670`) | Partially — retry + timeout: yes, via Fix 2 per-stage tables. Breaker: NO direct use — zero `breaker` hits in `researchScreenEngine.ts`, `researchPipeline.ts`, `researchDataPorts.ts`, `research-agent.ts`. Indirect only: the E*TRADE provider layer is breaker-decorated (`etrade.ts` imports `withBreaker`), but the research provider path calling the decorated methods was not verified, and the Yahoo path is unverified | Research provider calls have no breaker at the research layer; a dead provider inside feed/enrich fails per-stage (retry budget + timeout) rather than tripping a breaker | #1745, #1181/#1173, #4782 S3, #4775 S1 |
| Run recorder + one run source | capability + standard | Recorder `jobRunRecorderFromStore` (`src/services/jobPipelineEngine.ts:205`); D1 store `D1JobRunRecordStore` (`src/data/d1JobRunRecordAdapter.ts:234`); one run source D1 `job_run_records` — #6006 folded `mas_job_outcomes` INTO it (outcome-fact columns `src/data/drizzleSchema.ts:2029-2043`, migration 0086; `jobOutcomeFoldRecord` `:167`, `attachOutcomeFacts` `:453`) | Yes — engine research runs record terminally through the recorder (D1 residency on the workflow path; DO store on the ScheduledAgent host). Research ALSO keeps a `ResearchTaskLedger` projection, reconciled into `research:<runId>` via `reconcileResearchTaskWithRunRecord` (#5118, `researchPipelineJobs.ts:55-64`) | `mas_job_outcomes` was NOT deleted: the DO adapter (`src/data/doSqliteJobOutcomeAdapter.ts`) and outcome writers still exist; the fold is a projection into the one READ source, not a removal of the writer | #6006, #6099, #6028, #4767 |
| Run ledger read path (Workflow Runs) | capability | `src/agents/routes/workflowRuns.ts:585` (`readPipelineRunStagesFromScheduledAgent`); `src/supra/supraflo/core/workflowRuns.ts:2047` (`runFromJobRunRecord`), `:214` (`canonicalBodyStages`), `:1424` (`stagesFromEngineViews`) | Partially — research stages are read by a SEPARATE path, `readResearchStages` (`researchScreenEngine.ts:591`): live checkpoint via `control.getJob` + persisted terminal stage-event rows (DO, #6028; D1 mirror, #6202) + stage-output artifacts. The Workflow Runs page's ScheduledAgent stage read does NOT see research runs defined/dispatched on the Orchestrator/D1 residency (different store) | The known split behind #6369/#6370/#6371/#6372 (ledger shows no stages / outcome `skipped` / invisible under `kind=workflow` / docs details 404): report-only research bodies carry neither `body.stages` nor `body.success`/`body.trigger`. The ledger has (at least) three stage truths: checkpoint, stage-event rows, `body.stages` | #4359, #2786, #4116 |
| Stage checkpoints | standard | Port `StageCheckpointStore` (`src/workflows/stageRunnerPorts.ts:309`); adapter `createJobPipelineStageCheckpointStore` (`src/data/jobPipelineStageCheckpoint.ts:27`); persisted on the job instance record's `stage_checkpoint_json` column (`src/data/doSqliteJobPipelineAdapter.ts:79`, `src/data/drizzleSchema.ts:1943`); engine writes via `persistLedger` (`jobPipelineEngine.ts:2889`) | Yes — the research run's checkpoint is the live stage truth while it runs; `readResearchStages` prefers it over persisted rows | Checkpoint lives on the instance record of whichever store the dispatch used (DO vs D1) — a checkpoint written on one residency is not visible from the other. No cross-store checkpoint read | #3549, #4359, #4360 |
| Stage-output artifacts | capability | Engine `writeArtifact` (`src/services/jobPipelineEngine.ts:2856`), per-node hand-off at `:<keyPart>/stage-output` (`:3445`, `:1602`); read via `readArtifact` (`:2837`); research read-back `readStageOutputStatus` (`researchScreenEngine.ts:554-565`); research checkpoint key `researchArtifactKey` (`researchDataPorts.ts:29`) | Yes — research stages' outputs are read back from stage-output artifacts for status/descriptor | No dedicated artifact route exists in this tree: grep for `6344` across `src/`, `docs/`, `tests/` returns nothing, and no `/api/artifacts` route was found — artifacts are readable only through engine stores / internal adapters. Overlaps checkpoint + stage-event rows: three per-stage persistence mechanisms with different readers | #2869, #6355, #5121 |
| One trace per run | standard (NOT implemented) | `src/observability/otelJobPipelineTraces.ts:25-33` (header honesty note), `:85` (`job.run.settled` zero-duration marker), `:160` (`job.stage.step` span); engine observer seam `jobPipelineEngine.ts:295,2504` | Partially — OODA runs through the factory, so the observers ride and spans ARE emitted (when j1j7 is on); but they are unlinked root spans, not one trace per run. (Same row as §2; counted once) | The gap IS #6358 and it is still open in the code: no `traceparent` string in the engine or the observers (grep: zero hits), no run-context seam, no run-span duration. #6358 has NO reference anywhere in `src` in this head | #2808 S3, #5080, #6250/#6179; #6358 owns one-trace-per-run |

## §2 Observability

| Capability | Kind | Location | OODA uses it today? | Reuse gap | Owner |
|---|---|---|---|---|---|
| OTEL job-pipeline observer factory | factory | `src/observability/otelJobPipelineObservers.ts:168` (`getOtelJobPipelineObservers`), `:23` (`createOtelJobPipelineObserverDeps`), `:196` (`resolveJobPipelineControlObservers`) | Partially — research code itself has zero OTEL imports and zero span creation (only a comment at `src/workflows/researchScreenEngine.ts:406-407`); but the dispatch control is built through the factory with env, so the observers ride it | Research gets OTEL only as a side effect of the factory; no research code owns or asserts it. Whether the observers fire on the durable-workflow residency leg was not traced — owned by #6358's acceptance | #6179, #6250; #5081, #5082, #2808 (#5080, CISO lane) |
| JobPipelineControl factory env→OTEL resolver | factory | `src/services/jobPipelineControlFactory.ts:146`, `:118` (`setJobPipelineControlOtelResolver`); registered once in `src/server.ts:62` | Yes, via factory — `researchScreenEngine.ts:408` builds the dispatch control with `{env: input.env}`; callers pass env: HTTP route `src/agents/routes/screenerResearch.ts:660-669,868-877`, MCP door `src/mcps/openaimp/researchJobCommands.ts:121-134`, mesh door `src/agents/orchestrator/meshResearchDoor.ts:94`. Stage re-run control at `researchScreenEngine.ts:772` likewise passes env | The read-only stages view (`researchScreenEngine.ts:596`) deliberately builds a bare control with no env — correct, it executes nothing. All three research controls pass `publisher: null` (`:415`, `:599`, `:775`); whether the executing controls need a real publisher is a #6376/#6392 queueing question, not settled here | #6250 |
| `config/otel.json` — one OTEL config home | standard | `config/otel.json` | Yes — the factory's providers read it; `j1j7: enabled true` is what lets the OODA run's `job.run.settled` emit | **Drift still present**: `backend.enabled` is `true` while its own `_comment` says "enabled false (the default…)". Enabled without the `GRAFANA_CLOUD_API_KEY` secret means every backend export names a failure (OBS-1002/1006 + audit) while the free-tier path carries on | #5081, #5138, #5082, #2808, #5083, #5164 (#5080) |
| Structured logger | seam / standard | `src/observability/structuredLogger.ts:1` (`#3515` S2), `createStructuredLogger` | Yes — `researchPublish.ts:30`, `researchProviders.ts`, `researchScreenEngine.ts` all log through it | Two log pipelines coexist and convergence was not established: the structured logger writes through the `ObservabilitySink` to the Analytics Engine dataset, while the OTEL logging observer exports OTLP logs. Only the W3C `traceparent` format is OTEL-compatible; the structured log itself is not OTEL | #3515 |
| Analytics Engine dataset + sink | capability | `src/observability/cfAnalyticsEngineAdapter.ts:1`; `wrangler.jsonc:65` (`analytics_engine_datasets: [{binding: OBSERVABILITY, dataset: observability}]`); `src/observability/createObservabilityPorts.ts:109-139` (`createObservabilitySink`) | Yes, indirectly — every `structuredLog` call in the research path flows through `createObservabilitySink({})`, which binds the dataset when present and falls back to console | R2 archive of the same stream has been dry since 2026-11-20 (#6146, per prior verification — not re-verified here); export-path health blocks #6358's live verification | #1743 |
| One-trace-per-run (OTEL traces) | seam (gap) | `src/observability/otelJobPipelineTraces.ts:26-28` | No — OODA emits per-step root spans via the factory observers, not one trace per run | Open gap, already filed as #6358: each step is its own trace; the run span cannot parent them without a traceparent carried through the run. (Merged with the §1 row — counted once) | #6358 |

## §3 Identity, IAAA, audit

| Capability | Kind | Location | OODA uses it today? | Reuse gap | Owner |
|---|---|---|---|---|---|
| Validated ExecutionContext | standard | `src/security/executionContext.ts:106` (interface), `:315` (`resolveExecutionContext`, "the only constructor"), `:198` (deny codes) | No, on the research dispatch path — zero hits for `ExecutionContext`, `resolveExecutionContext`, or `platformContext` in `researchScreenEngine.ts`, `researchWorkflowHost.ts`, `researchPipeline.ts`, or `screenerResearch.ts` | The research path runs on the legacy identity shape below instead of the validated context. Real `resolveExecutionContext(` call sites in the tree are only `src/security/commercialExecutionContext.ts:158`, `src/security/platformContext.ts:395`, `src/services/providerConnections.ts:507` (+ `evaluateExecutionContext` at `executionContext.ts:859`) | #1078 (epic #1070, Phase S1) |
| API request boundary carriage | seam | `src/security/apiRequestContext.ts:1` (#6172) | Partially — the HTTP research routes run behind this boundary, so a request-scoped context exists; but no research handler reads it — handlers read `x-user-login` headers or `getScreenerExecutionContext()` instead | The boundary context is `sandbox`-only by design ("the boundary context never claims live"); live operations must resolve their own operation contexts — research never does | #6172 (slice 2 of the universal execution context), #6151 |
| MCP carriage of ExecutionContext | seam | `src/mcps/openaimp/handler.ts:129-130`, `src/mcps/openaimp/index.ts:262-263`, `src/mcps/openaimp/mcpPermissionPorts.ts:773`, `src/agents/routes/mcpChatNlq.ts:214` | Partially — the MCP research door (`researchJobCommands.ts`) runs under this carriage, but the dispatch it calls does not consume the context; it threads `actingLogin` and env instead | Carriage exists at the MCP edge; consumption inside the research engine is absent — the context is carried, then dropped at the research seam | #6173 |
| ScreenerExecutionContext (second shape) | seam (duplicate) | `src/agents/orchestrator/scheduleMaintenance.ts:35` (`{userLogin: string; environment?: "TEST" \| "PROD"}`), `:56` (`getScreenerExecutionContext`); mirrored in `src/agents/routes/screenerResearch.ts:84-86`, `:116`; `src/agents/orchestrator.ts:279` | Yes — this is what OODA actually uses | **Second context shape, confirmed**: a two-field login/environment struct alongside the 20-field validated ExecutionContext. No mapping between them exists in the research path | #992 (legacy) |
| Tenant Membership + service identity | capability | `src/security/authorization.ts:168` (`Membership`), `:187` (`MembershipStore`), `:284` (`createMembership`); KV prefix `iaaa-membership:`; `src/security/serviceIdentity.ts` (`getServiceUserLogin`, `isLoginShaped`) | Partially — research uses `serviceIdentity` heavily (A2A dispatch, `research:<login>` instance naming, `src/agents/researchA2aDispatch.ts:35`); no evidence the research dispatch consults the Membership store or PDP | Membership is the authority `resolveExecutionContext` resolves against; the research path never reaches that authority, so its owner check is "stored login exists", not a membership/PDP decision | IAAA programme (#1070 family) |
| IAAA append-only audit store | capability | `src/data/schemaComponent/doCatalogue.ts:262` (`schema.do.iaaa_audit_events.create_table`); `src/data/doSessionStoreAdapter.ts:47-64,131`; `src/data/auditLogPorts.ts:22,132`; `src/security/iaaaAuditStore.ts:82` | Not established — this survey did not trace whether a research dispatch/run writes IAAA audit events; MCP tool calls are audited via `context.audit("mcp.tool_called", …)` (e.g. `researchJobCommands.ts`), which is a different audit call site | If research runs are not IAAA-audited, the audit trail for the highest-risk autonomous path (a run that publishes ideas) is the MCP call record + `mas_events` tick outcomes, not the canonical audit store | #3251 O1, #5084 (S5, #5080) |

## §4 Delivery + notifications

| Capability | Kind | Location | OODA uses it today? | Reuse gap | Owner |
|---|---|---|---|---|---|
| Delivery suppressor + claims table | seam | `src/supra/suprapub/core/suppression.ts:2` (#2867), `:70` (`deliverySuppressionKey`: `<runId>::<destination>`), `:118` (`createDeliverySuppressor`); durable store `src/data/deliveryClaimsStore.ts:28` (`mas_delivery_claims`), schema `src/data/schemaComponent/remainderCatalogue.ts:444` | No — zero references to the suppressor, `mas_delivery_claims`, or `deliverJobs` in `researchPublish.ts` (grep-verified) | The one bridge has a known non-user: research. A replayed research run gets a new run id, so suppression cannot suppress its re-send by design (a replay is a new run with full re-execution, deliver leg included) | #2867, #2913 (G6), #3943 |
| Deliver jobs (pipeline J6) | capability | `src/services/deliverJobs.ts:2` (#3539, epic #3533), `:502` (`buildDeliverJobRegistry` — one deliver job per generate job), `:700` (`runDeliverJob`); ensured on the ScheduledAgent control by `src/agents/scheduledTasksPipeline.ts:627-636` | No — research delivery is not a deliver job; the OODA deliver stage calls `deliverResearchReport` directly | Two delivery implementations exist side by side: the pipeline deliver job (with suppression, per-channel records, resume semantics) and the research inline delivery (best-effort, no records, no suppression) | #3539 (Pipeline J6, #3533) |
| Delivery as a scheduled job kind (#3542) | capability (missing) | `docs/architecture/enterprise/platform-improvements.md:86-91`; `src/data/jobRunRecordPorts.ts:108` (`JOB_RUN_KINDS = original, re-run, resume, replay` — no delivery kind) | No — deliver jobs exist as engine jobs on the ScheduledAgent control with env cadence knobs (`DELIVER_JOB_<ID>_CADENCE_MINUTES/_STALE_MINUTES/_CHANNELS/_EMAIL_TO/_WEBHOOK_URL`, `deliverJobs.ts:453-491`), but that is per-generate-job cadence, not a user-scheduled ad-hoc delivery job | The #3542 gap is unchanged since 2026-11-06 despite the deliver-job machinery existing: the machinery is pipeline-internal, the user-facing scheduled-delivery job kind is still missing. No `#6329` reference was found anywhere in `src/` or `docs/` in this tree — could not establish what #6329 is | #3542 (parent #2764) |
| Research publish delivery | seam (bypass) | `src/agents/orchestrator/researchPublish.ts:539` (`deliverResearchReport`), `:613` Slack, `:641` email, `:695` webhook; canonical store at `:88` (`generateAndStoreResearchReport`) | Yes — this IS the OODA delivery path | Bypasses both the deliver-job machinery and the suppressor. It also duplicates the channel composition `deliverJobs.ts` already owns inline, and the HITL hold creates a confirmation of kind `"email"` (`:580`) even though the hold covers Slack + email + webhook | #992, #336, #308 |
| Gated Slack dispatch | seam | `src/services/gatedSlackDelivery.ts:54` (`deliverGatedSlack`, #3177); master sender `src/services/screenerSlackDelivery.ts` | Yes — `researchPublish.ts:613` is one of ~10 call sites | Slack is the only notification channel with a single gated seam. The gate fails open on resolution failure by design (#3169) — a broken gate silently becomes ungated delivery | #3177, #3169 |
| Email transports | seam (fragmented) | `src/services/cfpayA2A.ts` (`cfpaySendEmail`); `src/services/cloudflareEmailSender.ts` (the `EmailSender` port, "the only EMAIL.send caller", #1778); fallback `ETradeEmailTradingService.sendOutboundEmail` (used by `researchPublish.ts:667`) | Partially — research email inlines its own composition: cfpay with attachments if configured, else `ETradeEmailTradingService` (`researchPublish.ts:641-683`); it does not use the `EmailSender` port or `deliverJobs`' `createDeliverChannelSenders` | Three email senders, two compositions: `deliverJobs.ts` composes cfpay → EmailSender port; `researchPublish.ts` composes cfpay → E*TRADE service. Same ordering idea, different code, different fallback — a transport outage would behave differently per path | #1778, #336 |
| Outbound webhook | seam | `src/supra/suprapub/adapters/tradingWebhooks.ts:354` (`ETradeWebhookService.dispatchOutboundWebhook`, HMAC-SHA256 signed, SSRF-guarded); env `OUTBOUND_WEBHOOK_URL` / `OUTBOUND_WEBHOOK_SECRET`; event `research.completed` (`researchPublish.ts:695-709`); `src/agents/orchestrator/reportDispatch.ts:701` | Yes — research fires `research.completed` with runId, trigger, qualified/watchlist/rejected counts, refresh flags, reportUrl, reportId | Research checks only `OUTBOUND_WEBHOOK_URL` and lets the service refuse (or throw, caught and warned) when the secret is absent, while `reportDispatch` refuses up front — same transport, two strictnesses. MCP doors take no caller-supplied webhookUrl (env only) | #123 (signed dispatch), #308 |

## §5 Config, vocabulary, feeds

| Capability | Kind | Location | OODA uses it today? | Reuse gap | Owner |
|---|---|---|---|---|---|
| `config/vocabulary.json` defaults | standard | `config/vocabulary.json` (defaults: provider `alpaca`, broker `alpaca`, mode `paper`, asset `equity`, universe `nasdaq100`); reader `src/config/vocabulary.ts` | Partially — research's own defaults live in `RESEARCH_CONFIG_DEFAULTS`, not here; but the universe axis and the broker/mode defaults are the same values (`alpaca`/`paper`, `nasdaq100`) | Two defaults homes that agree today by parallel values, not by reference: `vocabulary.json` defaults vs `RESEARCH_CONFIG_DEFAULTS`. A drift between them would be silent | #5515, #5516 |
| ResearchConfig + research_settings | standard | `src/services/researchConfig.ts:25` (interface), `:115` (`RESEARCH_CONFIG_DEFAULTS`), `:171` (schema), `:236` (validator); store `src/data/doSqliteResearchStoreAdapter.ts:27`, prefix `research.` (`researchConfig.ts:151-156`) | Yes — the research pipeline reads this config; the settings API serves it (`screenerResearch.ts:1597-1611`) and writes it via `agent.saveConfig` (`screenerResearch.ts:1620`, `research-agent.ts:540`) | The config is typed and validated, but the pipeline still reads literals for the rules until #6037 slices (b)/(c) land; `scheduleCron` was retired because nothing ever read it — the OODA cadence is still deployment-governed, not user-editable | #6032, #5975, #6037, #6029 |
| Strategy catalog | capability | `src/trading/options/strategies/catalog.ts:17` (template strategies, `defaultRegistry`); consumed via `src/services/researchDiscovery.ts:234` (`CATALOG_IDS_BY_PIPELINE_STRUCTURE`) | Partially — the OODA pipeline constructs only the 10 structures in `CATALOG_IDS_BY_PIPELINE_STRUCTURE` (`bull_call_spread`, `bull_put_spread`, `bear_put_spread`, `bear_call_spread`, `cash_secured_put`, `iron_condor`, `butterfly`, `long_straddle`, `long_strangle`, `pmcc`) | ~64 of ~74 catalog strategies are unreachable from the OODA pipeline; the discovery path reports the rest as `notConstructible` / `inadmissibleCatalogIds` (`researchDiscovery.ts:123`). Catalog count by grep: 74 `id:` entries (not verified by executing `defaultRegistry.list().length`); the 10-vs-9 difference vs the prior brief was not established | (catalog; no issue tag on the file) |
| ResearchRules block | standard | `src/config/researchRules.ts:1` (#6037 (a)) | Partially — the seam exists and `ResearchConfig.rules` carries it, but slice (a) is seam-only: "the literals stay where they are" in `researchPipeline.ts` until slices (b) structure selection and (c) scoring/thesis move the reads; the header says "twelve numbers" while the interface declares 21 fields (stale count in the comment) | A report's `rulesVersion` does not yet identify the rules it ran under, because the pipeline still reads literals; tuning is still a deploy until (b)/(c) land | #6037 |
| Thesis vocabulary + regime | seam / standard | Thesis: `src/services/researchDiscovery.ts:225` (`THESIS_FOR_OUTLOOK`: 5 outlooks → `OptionThesis`), `:281` (`thesisFor` builds a free-text string), gate `src/services/researchGates.ts:243-293`. Regime: `src/services/researchPipeline.ts:115-116` (`RegimeAssessment`: `bull`/`bear`/`chop`/`high_vol`/`unknown`), `:890-937`, `src/services/researchProviders.ts:548-570` (`getRegime`) | Yes — both run on every OODA feed/analyze pass | Neither is externalized and neither has an override: the thesis text is generated prose, not a vocabulary entry; the regime rule is a hard-coded sign check in the provider with no config surface and no override (no `regimeOverride` was found). A wrong regime cannot be corrected without a code change | #319 |
| Exec-vars surface / Copilot config | capability (missing) | `src/config/researchJobConfig.ts:1` (#5119: timings, OODA budget, guard window 21:00–21:30 UTC, concurrency caps, AOP flags — externalized, not literals); `src/agents/research-agent.ts:540` (`saveConfig`); HTTP route `src/agents/routes/screenerResearch.ts:1620` | No, for Copilot — no MCP tool in `src/mcps/` references research config (grep-verified); the only write path is the HTTP settings route. No `#6333`, `#6343`, or `#6366` reference exists anywhere in `src/` or `docs/` in this tree (for #6366 the only hits are the hex color `#6366f1`) — could not establish those issues from the code | Copilot cannot set research config today; a user must use the settings UI/API. The exec-vars inventory (#6333/#6343) could not be verified from the tree — either the issues are not referenced in code or the inventory lives outside the tree | #5119, #5916, #5975 |
| Feed jobs (#3533 pattern) | capability | `src/services/feedJobs.ts:1` (#3530 S1, epic #3533), `src/services/feedPipelineJobs.ts:2` (#3535 J2); siblings `enrichJobs.ts` (#3536), `analyzeJobs.ts` (#3537), `generateJobs.ts` (#3538), `deliverJobs.ts` (#3539), `chainPipelineJobs.ts` (#3540) | No — research does not run as a feed job; it has its own provider call inside the pipeline (next row) | The #3533 feed/enrich/analyze/generate/deliver chain is the platform's one pipeline-job family, and the OODA research pipeline is a parallel pipeline that does not use it — the two families share only the deliver-stage name and the persisted-chains read path | #3530, #3533, #3535 |
| EtradeResearchDataProvider (research feed seam) | seam | `src/services/researchProviders.ts:155` (`EtradeResearchDataProvider implements ResearchDataProvider`), `:232` getUniverseSymbols, `:256` getQuote, `:294` getChain, `:492` getTechnicals (Yahoo), `:520` getCatalysts, `:548` getRegime; interface in `src/services/researchPipeline.ts` | Yes — this is the OODA feed path, driven from the feed stage (`researchPipeline.ts:890-937`, `researchFeedHandoff.ts`) | Second feed path, confirmed: research reads live through this provider on every run instead of reading the persisted feed-dataset copies the #3533 feed jobs produce. Partial reuse: it does read persisted chains via `feedOptionsChainSource.ts`. Live-reads mean a research run re-fetches (and can be re-charged) where a feed-job consumer would read the stored copy | #319, #291 Q2 |
| Broker vs pure-data taxonomy | standard | `config/vocabulary.json` (provider axis: `etrade`/`public`/`alpaca` kind `broker`; `yahoo`/`nasdaq` kind `pure`); `src/trading/brokerCatalog.ts:548` (`isBrokerId`); `src/services/feedJobs.ts:700` (the #3990 taxonomy) | Yes — venue resolution (`src/services/researchVenue.ts:31,107,116`, #5912) validates the run's broker with `isBrokerId` and refuses unknown brokers by name | The research provider class is still named `EtradeResearchDataProvider` while the venue/broker is resolved per run — the name is a legacy label over a venue-resolved provider, which misleads readers about which broker serves a run | #3990 |

## §6 Reports + HITL

| Capability | Kind | Location | OODA uses it today? | Reuse gap | Owner |
|---|---|---|---|---|---|
| Canonical report store + idempotency | capability | `src/services/scheduledReports.ts:837` (`storeReportAtGeneration`), `:996` (`storeReportAtGenerationWithR2`), `:475` (idempotent on `generationId`), `:846-848` (`findIdByGeneration`); `mas_reports` table | Yes — `generateAndStoreResearchReport` (`researchPublish.ts:147`) stores via `storeReportAtGeneration` | The research-specific `generationId` value (what `researchReportToStoreInput` stamps) was not traced, so idempotency of a research re-store was not verified end-to-end — open item, not a finding | #308 |
| Unified report pipeline | capability | `src/services/unifiedReportPipeline.ts:1` (#914, #1329 C4), `:100` (`generateReportPdf`, exhaustive dispatch `screener`/`options`/`research`), stages `generateReportStage` / `storeReportStage` / `serveReportStage` | Yes, for PDF + canonical row — `researchPublish.ts:88-170` calls `generateReportStage` (type `research`) then `storeReportAtGeneration` | The pipeline's own `storeReportStage`/`serveReportStage` are not what research uses — research calls `storeReportAtGeneration` directly after the generate stage, so the fused pipeline is used in part, not end-to-end through its stage functions | #914, #1329, #1641, #680 |
| Report-dispatch confirmations (HITL) | seam | `src/agents/orchestrator/reportDispatch.ts:96` (`getReportDispatchHitl` — default ON, only explicit `"0"` opts out), `:117` (`createReportConfirmation`, id `rc_<8>`), `:151` (`decideReportConfirmation`); table `src/agents/orchestrator/tableSchema.ts:72` (#277); list route `src/agents/routes/reports.ts:360` | Yes — `deliverResearchReport` (`researchPublish.ts:577-600`) holds the whole delivery (Slack + email + webhook) and creates a confirmation when the flag is on | The hold creates kind `"email"` regardless of which channels would have fired — the confirmation kind does not describe the held delivery. The same table is not used for trades (next rows): report HITL and trade HITL are two systems sharing only the word HITL | #277, #308, #1144 |
| Trade proposal / approval flow | capability | `src/mcps/openaimp/meshDoorCommands.ts:719` (`start_trade_approval` — durable `TradingTradeWorkflow` run waiting up to 24h), `:770` (`decide_trade_approval`), `:468,524` (`propose_stock_trade`/`propose_options_trade`, #2349); gate `src/services/etradeExecutionGate.ts:90`, `src/services/etrade.ts:498-509` | No — research places no trades and never enters this flow ("Research only; no trades were placed", `researchPublish.ts`) | The approval flow exists, but it is opt-in per call: nothing forces a trade onto it (next row). The payment-draft HITL (`commands.ts:806`, authorize/reject a pending payment draft) is a third, separate HITL system | #2349 |
| Direct MCP placement (no gate) | gap | `src/mcps/openaimp/marketDataCommands.ts:437` ("No HITL gate exists on this path on either surface today"), `alpaca_place_order` at `:457`; `src/mcps/openaimp/etradeCommands.ts:380,415` | No — research does not trade, but the gap matters to OODA-adjacent work: an OODA idea is one Copilot call from an ungated placement | **Headline gap**: the proposal/approval flow and the placement tools are unconnected — #3661's acceptance (no copilot intent reaches `placeOrderRemote` without first existing as a proposal/draft row, pending trades listable) is not met on this path | #3661 (open — the comment is the evidence), #1727 |
| Research artifacts (XLSX/CSV) | capability | `src/agents/research-agent.ts:1003` (`generateAndStoreResearchArtifacts`) | Yes — called from `generateAndStoreResearchReport` (`researchPublish.ts:130`) | XLSX/CSV bypass the unified pipeline entirely: a ResearchAgent-owned artifact path with random 8-hex keys (not `generationId`-keyed), so no idempotency and no canonical-row linkage of their own — the canonical row carries the PDF key, the workbook keys ride the report body | #2167 |
| WinAnsi PDF sanitizer | standard | `src/trading/pdfText.ts:2` (`cleanForPdf`, #5109), used by `src/trading/researchReportPdf.ts:60,325` | Yes — the research PDF sanitizes before measuring | Fixed at the renderer level; the upstream cause (free-text `≥`/`⚠` in rejection reasons, theses, and delivery text — `researchPublish.ts` still emits `⚠` in Slack text) is untouched | #5109 |

## §7 Settings + flags

| Capability | Kind | Location | OODA uses it today? | Reuse gap | Owner |
|---|---|---|---|---|---|
| `mas_settings` (Orchestrator DO) | capability | `src/data/schemaComponent/doCatalogue.ts:811`; accessors `src/agents/orchestrator/reportDispatch.ts` | Yes — HITL flag + other dispatch settings | One of ≥3 KV settings homes; same idiom, different tables/DOs, no shared accessor. (Also listed in §6 as the HITL settings home — counted once there; the settings-home gap is recorded here) | #2390 (gate G-7) |
| `research_settings` (ResearchAgent DO) | capability | `src/data/schemaComponent/doCatalogue.ts:996`; `src/data/doSqliteResearchStoreAdapter.ts:27` | Yes — the OODA config home | Same idiom as `mas_settings`, separate table in a separate DO; nothing joins them | (no issue tag) |
| FeatureFlagPort (one flag system) | factory | `src/features/createFeatureFlagPort.ts:1`; facade `src/config/featureFlags.ts:1`; `src/features/featureFlagPorts.ts` (`ALL_FEATURE_FLAGS`) | No — no flag read on the research path | Flags and settings are parallel mechanisms (flags / KV tables / `config/*.json` / env vars / per-domain `*Modes.ts` vocabularies). No ONE settings home — at least five | #1806, #1815 (ADR 0006) |
| Tenant / commercial settings | capability | `src/data/commercialPorts.ts:151`; `src/data/inMemoryCommercialAdapter.ts:32` (tenantSettings map); route `/tenant-settings` (`src/data/commercialUrlCatalog.ts:112`); channel gates `src/services/tenantChannelGate.ts` | Partially — Slack gating resolves the tenant gate from the run owner's login; the research run itself does not read tenant settings | Tenant settings, DO settings, and config files can disagree about the same thing with no precedence rule visible in the research path | #3990 |

## §8 Catalogs + registries

| Capability | Kind | Location | OODA uses it today? | Reuse gap | Owner |
|---|---|---|---|---|---|
| Workflow catalog (`WORKFLOW_CATALOG`) | standard (typed declaration + pin) | `src/workflows/workflowCatalog.ts:486` (`assertWorkflowCatalog`), entries `:197–:472`, list `:475` | No. No `research` entry: `workflowById("research")` and `workflowByShortId("resrch")` are both `null` (pinned by `tests/chain_short_ids_4774.test.ts:179–180`). OODA's six stages live in the job-definition catalog instead | Research and feed are chain shapes, not catalog families — the catalog cannot answer "what runs OODA" or "what runs a feed pull". The Define flow had to grow a second catalog to cover them | #3069 / #3071 S1; #4774; #5430; #4772; #3285; #3186; #4067 |
| Job-definition catalog (`JOB_DEFINITION_SPECS`) | standard (externalized specs, the Define flow's catalog) | `src/supra/supraflo/core/jobDefinitionCatalog.ts:153` (specs), `:784` `listJobDefinitionSpecs`, `:812` `jobDefinitionSpec` | Yes — this is OODA's catalog home. `src/supra/supraflo/adapters/researchPipelineJobs.ts:449` builds the research job from `jobDefinitionSpec("research")`; `WorkflowDefinitionFlow` renders the `research` spec's six addressable stages (`src/client/WorkflowDefinitionFlow.tsx:48–66`) | Two catalogs cover overlapping ground with different shapes: workflow catalog = 7 families, no research/feed; job-definition catalog = 4 specs, incl. research/feed, no trading/payment/saga/strategy. Neither is the superset. #5257–#5262 is the open work to declare the remaining definitions | #4366; #6031; #6032; #5493 |
| Feed chain (`feedsrc`) | capability (chain shape, not a catalog entry) | `src/services/chainPipelineJobs.ts:97` (`FEED_CHAIN_SHORT_ID = "feedsrc"`), `:80–94`; shape registry `src/services/pipelineChains.ts:2–5,83` | Partially. OODA's `feed` stage pulls from a feed chain's dataset, but the OODA run itself is not a `feedsrc` chain and `feedsrc` is not resolvable as a workflow (`chainPipelineJobs.ts:164`: "the shape short id `feedsrc` is NOT a resolvable [workflow]") | `feedsrc` is a chain *shape* id, not a family id. A platform-admin tab reading only `WORKFLOW_CATALOG` cannot see feed chains at all | #3540 Pipeline J7; #4774 |
| Options-chain definition (decided-not-to) | seam (explicit exclusion) | `src/supra/supraflo/adapters/optionsChainPipelineJobs.ts:45` ("The chain job is NOT in workflowCatalog"); pinned `tests/options_chain_catalog_decision_5834.test.ts:22–28` | No | Deliberate, pinned — not a gap, but an admin tab must know the catalog is not exhaustive by design | #5834 decided-not-to |
| WorkflowCatalogPanel | capability (read UI) | `src/client/WorkflowCatalogPanel.tsx:18,280,288` | No. Panel lists the 7 catalog families only; there is no research row, no OODA run, no feed row | The "last run" join keys on `WorkflowFamily` (`:311–317`), so even if research were added to the catalog the join would need a family value the runs API emits — research runs are keyed `research:<runId>`, not a family | #3069 S4 / #3074 |
| WorkflowDefinitionFlow (Define view) | capability (define + schedule UI) | `src/client/WorkflowDefinitionFlow.tsx:4–7,201` (`POST /api/job-definitions/:id/define`); page `src/client/WorkflowCatalogPage.tsx:79–81` (`?tab=workflow-catalog&view=define`) | Yes. The Define view is the only catalog UI where OODA (`research` spec) can be defined and scheduled | Define covers only the 4 specs in `JOB_DEFINITION_SPECS`. Options/strategy/goal-chain/feed-chain/trading/payment/saga definitions are missing (#5257–#5262). The catalog *page* and the Define *view* read two different catalogs | #4366; #6031 |
| GET /api/workflow-runs | seam (read API) | Route `src/agents/routes/workflowRuns.ts`; panel read `src/client/WorkflowCatalogPanel.tsx:288`; ledger fold `src/supra/supraflo/core/runLedgerWorkflowRuns.ts:4–5` | No. OODA/research runs are not visible under this read as a catalog family (research family is not in `FAMILY_KINDS` — report-only runs carry family `Docs`) | A catalog admin tab cannot see OODA runs here; OODA runs surface in the ledger / ResearchRunsPanel instead | #4069/#4262 |
| Per-agent capability manifest (`resolveAgentCapabilityManifest`) | standard (per-agent-class capability spine) | `src/actors/capabilityManifest.ts:1–60` (header), `:64–116` (18 capability ids), `:540–560` (`resolveAgentCapabilityManifest`) | Partially, and only as a class posture. `ResearchAgent: {}` (`:392`) — an explicit empty record, i.e. pure fleet defaults: chat `not-implemented`, webhooks/email/scheduler/state/lifecycle/webSockets/workspace/webFetch/webSearch `enabled`, slack/voice/mcpClient/sandbox/browser/aiSearch/payments/observability `not-implemented`. Nothing OODA-specific is declared | **Not a platform capability registry.** It answers "can this agent class do X" — it does not list platform capabilities (workflows, jobs, brokers, venues), does not cover non-PortThink classes, and has no OODA/research entry beyond defaults. A platform-admin tab reading it would see agent postures, not platform capabilities | #3489 Uniform Copilot Standard S1, epic #3488; #3490–#3495, #3720, #3721, #3741 |
| Generic workflow capability (`GENERIC_WORKFLOW_CAPABILITY`) | capability (the ONE platform capability productized) | `src/actors/capabilityManifest.ts:563–732` (`PLATFORM_CAPABILITY_TERMS`, `:565–573`; record `:676–724`; `platformCapabilities()` `:729–732`) | Yes — by construction. OODA runs on this engine; the record's surfaces are the doors OODA uses. But OODA is not named in the record: it is the *generic* engine, family-agnostic | Exactly **one** platform capability is registered. There is no second entry (no delivery capability, no research capability, no broker/venue capability, no scheduling capability). `platformCapabilities()` returns a 1-element array by design; anything else a platform-admin tab needs does not exist as a registered capability | #3700; adoptions #3549 (families #3550–#3555); tenant instantiation #3687 |
| Fleet agent registry (`capabilitiesForClass` join) | seam | `src/agents/registry.ts:2213–2238` (`capabilitiesForClass`, re-exports `platformCapabilities`); view `src/services/meshRegistryView.ts:35,95–97,119,149,154` | Partially. ResearchAgent appears in the Agents view with its default posture; OODA as a *run/research capability* does not appear — the view is agent-centric | The closest thing to a platform-admin capabilities tab is the Agents view — and it is agent-centric, not capability-centric. No view renders `CAPABILITY_REGISTRY` or a capability-first index | #3489 S1; #3700 |
| `CAPABILITY_REGISTRY` (agentic) | standard (static capability inventory, code-read, not UI-read) | `src/agentic/capabilityRegistry.ts:52–77` (`CapabilityEntry`: id/stage/capability/source/inputs/outputs/provenance/owner/status/verification), 41 entries | Partially. Read at runtime by the agentic chain machinery — `src/agentic/chainExecutor.ts:460`, `chainGovernance.ts:116`, `jobSynthesis.ts:166`, `orchestrate.ts:267,411` (`catalogAgent`) — i.e. the planner/driver layer OODA-adjacent code uses. Not read by any client UI (no `src/client` importer found) | This is the most capability-like list in the repo (41 entries, owners, verification) — and **no admin tab reads it**. It is a planning-time registry for the agentic layer, invisible to operators. The open #2880 ("capability inventory with future extension points") is the filed recognition of this gap | #1118/#1116, #259/#959, #4178 |
| Job catalogue (`getJobCatalogue`, `config/job-catalogue.json`) | standard | `src/supra/supraflo/core/jobCatalogue.ts:371` (`getJobCatalogue`), `:428` (`creatableJobCatalogueEntries`); data `config/job-catalogue.json` | Yes — the nightly OODA schedule lives here as a derived record (`id: "nightly-research"`, callback `runResearchSchedule`, cron `0 21 * * 1-5`, #4241/#6298) — **not** creatable, **not** offered in the create form | Admin-readable as a *schedule/job* list, not a capability list; OODA's schedule is present but invisible in the picker | #5880; #4241/#6298 |
| Job-definition param registry + binders (`ENUM_SOURCES`, `PARAM_DERIVATIONS`) | seam | `src/supra/supraflo/core/jobDefinitionParamRegistry.ts:1–63`; binders `src/supra/supraflo/core/jobDefinitionParamBinders.ts:62` | Yes. The research spec's `universe` and mode params bind through it | A binding seam, not a capability list — but it *is* the one home for the two enum sources OODA's Define form offers | #5496; #6031/#6032; #6036 |
| Broker catalog (`BROKER_CATALOG`) | standard | `src/trading/brokerCatalog.ts:30` (`BrokerId = etrade\|alpaca\|public\|tastytrade`), `:237` (catalog), `:667` (`assertBrokerCatalogComplete`) | Yes. OODA's venue resolver refuses unknown brokers against `ROUTED_BROKER_IDS` (`src/services/researchVenue.ts:110`); the ResearchRunsPanel broker list is `[...ROUTED_BROKER_IDS]` via `describeResearchExecution` (`src/services/researchExecutionView.ts:103–107`) | Admin-readable as a *broker* list; the catalog is the broker home, but three different option builders sit on top of it (§9) | #3855 |
| Broker/asset/account registry (`buildDefaultRegistryWithHosted`, `BrokerAssetAccountRegistry`) | standard | `src/config/brokerRegistry.ts:17,89,148` | Partially. `BrokerDynamicMenu`'s picker reads it (`brokerOptionsFromRegistry(buildDefaultBrokerAssetAccountRegistry())`, `BrokerDynamicMenu.tsx:205–208`); the research venue resolver does not read it | A *runtime-patchable* broker registry — but the picker reads only the **seed**, not runtime patches ("a runtime-fetch picker is a follow-on", `BrokerDynamicMenu.tsx:201–202`) | #5097 Slice F0 of #5094 (extends #3855) |
| Vocabulary (`config/vocabulary.json` + `src/config/vocabulary.ts:35` `AXES`) | standard | `src/config/vocabulary.ts:35–45` (axes: `provider, dataset, universe, sector, exchange, broker, asset, mode`); defaults `:48` | Yes. Research spec params declare axes against it; `defaultTradingMode()` / `readTenantProvidersState()` fall back to its defaults in the OODA panel | Admin-readable as a *value* list (what a job may select), not a capability list — and it is the shared source the pickers *should* read (often don't, §9) | #5515; #5493/#5494 |
| Strategy registry + catalog (`StrategyRegistry`, `defaultRegistry`) | standard | `src/trading/options/strategies/registry.ts:8`; `src/trading/options/strategies/catalog.ts:123` (`defaultRegistry`); served at `GET /api/trading/options/catalog` | Yes. OODA's analyze stage ranks these strategies; the picker reads the same catalog | Admin-readable as a *strategy* list; the strategy picker is shared (§9), the thesis values that filter it are not | #391 |
| Stock pattern catalog / preset catalog | standard | `src/workflows/stockPatternCatalog.ts:34,77,100`; `src/workflows/stockPresetCatalog.ts:42–100` (8 starter presets) | No (stock-side; OODA is options) | Catalogs exist in code; the read-only catalog *tabs* they were built for are not built | #2764 programme (#2884 patterns tab, #2886 presets tab — both still filed-only per platform-improvements backlog) |
| Setup catalog (`listSetups`) | standard | `src/trading/setupCatalog.ts:22–31,118–122` | Partially — `pmcc` appears in OODA report cards (`ResearchRunsPanel.tsx:414`) | A setup list, not a capability list | (setup catalog; no issue tag) |
| Data-provider registry (`DataProviderRegistry`) | standard | `src/trading/dataProviders/registry.ts:124,127` | Yes. OODA's feed stage resolves providers through it | A provider registry (runtime), not an admin capability list | #1118, epic #1116 |
| Screening-provider registry | standard | `src/trading/screeningProvider.ts:260,303` | No evidence found | A provider registry, not a capability list | (screening; no issue tag) |
| Model/prompt registry (`MODEL_PINS`, `PROMPT_PINS`) | standard (pin list) | `src/mlsecops/modelPromptRegistry.ts:36,49,142,249–291` (`modelPinFor`, `promptPinFor`, `validateRegistry`, `checkModelPinsAgainstConfig`) | Yes — as a pin. The `researchAgent` model pin is recorded here; nothing renders it as a picker | A *pin/validation* list, not a picker and not admin-readable as capabilities | (MLSecOps eval gate; no issue tag) |
| Price catalogue / product catalogue | standard | `src/data/priceCataloguePorts.ts:217` (`PriceCatalogue`); `src/data/productCatalogue.ts:232` (`buildProductCatalog`) | No (OODA is unpriced) | Commercial catalogs, not platform capabilities | #2547–#2551; CPO lane |
| Copilot registry (`DEFAULT_COPILOTS`, `registerCopilot`) | standard | `src/client/chat/copilotRegistry.ts:46,83,462,466,481` | No — no OODA/research copilot entry found | A *chat copilot* registry, not a platform capability list | #3721 |
| Outcome catalog (`outcomeCatalog.json`, `OutcomeCatalogEntry`) | standard | `src/outcomes/outcomeCatalog.json`; `src/outcomes/outcomeAspects.ts:42,83` | Partially (run outcomes) | A message/outcome vocabulary, not a capability list | (outcomes; no issue tag) |
| Leg registry (`createLegRegistry`) | seam | `src/workflows/legRegistry.ts:23,45,74` | Partially (strategy legs) | An internal port map, not a capability list | (strategy legs; no issue tag) |
| IAAA endpoint catalog / platform URL catalog / commercial URL catalog | standard | `src/client/iaaaEndpointCatalog.ts`; `src/data/platformUrlCatalog.ts`; `src/data/commercialUrlCatalog.ts` | No | Endpoint/URL inventories, not capability lists. (The IAAA endpoint catalog is precedent for a big static client-side catalog with no server route — "no new server route serves this data") | (IAAA / platform; no issue tag) |
| Schema catalogues (`buildOrmCatalogue`, `buildDoCatalogue`, `buildDmlCatalogue`, …) | standard | `src/data/schemaComponent/catalogue.ts:186`; `ormCatalogue.ts:538`; `doCatalogue.ts:1542`; `dmlCatalogue.ts:278` | No | Schema inventories, not capability lists | (data layer; no issue tag) |
| Fleet / run registries (`FleetRegistryStore`, `RunRegistry…`, adapters) | standard | `src/data/fleetRegistryPorts.ts:65`; `src/data/runRegistryPorts.ts:120`; adapters `d1FleetRegistryAdapter.ts`, `doSqliteRunRegistryAdapter.ts`, … | Partially (run records) | Persistence ports, not capability lists | (fleet/run stores; no issue tag) |
| Error/observability catalogs (`ObsCatalogEntry`, `BatchManifest`) | standard | `src/observability/otelMessages.ts:164,341`; `src/workflows/stageBatching.ts:73` | No | Message/manifest plumbing, not capability lists | (observability; no issue tag) |

**Headline for §8:** the repo has ~20 things named registry/catalog/manifest. Exactly **two** are capability lists
an admin tab could read — `CAPABILITY_REGISTRY` (41 entries, no UI reader) and `platformCapabilities()`
(1 entry, rendered only as a section of the agent-centric Agents view). Everything else is a domain inventory
(brokers, strategies, jobs, providers, prices, schemas) or an internal seam.

## §9 Pickers

Finding: **no `*Picker*` component file exists anywhere in `src/`** — every picker below is a `<Select>`
(or modal/button) built on the shared `ui/Select` primitive, or a named function. There is no `Picker`
component convention to reuse; sharing happens (when it happens) at the options-source level.
Shared = one picker/options-source reused across surfaces (consumers named). Duplicated = two or more
surfaces pick the same thing with separate code/option sources (locations named).

| Picker | Kind | Location | OODA uses it today? | Shared vs duplicated | Reuse gap | Owner |
|---|---|---|---|---|---|---|
| Broker picker — settings (`BrokerDynamicMenu`) | picker | `src/client/BrokerDynamicMenu.tsx:197–208` (options from registry), `:822` (render); re-exported `src/client/ETradeDynamicMenu.tsx:7–8`, `src/client/SettingsMenu.tsx:1` | No. OODA does not render it | **Shared** (one menu; consumers `src/client/Chat.tsx:188`, `src/client/NavSettingsPage.tsx:98`, `src/client/TradeHub.tsx:76`) — but the *broker choice* is re-picked elsewhere (next rows) | Reads only the registry **seed**, not runtime operator patches (`BrokerDynamicMenu.tsx:201–202`); the menu is settings-only, so run/schedule surfaces re-implement the choice | #3855; #5097; #6147 S1 |
| Broker picker — OODA run (`ResearchRunsPanel` broker/mode selects) | picker | `src/client/options/ResearchRunsPanel.tsx:698–719` (Broker/Venue + Mode `<Select>`s), `:481–483,611` (POST `/api/research/run` with `{brokerId, mode}`), options from `GET /api/research/settings` → `execution.venues` (`:493–496`, `src/services/researchExecutionView.ts:103–107`: `brokers: [...ROUTED_BROKER_IDS]`, `modes: [...RESEARCH_VENUE_MODES]`) | Yes — its own. This is the OODA broker picker, and it is a third implementation | **Duplicated** — broker is picked in 3 render sites: `BrokerDynamicMenu.tsx:822`, `ResearchRunsPanel.tsx:698`, `RunTargetFields.tsx:64–76`; option sources differ (registry seed vs `ROUTED_BROKER_IDS` vs `BROKER_CATALOG` filtered by `supports.optionChains`) | Three broker pickers, three sources, no shared broker-picker component. The OODA one at least reads the served venue list (validated enum, #5975) — the only one that does | #5912; #5975; #6301 |
| Broker/mode/account override (`RunTargetFields`) | picker | `src/client/scheduledOptionsManager/RunTargetFields.tsx:14–130` | No (options schedules only; OODA runs don't go through it) | **Duplicated** (broker/mode picked here *and* in `BrokerDynamicMenu` *and* in `ResearchRunsPanel`; this one is options-only, `if (jobType !== "optionsAnalysis") return null`, `:52`) | The "ONE selection" claim holds only inside `ScheduleFormModal`; across the app there are three | #5189; #5879 |
| Broker option builders (×3, two same-named) | seam | `src/client/brokerOptions.ts:84` (`brokerOptions`, from `BROKER_CATALOG`); `:103` (`brokerOptionsFromRegistry`, from the registry); `src/client/vocabularyOptions.ts:96` (`brokerOptions`, from the `broker` vocabulary axis) | No (OODA reads `ROUTED_BROKER_IDS` via the execution view, none of these three) | **Duplicated** — three builders, two sharing the name `brokerOptions`. Consumers found: `brokerOptions.ts` → `src/client/tenantProviders.ts:130` (label lookup only, not a picker render); `brokerOptionsFromRegistry` → `BrokerDynamicMenu.tsx:206`; `vocabularyOptions.brokerOptions` → **zero render consumers found** (only its definition) | A vocabulary-axis broker picker exists and nothing renders it; the OODA panel bypasses all three. The intended "one home" is split three ways | #3855; #5097; #5515/#5965 |
| Mode / paper-live picker | picker | `BrokerDynamicMenu.tsx:878–880` (live toggle); `ResearchRunsPanel.tsx:712–719` (Mode select from `execution.venues.modes`); `RunTargetFields.tsx:87–91` (Paper/Live override); `Chat.tsx:208–210` (derived `accountMode`, PROD→live else paper) | Partially. OODA uses its own Mode select (`ResearchRunsPanel.tsx:712`); the *default* now resolves from the one home per #6301 | **Duplicated** — 4 sites pick/derive mode with different sources (menu toggle, served venues, catalog `paperMode`, env-derived) | Mode has a ruled one home for *defaults* (#6301) but no shared mode *picker*; each surface re-renders the choice | #5879; #5912; #6301 |
| Model picker (`EtapiConfigModal` — Workflow Model Selection) | picker | `src/client/options/EtapiConfigModal.tsx:57–72` (state), `:615–659` (4 `<Select>`s: Default Flagship, Options Ideas Evaluator, Multi-Leg Comparator, NLQ Validator), `:236–246` (save maps them onto `defaultModel/fastModel/taskModels.*`); options from `getAiConfig().availableModels` (`src/config/etapiConfig.ts:441–480`, 5 models) | No — and this is the gap. There is **no researchAgent select** in the modal: the research agent's model (`researchAgent: "@cf/zai-org/glm-4.7-flash"`, `etapiConfig.ts:508`) is a code default only, resolved server-side by `resolveAiModelName(env, "researchAgent")` (`src/agents/research-agent.ts:245`). The missing entry is what made the OODA button fail deterministically with `Invalid model id "researchAgent"` before #5109/#6297 | **Duplicated / incomplete** — model selection lives in one modal for 4 roles, in code defaults for `researchAgent`/`marketResearch`/`orchestrator`/`searchAgent`/`voiceStt`/`voiceTts` (`etapiConfig.ts:253–254,441–520`), and as a validation-only pin list in `modelPromptRegistry.ts` (no UI) | No shared model picker covers all task roles; the research agent's model — the one that broke OODA — is not pickable anywhere in the UI | #930; #5109 |
| Schedule / job picker (`ScheduleFormModal` Job select) | picker | `src/client/scheduledOptionsManager/ScheduleFormModal.tsx:145–168` (options from `creatableJobCatalogueEntries()`, `src/supra/supraflo/core/jobCatalogue.ts:428`); universe `:221` via `universeOptions("screener")`; tenant-default line `:180–196`; `ActiveBindingBadge` `:201–209` | No. OODA's nightly schedule is not creatable here (derived-record, §8); OODA is scheduled via the Define flow instead | **Shared** as a picker (single Job select), **duplicated** as a scheduling surface — see next row | The create-form picker offers 3 jobs; the Define flow offers 4 specs (incl. research); the nightly OODA schedule is in neither picker. Three ways to schedule, none complete | #5880; #1499; #5879 |
| Schedule picker — Define flow (job-definition select) | picker | `src/client/WorkflowDefinitionFlow.tsx:201–254` (define + schedule from `GET /api/job-definitions`, `src/agents/routes/jobDefinitions.ts:230`) | Yes — the only picker through which OODA can be scheduled from the UI | **Duplicated** with the `ScheduleFormModal` job picker (different source catalog, different job set, different schedule machinery on the surface though the same `POST /api/schedules/create` underneath) | Two schedule pickers, two catalogs, overlapping but different job sets; no unified "pick a job, pick a schedule" surface | #4366; #6031 |
| Strategy picker (`StrategyLibraryModal`) | picker | `src/client/options/StrategyLibraryModal.tsx:112`; consumers `src/client/ScannerPanel.tsx:1363–1370` and `src/client/options/StrategyDiscoveryPanel.tsx:3448` | Partially. OODA's analyze stage ranks these same strategies, but the OODA surface has no strategy picker — strategy selection for OODA is not user-facing | **Shared** — genuinely one modal, two consumers ("single source of truth, multiple representations", `StrategyDiscoveryPanel.tsx:1540`) | The one clean shared picker in the inventory. Counterpoint: `ScannerPanel` also has `StrategyCatalogBrowser` (`:916,1320`, browse vs pick) and the profile form's `allowedStrategies` is a free-text comma list (`:1483`), so strategies are still chosen three ways in one file | #391; #450 |
| Best-trade picker (options ranking) | capability (ranking, not a UI select) | `src/trading/options/recommendationAgent.ts:78,106,206` (`pickBestTrade`, `pickBestNoViewTrade`); panel `src/trading/options/panelPipeline.ts:34,63,130`; route `POST /trading/options/best-trade` (`src/agents/routes/optionsProviderGate.ts:102`) | Yes, as the engine. OODA's analyze stage uses this ranking; there is no OODA-side best-trade picker UI | **Shared** as an engine (one `RecommendationAgent`, one route) | No stock-side equivalent: the first `enter_long` signal wins with fixed qty 10 — platform-improvements rank 6, #5200 ("Ranked stock setups — the stock-side pick") | #534 |
| Thesis / outlook picker | picker | `src/client/ScannerPanel.tsx:113–120` (`THESIS_OPTIONS`: bullish/bearish/range_bound/large_move; used `:1341` scan form and `:1478` profile form); `src/client/options/OptionsResearchPanel.tsx:1387–1391` (hardcoded same 4, different label "Large move, direction unknown"); `src/client/scheduledOptionsManager/DiscoveryFormSections.tsx:123–137` (hardcoded same 4); `src/client/scheduledOptionsManager/ThesisRiskFields.tsx:19–30` (**different set**: bullish/bearish/neutral/directional, "Market Thesis / Outlook") | No. OODA runs carry no user-picked thesis; the research config has its own filter fields (`ResearchRunsPanel.tsx:748+`) | **Duplicated** — 4 render sites, 2 incompatible value sets (`OptionThesis` 4 vs `bullish/bearish/neutral/directional`). `THESIS_OPTIONS` is shared only *within* `ScannerPanel.tsx` | The same word "thesis" means two different enums. Nothing (no vocabulary axis — `AXES` has no thesis axis, `vocabulary.ts:35`) standardizes it | #450; #2283 |
| Risk-profile picker | picker | `src/client/ScannerPanel.tsx:120–121` (`RISK_PROFILE_OPTIONS`: conservative/balanced/aggressive; used `:1376` and `:1517`); `src/client/scheduledOptionsManager/ThesisRiskFields.tsx:32–44` (hardcoded same 3 values, different labels "Conservative (High POP > 65%…)" etc.) | No | **Duplicated** — 2 sources for the same 3 values; the ScannerPanel const is shared in-file only | Same 3 values, two hardcoded lists, different labels. A vocabulary-axis candidate (no `riskProfile` axis exists) | (risk profile; no issue tag) |
| Regime picker | — (none exists) | `src/client/options/strategyDiscoveryEngine.ts:145–147,397–416` (regime *derived* from optimization factors); display only `src/client/options/StrategyDiscoveryPanel.tsx:1802–1806` (badge) | No | **N/A — no picker** | Not a duplication gap but an absence: if a platform-admin tab should let an operator pick a regime, there is nothing to read. Recorded as "no picker" rather than invented | (strategy discovery; no issue tag) |
| Account / binding picker | picker | `src/client/AccountBindingSelector.tsx:1–30` (full selector + registry manager, `/api/broker/account-binding`); `src/client/InlineAccountBindingSelector.tsx:1–30` (compact order-ticket switch, #6153); display `src/client/ActiveBindingBadge.tsx:1–30` (masked `••••<last 4>`, #5099); store `src/client/accountBindingStore.ts` | Partially. OODA surfaces show the `ActiveBindingBadge` (e.g. `ScheduleFormModal.tsx:201`); OODA runs do not pick an account — the run resolves the stored binding | **Shared** (one store `accountBindingStore.ts`; two picker renders + one display; `Inline…` explicitly "no new store, no new route, no new fetch path") — **except** `RunTargetFields.tsx:97–110`, where the schedule account is a free-text `TextInput` ("Broker's default account"), not a picker at all | The account *store* is shared but the schedule form's account field bypasses it with free text — the one place an operator can type an account id nothing validates until the run | #5113/#5097; #5099 F2; #6153 |
| Universe picker | picker | `src/client/vocabularyOptions.ts:40–57` (`universeOptions("screener"\|"index")`); renders `ScheduleFormModal.tsx:221`, `src/client/options/ScheduledOptionsRunForm.tsx:170` (both with `withLegacyValue`, `:101–109`); OODA's own: `ResearchRunsPanel.tsx:754–765` (universes from `GET /api/research/settings`, `:468–496`, #6032) | Partially — its own source. OODA's universe select reads the settings-served list, not `universeOptions` | **Duplicated source, shared render pattern** — 2 render sites share `universeOptions`; the OODA site uses a third source (settings API). Values agree today (both ultimately the #6032 allow-list) but through different code paths | The vocabulary reader exists precisely to end per-file universe lists (#5965 header); the OODA panel predates/ignores it | #5965; #5515; #6032 |
| Provider / data-source picker | picker | `src/client/vocabularyOptions.ts:86–94` (`providerOptions`, axis `provider`); render `src/client/TenantAdminPanel.tsx:287` | No | **Shared** (one options function, one known render; tenant settings PATCH accepts the same canonical id) | Thin sharing — one consumer. The settings surface previously took the provider as free text (#5965 header); verify no other free-text provider field remains — not established in this survey | #5993; #5965 |
| Preset picker (stocks) | picker | `src/client/scheduledOptionsManager/ScheduleFormModal.tsx:91–93,120–132` (stocks presets via `listPresets`, filtered `assetClass === "stocks"`, "No preset" fallback) | No (stock schedules) | **Local** — single consumer found; presets themselves come from the preset catalog (`stockPresetCatalog.ts`) only for starters | Preset *catalog* tabs (#2884/#2886) are filed-only; the picker reads the live preset store, not the catalog | #1499 (#940-E) |
| Strategy-profile picker (scheduled discovery) | picker | `src/client/ScheduledOptionsManager.tsx:199,319` ("Strategy Profile picker"; `src/client/scheduledOptionsManager/profileDerived.ts:61`, `systemJobs.ts:19`) | No | **Local** — scheduled-options surface only | Saved-view discovery re-runs a profile verbatim; no shared profile picker elsewhere | #28 |
| Date picker (target date) | picker | `src/client/options/OptionsResearchPanel.tsx:1397–1406` (text `YYYY-MM-DD` + native `<input type="date">` side by side) | No (manual research panel, not OODA) | **Local** | Trivial; noted only because the task asked for *every* picker — the only date picker found. (File-input primitive `src/client/components/ui/FileInput.tsx:18` and `CorpusTab.tsx:112` are the only other "picker" mentions; both are file pickers, out of scope) | (options research; no issue tag) |

**Picker count:** **8 shared** — BrokerDynamicMenu, StrategyLibraryModal, ThesisRiskFields (component),
ScheduleFormModal Job picker, vocabularyOptions universe/provider options, account pickers (shared store, 2 renders +
badge), best-trade picker (engine), provider picker — **9 duplicated** — broker (3 sites), mode (4 sites),
broker option builders (3 builders), thesis (4 sites, 2 enums), risk profile (2 sources), account (free-text bypass
in RunTargetFields), universe (2 sources incl. OODA's own), schedule/job (2 pickers, 2 catalogs), model (modal vs
code defaults vs pins; researchAgent unpickable) — **plus 1 absent** (regime: no picker, derived only).
The single most-duplicated choice is **broker/mode**: picked in three render sites from three option sources, with
a fourth derivation in `Chat.tsx`, while the *defaults* were only recently unified into one home (#6301).
The single most-consequential missing picker is the **research-agent model**: the one model whose absence broke
OODA deterministically is still not selectable in any UI.

## §10 Appendix — candidate capabilities from the platform-improvements doc (doc only, not code-verified)

Source: `docs/architecture/enterprise/platform-improvements.md` — a **doc, not a registry**: a ranked
survey checked 2026-11-23 by GitHub read-back, 36 ranked issues + backlog + cross-lane lists. It names no
code location for most entries; ranks are as printed. Only entries not already inventoried in §§1–9 are
listed (overlaps are noted, not repeated). These are candidates for registry entries, not verified entries.

| Rank | Issue | Capability (one line) |
|---|---|---|
| 1 | #3661 (#2764) | HITL/proposal gate on the MCP trade path — no trade executes without user approval (pairs with rank 2). |
| 2 | #5203 (#3519†) | Proposal queue: copilot trade intents wait as reviewable proposals before money moves. |
| 3 | #3542 (#2764) | Delivery as a scheduled job (now/interval/cron/one-time/delayed) — delivery stops being a buried stage. |
| 4 | #5263 (#4773) | UX control to change a family's default execution mode (overlaps §8 catalog gap; blocker is rank 5). |
| 5 | #5257–#5262 (#4773) | Declare the remaining job definitions — options, strategy, goal, options-chain, feed, trading/payment/saga decision-first (overlaps §8: the second catalog's missing entries). |
| 6 | #5200 (#5199) | Ranked stock setups / Top setups — the stock-side pick (overlaps §9: stock has no best-trade picker). |
| 7 | #5502 (#5056†) | Self-RSI sandbox synthesis pipeline: research → synthesize → backtest → 1-click activation cards (human decides). |
| 8 | #3908 (#3907†) | Paid-job credit/refund path for reaped/failed x402 jobs — no such mechanism exists today. |
| 9 | #5216 (#5199) | Per-family pipeline-job schedule tools (enrich/analyze/generate/deliver) — read/change a pipeline job's schedule like feed jobs allow. |
| 10 | #5208 (#5199) | Proactive hedge check (on schedule / on position open / MCP) — hedge drafts appear without being asked for. |
| 11 | #5205 (#5199) | Surface rebalance proposals (route + panel) — computed drift-rebalance proposals become visible/actionable. |
| 12 | #5211 (#5199) | Production trigger for the golden-task eval harness — scheduled eval passes score the doors. |
| 13 | #5213 (#5056†) | Wire sandbox strategy synthesis into the self-RSI path + activation cards (likely folds into rank 7). |
| 14 | #5212 (#5058†) | Hand introspection proposals to the proposal pipeline (prose → filed/tracked proposals). |
| 15 | #5202 (#5199) | LLM-vs-quant comparison track record across runs. |
| 16 | #5207 (#5199) | Goal-scenario discovery triggers (portfolio / regime / events) — goals discovered from the live portfolio. |
| 17 | #5204 (#5199) | List pending workflow-backed trade-approval waits — started waits become visible/actionable. |
| 18 | #5220 (#3122) | Schedule/goal approvals queue in the live approvals tab — human gate on agents scheduling work. |
| 19 | #5209 (#3695) | MCP explorer catalog generated from the live tool list — all 144 tools browsable/testable (a live catalog, not a static list). |
| 20 | #3676–#3679 (#3675) | Realtime RSI S1–S4: 30-min scoring loop, ticker, paper orders (HITL), portfolio. |
| 21 | #3213, #3217, #3219, #3220, #3201, #3202, #3205, #3206, #3207, #3223 | Agentic stage control set: introspection, discrete stages, per-stage params, AOP config, execution-mode UX, queue concurrency. |
| 22 | #5264 (#5080) | Audit Vault vs canonical IAAA audit store — decision owed on what the Audit Vault shows. |
| 23 | #3732 (#581) | Enable the specs/ research pipeline for Stock Copilot (FEAT-101–107 + isolation model). |
| 24 | #773 (#581) | OODA: feed evaluation outcomes into screener gates (closes the OODA loop; screener learns from measured accuracy). |
| 25 | #2863 (#2764) | Report replay from persisted data — same report from any given day, no re-fetch/re-charge. |
| 26 | #5214 (#5199) | Select the dataset-backed options-chain source when fresh (stop paying for live fetches already on disk). |
| 27 | #5215 (#5199) | Per-tenant credential store wired into resolution + migrate (one tenant's keys never leak into another's calls). |
| 28 | #5206 (#5199) | First producer for composition repairs (policy exists/tested; nothing produces its inputs). |
| 29 | #5217 (#5199) | Daily QA sweep: implement it or remove the goal (today records "success" while executing nothing). |
| 30 | #5218 (#4174) | Opportunity hunt: implement it or remove the goal (fails every firing, stays due). |
| 31 | #5219 (#1819) | Read surface for the resource comparison report. |
| 32 | #5221 (#5199) | List/inspect surface for synthesized goal chains. |
| 33 | #2773 (#2764) | Pareto-frontier evaluation for stock screening (real multi-objective tradeoffs, no disguised single score). |
| 34 | #3698 (#3695) | UX harmonization S3 — platforms.md conformance audit (presets, left nav, top nav). |
| 35 | #3998 (#3695) | Enable the remaining GitHub templates & community capabilities. |
| 36 | #2772 (#2764) | FINRA/SEC applicability assessment + NextGenTP legal platform — **BLOCKED, do not build** (needs named human legal authority + counsel review). |
| backlog (unranked) | #2880 | Capability inventory with future extension points (directly overlaps §8: `CAPABILITY_REGISTRY` has no UI reader). |
| backlog (unranked) | #2884 / #2886 | Patterns tab / Presets tab — read-only stock pattern/preset catalog tabs (overlaps §8: catalogs exist, tabs don't). |
| backlog (unranked) | #2890 | Research subtabs migration (7 subtabs to canonical lifecycle). |
| backlog (unranked) | #2910–#2914, #2809, #2827 | G3–G7 one-engine gaps + Phase 2 slices (canonical rows, generation path, failure-path row, delivery bridge, `StockScreenRunSpec`, `ScreenExecutionBroker`). |
| cross-lane | #6079–#6086, #6078 (CEO) | Full-stack queue-workflow programme: UX-URL graph composition, AOP, J-stack graph execution, canonical spec/run API, MCP workflow catalog + controls, durable queue handoff, bounded Copilot composition, release/ops. |
| cross-lane | #6131–#6139, #6056, #6052–#6053 (CFO) | Data-foundation D1-first (envelope + FKs, D1-first watchlists/memory/marketplace/sessions/audit); 63-store inventory follow-ups. |
| cross-lane | #6172–#6174, #6265–#6266 (CTO) | Universal validated ExecutionContext across API/MCP/observability; stamp it into queued MCP job payloads. |
| cross-lane | #6289 (COO) | OODA settings page manages/displays the effective execution configuration (#5975 UX slice). |
| cross-lane | #3827, #3830–#3837 (#3695) | Standards programme: feature flags as a product, WCAG 2.2 AA, HAX Copilot patterns, OWASP agentic safety, DTCG tokens, AST codemods, schema-driven views, dual-surfacing handoffs, standards checklist as a gate. |

## §11 Platform-admin design — the "Platform capabilities" sub-tab

### 11.1 The surface today

There is no server route for `?tab=platform-admin`. It is a client-side tab rendered inside the shell,
with the sub-view carried in the shared `view` query param (`?tab=platform-admin&view=<section>`).

**Declaration points (three, not one):**

| # | Declaration point | What it declares |
|---|---|---|
| A | Route table: `src/client/routes.ts:102-104` (`ROUTES` loaded from `src/client/nav-config.json:2`) — the `platform-admin` entry is at `src/client/nav-config.json:358-370` (`navOrder: 15`, `defaultVisible: true`, badge `Admin`, category `Platform`) | The tab id exists, its nav label/order/visibility, its breadcrumb (`Platform Admin`) |
| B | Section config: `src/client/platformAdminConfig.ts:16-23` (`PlatformAdminSectionId` union) + data `src/client/nav-config.json:2300-2349` (`platformAdminSections`, 7 items) | The set of valid section ids, their labels/descriptions/icons — the data the left nav and the section guard read |
| C | Page tabs (hardcoded): `src/client/PlatformAdminPage.tsx:92-100` (`PLATFORM_ADMIN_TABS`) + one `<TabPanel>` per section at `:185-247` | Which sections actually render, and with which panel component |

Generic plumbing (no per-section edit needed): `src/client/Chat.tsx:1226` (`TAB_CONTENT` map,
`"platform-admin"` entry at `:1291-1298` renders `<PlatformAdminPage … />` unconditionally);
`src/client/router.ts:28` (`parseTabFromSearch`) and `:443-445` (`goToTab`);
`src/client/deepLinks.ts:57` (`platform-admin:<section>` → `{ tab: "platform-admin", view: section }`);
`src/client/PlatformAdminPage.tsx:112-121` (initial section from prop, else `parseViewFromSearch(…, isPlatformAdminSectionId)`,
else default `"ads"`); `src/client/PlatformAdminPanel.tsx:412-415` (`isPlatformAdminSectionId` is itself
config-driven — a new id added to the config is accepted by the guard and the router with no code change there);
`src/client/navConfig.ts:49,222-226` and `src/client/platformAdminConfig.ts:54-66`
(`PLATFORM_ADMIN_NAV_ITEMS`, derived from the config) — the left-nav sub-menu items are **derived from
declaration point B**, so adding an item to `nav-config.json:2300` propagates to the nav, to deep links,
and to the section guard for free. Only declaration point C (the page's tab list + panels) is hardcoded
and needs a manual edit per section.

**7 existing sub-views** (declared in all three places):

| `view` id | Tab label | Panel rendered (`PlatformAdminPage.tsx`) |
|---|---|---|
| `ads` | Ads & Banners | `AdsSection` (`:185-194`, from `PlatformAdminPanel.tsx:77`) |
| `provenance` | Diagnostics & Provenance | `ProvenanceSection` (`:196-200`, from `PlatformAdminPanel.tsx:189`) |
| `api-keys` | API Keys | `ApiKeysPanel` (`:202-210`) |
| `tenants` | Tenants | `TenantAdminPanel` (`:212-220`) |
| `channels` | Channels | `ChannelsAdminPanel` (`:222-230`) |
| `accounts` | Accounts | `AccountAdminPanel` (`:232-240`) |
| `engine-tuning` | Engine Tuning | `EngineTuningPanel` (`:242-247`, from `options/EtapiConfigModal`) |

**Retired sections (do not resurrect; the redirects are the map):** #4585: `data-providers`,
`data-lifecycle`, `downloads` → DataHub (`?tab=data-hub`); `iaaa-admin`, `users`, `admin-access` →
SecurityHub (`?tab=security-hub`) — redirect `src/client/router.ts:244-283`
(`legacyPlatformAdminHubRedirect`), applied in `Chat.tsx:135-145`. #4530/#4575: `products`,
`free-runs` → Product Hub (`src/client/router.ts:206-221`, `legacyProductRedirect`). #3121 S2 / #4561:
`scheduled-goals`, `jobs`, `background-tasks` → Schedules home (`?tab=schedules`).
See `src/client/PlatformAdminPage.tsx:1-51` header comment, which records this history and the current
count of 7.

**Gating:** the page itself performs **no platform-admin membership check**: `Chat.tsx:1291-1298`
renders `PlatformAdminPage` for anyone on the tab, and the page has no gate prop. Visibility is governed
by the nav-availability endpoint: `src/server/routes/nav.ts:400` — `platform-admin` and `tenant-admin`
personas see the entire (base) menu; the header comment at `:385-390` states availability is "a UX
narrowing, never an authorization gate". Enforcement lives on the API routes, not on this page render.
Consequence: putting the capabilities list under this tab inherits exactly the same posture as `ads` —
visible to whoever sees the tab, with no per-view authorization. If the capabilities list ever needs a
stronger gate than the tab itself, that is a separate decision; do not invent one in the build PR.

**Drift found:** `src/client/nav-config.json:914` (`subMenus["platform-admin"]`) lists **5** items — it is
missing `channels` and `engine-tuning`. It is dead data in the nav build: `platform-admin` is in
`hostedIds`, so `src/client/navConfig.ts:76` (`SUB_MENU_CONFIGS[r.id]`) never runs for it, and the live
sub-menu is `PLATFORM_ADMIN_NAV_ITEMS` from `platformAdminSections` (7 items). The build PR for the new
tab must either update this 5-item list to 8 or delete it — leaving the drift in place would leave a
second, wrong list of the tab's sections in the repo. (No live consumer of the 5-item list was found;
verify before deleting.)

### 11.2 The `ads` view — placement mechanics yes, data pattern no

- `src/client/PlatformAdminPage.tsx:185-194` — `<TabPanel idBase="platform-admin" tabId="ads">` renders
  `<AdsSection … />` inside a `<Card>`. `AdsSection` lives in `src/client/PlatformAdminPanel.tsx:77-187`
  and is shared by two hosts: the page above, and the legacy drawer `PlatformAdminPanel` (`:350-360`).
  The drawer file is marked `@deprecated superseded by src/client/PlatformAdminPage.tsx`
  (`PlatformAdminPanel.tsx:1-4`) but is still mounted by `src/client/components/NavigationMenu.tsx:821-827`.
  The new sub-view belongs in the **page only** — do not add it to the deprecated drawer.
- `AdsSection` is a hardcoded settings form, not a data-driven list: state is a fixed-shape
  `AdBannerConfig` (`src/client/adBannerConfig.ts:5-14`): master `enabled` plus three hardcoded toggles —
  `showSponsorSpotlight`, `showAdNetworkStrip`, `showGoogleAdUnits` — and a per-tab visibility map
  seeded from `src/client/ad-display.config.json`. The three toggles are literal JSX in
  `PlatformAdminPanel.tsx:117-169`; adding a fourth ad surface means editing the component. Persistence
  is `localStorage` (`adBannerConfig.ts`, keys `cfagent_ads_master_enabled` /
  `cfagent_ads_banner_config`), owned by the page (`PlatformAdminPage.tsx:123-134`). The only server
  input is the tier allowance: `Chat.tsx:642-655` fetches `GET /api/ads/banner-config` into
  `ServerAdsConfig` and ANDs it over the local preference — the server can suppress, never force ads on.
- **Verdict: do NOT follow the ads pattern for the list** — it is the anti-pattern for this task (a fixed
  set of toggles written as literal JSX over localStorage state; a capabilities list built that way would
  need a component edit per capability, which is exactly what "dynamically updated" forbids).
  **Do follow `ads` for the placement mechanics**: one id added to the `PlatformAdminSectionId` union +
  one item in `nav-config.json` `platformAdminSections` + one entry in `PLATFORM_ADMIN_TABS` + one
  `<TabPanel>` — after which the URL, the left-nav sub-item, the deep link, and the section guard all
  work with no further edits. **Follow instead, for the list itself, the WorkflowCatalogPanel pattern**:
  the panel calls a `list…()` accessor at render time and maps over the result
  (`src/client/WorkflowCatalogPanel.tsx:280` calls `listWorkflows()`).

### 11.3 Does a capability registry already exist? — No (not one the tab can read)

Four candidates examined. Each is real, each is the wrong shape or the wrong axis:

- **`src/actors/capabilityManifest.ts`, platform part (closest in name).**
  `PLATFORM_CAPABILITY_TERMS` (`:599-604`): five terms for the workflow-execution layer only.
  `GENERIC_WORKFLOW_CAPABILITY` (`:658-728`): exactly **one** entry — the generic workflow engine as a
  Technology Platform product, with its five terms mapped to mechanisms (`module` + `exportName` +
  `note`), four `surfaces`, and `consumption` as prose strings linking adoption issues (`#3549`,
  `#3550–#3555`) and tenant instantiation (`#3687`). `platformCapabilities()` (`:730-732`) returns
  `[GENERIC_WORKFLOW_CAPABILITY]`. The header comment (`:586-595`) states the rule this task wants —
  "derived from this module, never a hard-coded list in the view" — and
  `tests/generic_workflow_capability_3700.test.ts:96` pins `platformCapabilities()` to exactly that one
  entry, with a per-term mechanism-existence pin (`:53-87`). Who reads it: re-exported at
  `src/agents/registry.ts:2238`; composed into the Agents-view payload by
  `src/services/meshRegistryView.ts:39,154`, served by `GET /api/agents/registry`
  (`src/agents/meshRegistryRoute.ts:15,38`). But the client panel that fetches that route,
  `src/client/AgentsPanel.tsx:68`, **never renders** `platformCapabilities` — so even the one entry has
  no UI today. **Verdict: keep as-is; the new registry references it as one entry's source, it does not
  absorb it.** (Its only runtime import is a pure resolver from `./thinkPortMapping` (`:71-74`), whose
  own imports are all `import type`, so its transitive closure is type-only and client-bundle-safe in
  practice — but do not stretch it: its `PlatformCapability` shape (`:625-652`) is workflow-engine-shaped
  by design, and the #3700 conformance test requires every term to map to a real exported mechanism.)
- **`src/workflows/workflowCatalog.ts` (closest in pattern).** `WORKFLOW_CATALOG` (`:451`),
  `listWorkflows()` (`:462-464`), `workflowById` / `workflowByShortId` (`:467-479`),
  `assertWorkflowCatalog` (`:486+`). Seven workflows; `src/client/WorkflowCatalogPanel.tsx:18-23`
  value-imports `listWorkflows` and calls it at render (`:280`) — the working precedent for "tab reads
  a registry at render time, no hardcoded list in the UI". **Verdict: not the registry itself, but the
  pattern to copy — and a future join could derive the workflow-kind entries of the new registry from
  it rather than duplicating them.**
- **`src/agentic/capabilityRegistry.ts` (closest in shape).** `CAPABILITY_REGISTRY` (`:77+`): **41
  entries**, zero imports — a pure-data leaf. Shape per entry (`:53-76`): `id`, `stage`, `capability`,
  `source`, `inputs`, `outputs`, `provenance`, `owner` (issue refs), `status: "shipped" |
  "in_flight" | "planned"`, `verification` (test file, required before anything is marked shipped —
  the honesty rule at `:12-17`). Read only by the agentic planner/validator:
  `src/orchestrate.ts:18,267,411`, `src/agentic/chainExecutor.ts:68,460`,
  `src/agentic/chainGovernance.ts:50,116`. No client file imports it; no UI renders it.
  **Verdict: borrow its honesty rule (live ⇒ a passing verification test, named on the entry) and its
  `status` vocabulary shape; do not reuse the list.**
- **`src/agents/registry.ts` (`MESH_*` fleet registry).** The agent-mesh inventory (2,400 lines):
  `MESH_AGENTS` (`:150`), `MESH_SURFACES` (`:331`), `MESH_IDENTITIES` (`:387`), `MESH_CHANNELS`
  (`:564`), `MESH_TOOL_FAMILIES` (`:697`), `MESH_DOORS` (`:1102`), `MESH_WORKFLOWS` (`:1261`),
  `MESH_CAPABILITY_DOORS` (`:1352`), `MESH_TRACE_SPINE` (`:2081`), aggregated as `MESH_REGISTRY`
  (`:2244`). It re-exports `platformCapabilities` (`:2238`) — the same single entry as candidate 1.
  **Verdict: not the registry; the new registry may later be joined into `meshRegistryView` the way
  `platformCapabilities` already is, but that is optional.**

Other catalogs ruled out briefly: `src/client/iaaaEndpointCatalog.ts` (141 rows of static code knowledge
about endpoints — wrong axis, but precedent that a big static client-side catalog with no server route is
an accepted idiom); `src/workflows/stockPatternCatalog.ts` / `stockPresetCatalog.ts` (domain catalogs
with the same `listX()` / `xById()` accessor idiom, both value-imported by client panels — precedent for
the accessor shape, not for content); `src/client/nav-config.json` `routes` (a navigation registry, not
a capability registry); `docs/agentic-org/platforms.md:100` (doc-level only).

**Bottom line: no suitable registry exists.** The nearest thing, `platformCapabilities()` in
`capabilityManifest.ts`, holds exactly one entry in a workflow-specific shape and must not be stretched.

### 11.4 Proposed single home

**New file: `src/workflows/platformCapabilities.ts`** — one file, zero imports (a pure-data leaf, like
`src/agentic/capabilityRegistry.ts`, which has no imports at all).

Why this location, and why not the alternatives:

- **Why `src/workflows/`:** it is the proven client-importable catalog home. `workflowCatalog.ts`,
  `stockPatternCatalog.ts`, and `stockPresetCatalog.ts` all live there and are all value-imported by
  client panels (`WorkflowCatalogPanel.tsx:22`, `PatternsPanel.tsx:17`, `EquityHub.tsx:54`,
  `PresetsPanel.tsx:26`), so the client bundle already includes declaration modules from exactly this
  directory. The `listX()` / `xById()` accessor idiom is established there.
- **Why not extend `src/actors/capabilityManifest.ts`:** it already owns the *name*
  `platformCapabilities()` for a different thing (the one-entry #3700 workflow record, §11.3).
  Extending it with a second, generic list would put two registries under one name and would either
  distort the #3700 conformance pin or require a parallel interface in a fleet-doctrine file. Keep the
  #3700 record untouched; the new registry cites it as a source string.
- **Why not `src/client/`:** a server route (or the mesh registry view) must be able to import the same
  file later without reversing the client→server import direction. A registry that only the client can
  import is a second registry waiting to happen.
- **Why not `src/shared/`:** it holds a single file (`riskMath.ts`) and has no catalog precedent;
  `src/platform/` does not exist. Do not invent a new directory for one file when the catalog directory
  already exists.
- **#4780 lesson (leaf rule):** the file must import nothing — no server-only code, no `cloudflare:*`,
  no `node:*` as a value, no store/DO/env access, not even a type-only import that could later grow a
  value import. A definition module imported by client-reachable code must stay a leaf; `vite build`
  (not just `test:pins` + `tsc`) is the check that proves it. If a future entry needs a live value
  (health, counts), that value comes from an API join in the panel, never from an import in this file.

**Shape (one entry per capability):**

```ts
export type PlatformCapabilityKind =
  | "engine"       // shared runtime engine (e.g. generic workflow)
  | "service"      // shared platform service (e.g. scheduling, audit)
  | "surface"      // admin/operator surface
  | "integration"; // external provider / broker / channel integration

export type PlatformCapabilityStatus =
  | "live"
  | "in-flight"
  | "planned"
  | "retired";

export interface PlatformCapabilityEntry {
  /** Stable kebab-case id, e.g. "generic-workflow". Never renamed. */
  id: string;
  /** Display name, e.g. "Generic workflow capability". */
  name: string;
  kind: PlatformCapabilityKind;
  /** Owning lane/platform, e.g. "Technology Platform" (+ issue ref). */
  owner: string;
  status: PlatformCapabilityStatus;
  /** Families/surfaces that consume it, e.g. ["stock", "options"]. */
  consumers: string[];
  /** Source location: repo-relative module + export, e.g.
      "src/actors/capabilityManifest.ts#GENERIC_WORKFLOW_CAPABILITY". */
  source: string;
  /** One-line description, in plain language. */
  description: string;
  /** Verification test file. Required before status may be "live"
      (the capabilityRegistry honesty rule, §11.3). */
  verification?: string;
}

export const PLATFORM_CAPABILITIES: readonly PlatformCapabilityEntry[] = [ /* … */ ];

export function listPlatformCapabilities(): PlatformCapabilityEntry[];
export function platformCapabilityById(id: string): PlatformCapabilityEntry | undefined;
```

Notes on the shape: `kind` is a closed union, not free text — a new kind needs a deliberate edit to
the union, so kinds cannot proliferate silently. Start with the four kinds above; extend only when a
real entry needs one. `status` reuses the `capabilityRegistry` vocabulary (`shipped`/`in_flight`/
`planned` there); the kebab-case `live`/`in-flight`/`planned`/`retired` spelling here matches the
repo's UI status words (e.g. `AgentsPanel`'s `live`/`degraded`/`absent`). Pick one spelling in the
build PR and pin it in the test — do not carry both. `consumers` is a data list, not prose — this is
the field candidate 1 lacks (its consumption is prose + issue links). `source` must name a real module
+ export, not a doc: the registry pin test asserts each `source` resolves to a real exported mechanism
(the #3700 test's rule, applied generally). **Seed with only verified entries.** The one entry
verifiable from this survey is the generic workflow capability
(`source: "src/actors/capabilityManifest.ts#GENERIC_WORKFLOW_CAPABILITY"`,
`owner: "Technology Platform"`, `kind: "engine"`, `status: "live"`, `verification:
"tests/generic_workflow_capability_3700.test.ts"`). Further seed entries come from the inventory above
(§§1–9) — the build PR seeds from verified sources, never invented rows.

**The rule:**

> **Adding a platform-wide feature = adding one entry to `PLATFORM_CAPABILITIES` in
> `src/workflows/platformCapabilities.ts`. Never edit the UI component to add a capability.** The admin
> panel maps over `listPlatformCapabilities()`; a PR that adds a row to the panel component (or a
> per-capability branch/switch) is wrong by construction. Conversely, the registry file owns no
> rendering: no JSX, no labels for the tab itself, no nav entries.

Enforcement: a pin test asserts the rendered row count equals `listPlatformCapabilities().length`, and
a registry test asserts ids are unique, every `source` resolves to a real export, and every
`status: "live"` entry names a `verification` test file.

### 11.5 What "dynamically updated" concretely requires

1. **Render-time read.** The sub-view component calls `listPlatformCapabilities()` during render and maps
   over the result — exactly as `WorkflowCatalogPanel.tsx:280` calls `listWorkflows()`. No literal
   capability array, no per-capability `if`/switch, no hardcoded row in the component.
2. **Registry order is display order.** `listPlatformCapabilities()` returns a copy in declared order
   (cf. `listWorkflows()`, which returns a sorted copy — pick one and document it; declared order is
   recommended so curators control the listing without renaming ids).
3. **A new entry appears with no UI change.** Adding an entry to `PLATFORM_CAPABILITIES` and deploying
   is sufficient: the next bundle renders the new row. No change to `PlatformAdminPage.tsx`,
   `platformAdminConfig.ts`, or `nav-config.json` is needed *for the row*. (Adding the *tab itself* is
   a one-time UI change — §11.6 — not a per-capability change. Do not conflate the two.)
4. **Live status is a join, not a registry field.** The registry records declared `status`; anything
   live (health, counts, last run) is joined at render from an existing API the way
   `WorkflowCatalogPanel` joins `GET /api/workflow-runs`. Do not put volatile values in the registry file.

**Static bundled import vs API route — recommend static import** (`import {
listPlatformCapabilities } from "../workflows/platformCapabilities"` in the new panel):

- The registry is **code, not user data**: it has no per-user, per-tenant, or per-request variation, so
  there is nothing for a route to resolve per caller.
- It is an **admin-only surface already served in the same bundle**; the data is public code knowledge
  (same posture as `iaaaEndpointCatalog.ts`: "Static code knowledge … no new server route serves this
  data"). No authz question arises.
- **No new route, no fetch states**: no loading/error/empty handling, no latency, no 403/404 surface,
  no route to gate, test, and keep in sync with the bundle.
- **Deploy updates the list automatically**: a new registry entry ships in the next bundle, exactly
  like a `workflowCatalog` addition reaches `WorkflowCatalogPanel` today.
- Precedent is uniform: `workflowCatalog`, `stockPatternCatalog`, `stockPresetCatalog`, and
  `iaaaEndpointCatalog` are all bundled imports, not routes.

An API route becomes justified only if the list ever gains per-caller content (e.g. tenant-scoped
capabilities) or live per-capability state that cannot be joined from existing endpoints. That is a
later decision; do not build the route now. (The server can still import the same leaf file later —
e.g. to join it into `meshRegistryView` — without changing the client.)

### 11.6 Files a build PR for this sub-tab would touch

| File | Change |
|---|---|
| **NEW** `src/workflows/platformCapabilities.ts` | The registry: `PlatformCapabilityEntry` type, `PLATFORM_CAPABILITIES` array, `listPlatformCapabilities()` / `platformCapabilityById()` accessors. Zero imports (leaf). |
| **NEW** `src/client/PlatformCapabilitiesPanel.tsx` (name TBD in build PR) | The sub-view component: calls `listPlatformCapabilities()` at render, maps entries to rows with `ui/` primitives only, token-only styling (UX §20). No hardcoded capability list. |
| `src/client/platformAdminConfig.ts:16-23` | Add `"capabilities"` to the `PlatformAdminSectionId` union. |
| `src/client/nav-config.json:2300-2349` | Add one item to `platformAdminSections` (`id: "capabilities"`, label, description, icon) — this also adds the left-nav sub-item, deep link, and section-guard acceptance for free (§11.1). |
| `src/client/nav-config.json:914` | Fix the stale 5-item `subMenus["platform-admin"]` list: update it to 8 items or delete it (§11.1). Decide in the build PR; do not leave the drift. |
| `src/client/PlatformAdminPage.tsx:92-100,185-247` | Add one `PLATFORM_ADMIN_TABS` entry and one `<TabPanel tabId="capabilities">` rendering the new panel. The tab id `capabilities` yields `?tab=platform-admin&view=capabilities`. |
| `tests/platform_admin_page.test.tsx:83` | Update the pinned tab count `7` → `8`; add a capabilities-tab render test (default tab stays `ads`). Note the file's header comment is stale (says "ten"/"15 tabs") — correct it while here. |
| **NEW** `tests/platform_capabilities_<n>.test.ts` | Registry pin: ids unique; every `source` resolves to a real exported mechanism; every `status: "live"` entry names a `verification` test; rendered row count equals registry length. Mirror `tests/generic_workflow_capability_3700.test.ts` for the generic-workflow entry. |
| `src/client/PlatformAdminPanel.tsx` | **Do NOT touch** — deprecated drawer (`:1-4`), superseded by the page; adding the tab there would revive a dead surface. |
| `src/actors/capabilityManifest.ts` | **Do NOT touch** — the #3700 record stays as-is; the new registry cites it by `source` string only. |
| `src/client/router.ts`, `src/client/navConfig.ts`, `src/client/deepLinks.ts` | **No change needed** — view param, deep link, and nav derivation are generic over the section id once it is in the config (§11.1). |
| No new server route | No API route is created for the list (§11.5). |

## §12 Headline gaps (synthesis across all four sweeps)

1. **OODA bypasses the platform seams it should reuse — the recurring pattern.** Research delivery
   bypasses the one delivery bridge and its `(runId, destination)` suppression (`researchPublish.ts`
   composes Slack/email/webhook inline while `deliverJobs.ts` owns the same composition with suppression
   and per-channel records); the research feed bypasses the #3533 feed-job family and live-reads through
   its own `EtradeResearchDataProvider`; research identity bypasses the validated ExecutionContext and
   runs on the two-field `ScreenerExecutionContext`; research settings live in a second KV home
   (`research_settings`) beside `mas_settings` and tenant settings. There is no ONE settings home —
   at least five config mechanisms.
2. **Two scheduled-research paths, one bypassing the engine.** The Think callback
   (`runResearchSchedule` → `runResearchAndPublish` → `ResearchAgent.runResearch`) runs the pipeline
   directly — no engine, no durable residency, no checkpoints. Only the `POST /research/scheduled-tick`
   route uses `dispatchResearchEngineRun` with `durableEnv`. The #6035(b) durable dispatch only covers
   paths that pass `durableEnv`.
3. **One trace per run (#6358) is not implemented.** The tree says so itself
   (`otelJobPipelineTraces.ts:25-33`): each `job.stage.step` span is a root span, the run span is a
   zero-duration marker, no traceparent flows anywhere in the engine/observers. The factory (#6250)
   guarantees emission, not linkage. `config/otel.json` still carries the `backend.enabled: true` vs
   "enabled false (the default…)" drift.
4. **MCP trade path still has no HITL gate on the direct placement path.** A real propose/approve flow
   exists (`propose_*` + `start/decide_trade_approval`, #2349), but `alpaca_place_order` places with
   "No HITL gate exists on this path on either surface today" (`marketDataCommands.ts:437`, #3661 open).
   The gated and ungated paths are unconnected.
5. **Two catalogs, neither complete.** The workflow catalog knows 7 families but not research or feed;
   the job-definition catalog knows research and feed but not trading/payment/saga/strategy/options-chain.
   OODA lives only in the second, so any admin tab reading only `WORKFLOW_CATALOG` cannot see OODA at all.
6. **One platform capability registered; one capability inventory unread.** `platformCapabilities()`
   returns exactly one product (generic workflow, #3700); `CAPABILITY_REGISTRY` lists 41 capabilities
   with owners and verification but no UI reads it; the per-agent manifest is about agent classes, not
   platform capabilities. There is no capability-first admin view.
7. **Broker/mode is picked three times from three sources.** Settings menu (registry seed), OODA run
   panel (served `ROUTED_BROKER_IDS` + `RESEARCH_VENUE_MODES`), schedule override (catalog filtered by
   `optionChains`) — plus a fourth env-derived mode in chat and three same-named/different broker option
   builders, one with zero consumers. Defaults were unified (#6301); the picker was not.
8. **"Thesis" is two different enums; no vocabulary axis standardizes it.** `OptionThesis`
   (bullish/bearish/range_bound/large_move) in three places vs bullish/bearish/neutral/directional in
   the scheduled-run fields. Risk profile repeats the pattern (same 3 values, two hardcoded lists).
9. **The research-agent model is still not pickable.** The model whose absence broke OODA
   deterministically is a code default (`etapiConfig.ts:508`) plus a validation pin
   (`modelPromptRegistry.ts`); the UI model picker covers four other roles and has no researchAgent select.
10. **The schedule picker excludes the schedule that matters to OODA.** The create-form job picker offers
    3 jobs; `nightly-research` exists in the job catalogue only as a derived record, invisible in the
    picker; OODA scheduling goes through the separate Define flow instead.
11. **Config half-externalized.** The 21-field ResearchRules block is declared but the pipeline still
    reads literals; thesis text and regime are hard-coded with no override; the strategy catalog is ~74
    entries of which the pipeline can construct 10; Copilot cannot set research config — there is no
    MCP tool for it, only the HTTP settings route.
12. **No durable-wait / child-run primitives in the engine; no schedule backfill by design; no public
    artifact route.** Pause/resume is the only "wait"; `step.sleep`/`waitForEvent` exist in the workflow
    substrate but the engine flow does not expose them; fan-out is intra-run sharding only. A missed
    nightly tick is only flagged by the watchdog (`missed_fire`); nothing re-fires it. #6344 (artifact
    route) has no reference in the tree.
13. **Naming split `research:` vs `resrch:`**, and the id leaf's header still falsely claims research
    mints `rsr_` ids (no live `rsr_` minter remains; dispatch mints via the leaf at
    `researchScreenEngine.ts:287`, job id strips `run:` to `research:<body>`).
14. **#3542 unchanged**: deliver jobs exist as pipeline-internal engine jobs, but no user-scheduled
    delivery job kind exists (`JOB_RUN_KINDS` is only original/re-run/resume/replay).
15. **Three overlapping per-stage persistence mechanisms** (checkpoint JSON, `<nodePath>/stage-output`
    artifacts, stage-event rows + D1 mirror, plus `mas_reports body.stages`) with different readers —
    behind the #6369–#6372 ledger split.

## §13 Could not establish (stated plainly)

- **#6329** (named in the brief as the delivery-bridge issue): no reference to `6329` exists anywhere in
  `src/` or `docs/` in this tree; the bridge's own tags are #2867/#2913/#3943 and the deliver-job tag is
  #3539. Could not establish what #6329 is.
- **#6333 / #6343** (exec-vars inventory) and **#6366** (Copilot research config): no references in
  `src/` or `docs/` (for #6366 the only hits are the hex color `#6366f1`). The closest verified facts
  are `researchJobConfig.ts` (#5119, externalized job config) and the absence of any MCP research-config
  tool. The exec-vars inventory may live outside this tree or under different numbers.
- **Whether research runs write IAAA audit events**: not traced; MCP calls are audited via
  `context.audit`, which is a different call site from the canonical `iaaa_audit_events` store.
- **The research `generationId` value** stamped by `researchReportToStoreInput`: not traced, so
  end-to-end idempotency of a research re-store was not verified (the store function itself is
  idempotent by `generationId`).
- **Strategy catalog exact count**: 74 `id:` entries by grep vs 75 in the brief; not verified by
  executing `defaultRegistry.list().length`. Pipeline-constructible structures: 10 keys in
  `CATALOG_IDS_BY_PIPELINE_STRUCTURE` vs 9 in the brief.
- **Whether the OTEL observers actually fire on the durable-workflow residency leg**: the inline dispatch
  passes env to the factory (verified), but the workflow-residency leg's OTEL context propagation was not
  traced; it is owned by #6358's acceptance.
- **Whether the research provider path actually calls the breaker-decorated E*TRADE methods**: only that
  `etrade.ts` imports `withBreaker` and research files contain zero breaker references.
- **Open/closed state of #6358, #6344, or any cited issue on GitHub**: no GitHub access in this survey;
  #6358 and #6344 have zero in-tree references.
- **Think SDK-side behaviour for a missed scheduled tick** (SDK internals are not in the repo).
- **Live behaviour of anything above**: code-reading, not runs. In particular, whether the
  durable-residency branch is actually taken in production depends on the `JOB_PIPELINE_WORKFLOW` /
  `AGENT_DB` bindings being present at runtime; and no picker's live behaviour was verified (static code
  survey only, nothing run or clicked).
- **Whether any free-text provider field remains elsewhere** besides the one `TenantAdminPanel` picker;
  whether `vocabularyOptions.brokerOptions` has consumers outside `src/`; owner lanes for several §8
  registries (setup catalog, screening-provider registry, outcome catalog) whose headers name none.
- **Whether the 5-item `subMenus["platform-admin"]` list** (`nav-config.json:914`) has any live consumer
  outside the nav build — no consumer was found, but the build PR should verify before deleting it.
- **The exact `kind` union values and the `status` spelling** (`live` vs `shipped`) in the proposed
  registry are proposals, not repo-established — the build PR picks one spelling and pins it.
- **The stated tree head `2eea3b4a`** could not be re-verified from the extracted tree (no `.git` in it);
  the parent verified it via authenticated `list_commits` before extraction, and all evidence was read
  from the tree as found.

---
*Parts: `~/workspace/ooda-followups/platform-capabilities/parts/01-engine-core.md`,
`02-cross-cutting.md`, `03-catalogs-pickers.md`, `04-admin-surface.md`. Tree:
`~/workspace/ooda-followups/platform-capabilities/src-main` (head `2eea3b4a`, 2026-11-24).*
