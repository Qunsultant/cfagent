---
type: survey
status: snapshot
domains: [application]
capabilities: [SupraRes, SupraTik]
issue: null
adr: []
---

# Leg B — Provenance/CSV + DataHub + 0 ms stages (OODA follow-ups)

- **Leg:** B (provenance/CSV + datahub + 0 ms stages)
- **Repo:** Qunsultant/cfagent (public, TypeScript, Cloudflare Agents SDK)
- **Fresh main head worked from:** `581115c91f28dca128d7e5792c78dbaed0b14035` — "fix(6258): record the id-migration on post-login alias conflict", committed 2026-11-23T22:17:07Z (verified via GitHub MCP `list_commits`, 2026-11-23 ~22:42 UTC). All file:line citations below are against that head, verified on a fresh tarball of main fetched after the head check (plus authenticated per-file MCP reads).
- **Live run under investigation:** `research:mwttxg38-2`, manual, 2026-11-23 17:20:51 EST, alpaca/paper + nasdaq100, rules 1.0.0, 9,270 ms total, all 6 stages completed, 0 ideas / 0 watchlist / 14 rejected. Stage panel: feed 0 ms 0/1 units `research:mwttxg38-2:feed`; enrich 0 ms 0/1 units; analyze 35,325 ms 0/1 units `research:mwttxg38-2:analyze (0 ideas)`; generate 0 ms 0/1 units; deliver 0 ms 0/1 units; evaluate 0 ms 0/1 units `(0 evaluated)`. Banner: "Done — canonical report 2ea6bd7e-9dc4-4cf4-a7bf-d2f673c07d45 stored (research:mwttxg38-2 · engine/durable · 6 stages)." PDF: `https://agent.openaimp.com/api/research/report.pdf?key=report%3Apdf%3Aresearch%3A1fb1f6d0`.
- **Boundary:** the run-ledger disagreement (ledger lists the run "skipped", broker "—", "no stages recorded") is the already-known **Fix 5** (ledger reads checkpoint-only while the panel reads checkpoint + stage-event journal). It is referenced, not duplicated, below.

## 0. Headline findings (read this first)

1. **The 0 ms stages are real, not a display bug.** `feed`, `enrich`, `generate` and `deliver` never executed their real work in this run. Each ran only the `not_configured` early-return branch of its engine step (<1 ms, bare descriptor `research:<runId>:<stage>`). Root cause: `buildResearchJobDefinition` (`src/supra/supraflo/adapters/researchPipelineJobs.ts:437`, children map `:468-520`) replaces the four stages' steps with `steps: [{ step, params: { runId } }]` (`:473`, `:480`, `:484`, `:487`), discarding the `userLogin` (and `trigger`) that `withParams` had merged into every step's params from the bound job params. The step handlers refuse with no `userLogin` (`:159`, `:192`, `:222`, `:249`). `analyze` survives only because its override preserves `...first.params` (`:490-503`); `evaluate` survives because it is never overridden. **One-seam fix, same function, following the analyze precedent.**
2. **Feed/enrich data WAS there — fetched inside `analyze`, not by the feed/enrich stages.** With no feed/enrich inputs, `analyze.ooda` runs `runResearchPipeline` without them, and the pipeline falls back to its own fetch (`src/services/researchPipeline.ts:986` — `opts.feed ?? await runFeedStage(...)`; enrich likewise per symbol). The 14 rejected entries with quote/chain outcomes prove the data was retrieved. The report + PDF/XLSX/CSV were likewise produced inside `analyze` (`runResearchAndPublish` with no `stage: "analyze"` deferral), not by the generate/deliver stages.
3. **Analyze 35,325 ms vs run total 9,270 ms is two different clocks, not a timing bug.** 9,270 ms is `stats.durationMs`, measured inside `runResearchPipeline` (`Date.now() - started`, `researchPipeline.ts:1453`). 35,325 ms is the engine unit's wall clock (`startedAt` = first start, never rewound on retry → `endedAt` = terminal; `jobPipelineEngine.ts:3571`, `:843-847`). The analyze step wraps the pipeline in a full LLM agent turn (`ctx.runAgentTool(ResearchAgent, …)`, `researchPublish.ts:373`), so the ~26 s gap is agent-turn overhead (bootstrap + model + tool dispatch + publication) around the 9.3 s pipeline. One caveat: the unit `attempt` count is recorded in the checkpoint but not surfaced by the stage read, so a retry contribution to the 35 s cannot be excluded from the repo alone.
4. **DataHub exists and DOES show stored feed data — but NOT this run's OODA data, and NOT as CSV.** DataHub is `?tab=data-hub` (`src/client/dataHubView.ts:31`). Its Feeds view (`?tab=data-hub&view=feeds`) lists the stored-index feed family (8 jobs incl. `alpaca-nasdaq100-quotes`) with persisted rows/freshness and a bounded preview (≤100 rows, JSON sample download only). No per-run OODA feed/enrich data lives there; the Downloads view exports live chains per symbol, not stored run data. Exact code-derived links are in §3 (need live verification by the parent's browser).
5. **A research CSV already exists — but it is one report-level file, not one CSV per stage/source, and the OODA page does not link it.** `GET /api/research/report.csv?key=report:csv:research:<id>` (`screenerResearch.ts:573`) serves the #2167 CSV (idea rows + symbol-evaluation rows). No client code links to `/research/report.*` from the OODA page (zero hits in `src/client/options/ResearchRunsPanel.tsx`); the full chains and the raw technicals/catalysts are not in it (or anywhere durable for this run).

---

## 1. Item (5) — 0 ms stages: RCA

### 1.1 Where stage durations come from (engine timing, not UX rendering)

- The stage panel on the OODA page is `ResearchStageControl` (`src/client/options/ResearchRunsPanel.tsx:105-208`). It renders exactly what `GET /api/research/runs/:runId/stages` answers (`:122-130`): `durationMs` when it is a number (`:176-178`), `{failedUnitCount}/{unitCount} units` when `unitCount > 0` (`:180-184`), and `Result: <descriptor>` (`:185-189`). The client invents no timing.
- The read is `readResearchStages` (`src/workflows/researchScreenEngine.ts:450-560`). It builds a control, reads `control.getJob(engineJobId)` (checkpoint projection), and falls back to the persisted terminal rows from the stage-event store (DO SQLite, D1 mirror) when the checkpoint has nothing (`:486-506`). Per stage: `durationMs: found?.durationMs ?? stored?.durationMs ?? null` (`:545`).
- The checkpoint projection is `projectStageViews` (`src/services/jobPipelineEngine.ts:780-866`). Per stage, `startedAt` = earliest unit start, `endedAt` = latest unit end once every unit is terminal, `durationMs = max(0, Date.parse(endedAt) - Date.parse(startedAt))` (`:829-847`). The doc comment (`:435-448`, #4359) states it plainly: "Nothing here is estimated — the engine recorded the stamps."
- Unit stamps are written by the stage runner (`jobPipelineEngine.ts`): running transition stamps `startedAt: claimed?.startedAt ?? this.iso()` (`:3571`) — **first start in the run; a retry never rewinds it** (pinned by the `StageUnitCheckpoint` doc, `src/workflows/stageRunnerPorts.ts:247-255`: "end − start is the wall clock the run spent on the unit, backoff included"); completion stamps `endedAt: this.iso()` (`:3615-3625` area). `iso()` is full-ms `new Date().toISOString()` (`:977-979`), so 0 ms means start and end parsed to the same millisecond — i.e. the step function returned essentially instantly (or `endedAt < startedAt`, clamped by `Math.max(0, …)`).
- "0/1 units": the research job is monolith shape, one unit per stage (`unitId` = run id; `jobDefinitionCatalog.ts` research `executionMode: { concurrency: "sequential", pacing: "batch", delivery: "async", shape: "monolith" }`, `:415-420`). `unitCount: 1, failedUnitCount: 0` is the honest count of that one unit.

### 1.2 The defect: `buildResearchJobDefinition` drops `userLogin` from four stages' step params

Chain of evidence (all on fresh main):

1. `bindJobDefinitionParams(spec, { runId, sourceId, dataset, trigger, cron }, config.userLogin)` (`researchPipelineJobs.ts:447-460`) returns `{ ...(owner ? { userLogin: owner } : {}), trigger: "scheduled", ...bound }` (`src/supra/supraflo/core/jobDefinitionParamBinders.ts:243-247`). So the bound job params **do** carry `userLogin`.
2. `buildJobConfigFromSpec(spec, jobId, bound)` (`researchPipelineJobs.ts:462`) runs `withParams`, which merges the bound params into **every** step's params: `params: { ...params, ...(step.params ?? {}) }` (`src/supra/supraflo/core/jobDefinitionSpecBuilder.ts:41-52`). At this point every stage's step carries `userLogin`, `trigger`, `runId`, `sourceId`, `dataset`.
3. `buildResearchJobDefinition` then maps `rawRoot.children` (`researchPipelineJobs.ts:466-520`) and **replaces** the steps of four stages with fresh one-element arrays carrying only `{ runId }`:
   - feed `:473`: `steps: [{ step: RESEARCH_FEED_STEP, params: { runId } }]`
   - enrich `:480`: `steps: [{ step: RESEARCH_ENRICH_STEP, params: { runId } }]`
   - generate `:484`: `steps: [{ step: RESEARCH_GENERATE_STEP, params: { runId } }]`
   - deliver `:487`: `steps: [{ step: RESEARCH_DELIVER_STEP, params: { runId } }]`
4. The analyze override (`:490-503`) does the opposite — it preserves the spec-built params: `stepParams = { ...((first?.params ?? {})), ...(brokerId…), ...(mode…) }`. That is why analyze kept `userLogin` and ran for real. `evaluate` is never overridden (`:519` falls through to `withStageMode(child)`), so it also kept `userLogin`.
5. The engine builds the step context as `params: stepConfig.params ?? {}` (`jobPipelineEngine.ts:3860`) — **only** the step's configured params; nothing else injects `userLogin` (zero hits for `userLogin` in `jobPipelineConfig.ts`, `jobPipelinePorts.ts`, `jobPipelineEngine.ts`).
6. Each of the four step handlers therefore sees `userLogin = ""` and takes the early return:
   - feed `:159`: `if (!userLogin || !deps.runFeedStage) return { output: { stage: "feed", runId, status: "not_configured" }, descriptor: researchArtifactKey(runId, "feed") }`
   - enrich `:192`: same shape (also requires `input.quotes` array)
   - generate `:222`: same shape (also requires a usable report input)
   - deliver `:249`: same shape (also requires `input.report` + `publication`)
   
   The early return executes in <1 ms → `startedAt == endedAt` → **0 ms**, status `completed`, `resultRef` = the bare artifact key `research:<runId>:<stage>`.
7. The live panel confirms the branch: the *configured* feed descriptor is `` `${researchArtifactKey(runId, "feed")} (${output.quotesRetrieved}/${output.universeSize})` `` (`:175`) — with counts. The live panel showed the bare `research:mwttxg38-2:feed` (no counts). Same for enrich (configured: `…:enrich (<N> symbols)`, `:206`) and generate (configured: `…:generate (<reportId>)`, `:234`). The bare descriptors are the `not_configured` signature.
8. **This is not a wiring gap in the dispatch path.** Both HTTP dispatch paths wire all four deps: manual `POST /research/run` (`src/agents/routes/screenerResearch.ts:659-709`: `runFeedStage` via `ctx.getResearchAgent`, `runEnrichStage`, `runGenerateStage`, `runDeliverStage`) and the scheduled tick (`:864-915`, same four). The deps were present in the registry; the steps never reached them because `userLogin` was empty. (Contrast: the MCP door path, `src/mcps/openaimp/researchJobCommands.ts:210`, uses `createDefaultResearchStepDeps()` with no stage deps at all — that path would also show `not_configured`, but it is not the path this run took; the run came from the OODA page / `POST /api/research/run`, `ResearchRunsPanel.tsx:614`.)
9. **Why the tests missed it:** the step-level tests invoke handlers directly with hand-built params that include `userLogin` (e.g. `tests/research_feed_stage_6063.test.ts:139,160`, `tests/research_generate_deliver_stage_6066.test.ts:17`: `params: { runId, userLogin: "owner@example.com", trigger: "manual" }`). The definition-level pins assert the six stages bind (`tests/research_stage_steps_pin.test.ts:21-36`) and that brokerId/mode ride analyze's params (`tests/research_selection_params_5912.test.ts:21-30`) — but **no test asserts feed/enrich/generate/deliver steps carry `userLogin` (or `trigger`) out of `buildResearchJobDefinition`**. The drop sits exactly in the untested seam between the binder and the handlers.

### 1.3 What actually happened in research:mwttxg38-2 (reconstructed from code)

- `feed`, `enrich`, `generate`, `deliver`: `not_configured`, 0 ms, completed. No regime/universe/quote fetch, no technicals/catalysts fetch, no generation, no delivery happened as stages.
- `analyze` (35,325 ms): ran for real. Its input carried no feed/enrich (the preceding stages' outputs were `{stage, runId, status: "not_configured"}` — no `quotes` array, no `bySymbol`), and `requireStageInputs` is **not** set on the HTTP dispatch path (it is only set in the workflow residency, `src/supra/supraflo/adapters/researchWorkflowStageDeps.ts:60`), so no coded failure — the analyze step ran `runResearchPipeline` with no feed/enrich, and the pipeline fetched everything itself (`researchPipeline.ts`: `opts.feed ?? await runFeedStage(…)`; enrich per symbol via `deps.provider.getTechnicals/getCatalysts` when `enrich` is absent). `deferPublication` was false (set only when feed or enrich is present, `researchPipelineJobs.ts:310-316`), so `runResearchAndPublish` ran the full publish path inline: canonical report stored + PDF/XLSX/CSV generated + delivery attempted — all inside analyze.
- `evaluate` (0 ms, `(0 evaluated)`): ran for real (it kept `userLogin`), but `deps.runEvaluateStage` is not passed by either HTTP dispatch path, so `evaluation` is null and the descriptor is `…:evaluate (0 evaluated)` (`researchPipelineJobs.ts:330-350`). Honest: a just-published run has no due follow-up evaluations (those come from the separate best-effort `evaluateDueRuns` call after the scheduled tick, `screenerResearch.ts:930+`). 0 ms here means "nothing to do", not "did not run".
- The banner ("canonical report … stored · engine/durable · 6 stages") and the PDF are therefore analyze's inline publication, not generate/deliver output.

### 1.4 The 35,325 ms vs 9,270 ms non-reconciliation

- 9,270 ms = `report.stats.durationMs`, set in `finishReport` as `stats.durationMs = Date.now() - started` where `started` is captured at the top of `runResearchPipeline` (`researchPipeline.ts:971`, `:1453`). It measures pipeline-internal compute only.
- 35,325 ms = the analyze unit's engine wall clock (`projectStageViews` duration, §1.1). The analyze step's work is: `deps.runOodaAnalysis` → `input.execute` → `triggerManualResearch` → `ctx.runResearchAndPublish` (`researchScreenEngine.ts:249-267`, `screenerResearch.ts:696-721`). Because no feed was present, `runResearchAndPublish` took the `else` branch: `child = await ctx.runAgentTool(ResearchAgent, { input: { trigger, userLogin, runId, brokerId, mode } })` (`src/agents/orchestrator/researchPublish.ts:373`) — **a full LLM agent turn**. The child turn then invokes the pipeline tool, which runs `runResearchPipeline` (9,270 ms), after which the parent reads `agent.getLatest()`, generates the document set, and delivers. The 26,055 ms gap is that turn's overhead (bootstrap + model latency + tool dispatch + publication). Two honest measurements of different scopes.
- **Caveat (cannot be excluded from the repo alone):** `startedAt` is first-start and never rewinds, so if the analyze unit retried once, the 35 s would also include the failed attempt + backoff. The checkpoint records `attempt` per unit, but `readResearchStages` does not surface it, and the terminal row carries no attempt field (`stageTerminalRows`, `jobPipelineEngine.ts:880-930`). The panel therefore cannot distinguish "one slow turn" from "failed attempt + retry". Surfacing `attempt` belongs in the Issue A acceptance (see `leg-b-issues.md`).

### 1.5 Direct answers to the user's questions

| Question | Answer |
|---|---|
| Were the other stages executed at all? | `feed` / `enrich` / `generate` / `deliver`: **no** — only the instant `not_configured` return ran; their real work never executed as stages. `evaluate`: **yes**, executed, but had nothing to evaluate (null → `(0 evaluated)`). `analyze`: yes, fully. |
| Was feed data there? | **Yes** — regime, universe (nasdaq100), quotes (Alpaca paper, live-strict) and chains were all fetched **inside analyze** by the pipeline's own fallback fetch. The report's 14 rejected entries carry per-symbol quote/chain outcomes proving it. |
| Was enriched data there? | **Yes** — technicals (Yahoo history: RSI14/MACD) and catalysts (event calendar) were fetched **inside analyze** per symbol; the thesis/evidence strings in the report derive from them. The raw technicals/catalysts were transient and are not persisted anywhere for this run. |
| How is the report generated if generate is 0 ms? | The generate *stage* did nothing. The report, PDF, XLSX and CSV were generated inside `analyze` by `runResearchAndPublish`'s full-path branch (`generateAndStoreResearchReport` + `deliverResearchReport`). The banner's "canonical report stored" is analyze's inline publication. |
| Is it just UX showing zero times while the stages actually executed? | **No.** The 0 ms is honest: the stages genuinely did no work. This is a wiring bug (params dropped in the job definition), not a display bug. The only display gap is that the panel shows `completed` + bare descriptor without surfacing the step output's `status: "not_configured"` — the read returns only the descriptor, not the output object (`readResearchStages`, `researchScreenEngine.ts:520-556`). |
| Is the 0 ms a distinct timing-recording bug vs a display bug? | **Neither.** The timing recording is correct (it faithfully records an instant no-op). The defect is the params drop in `buildResearchJobDefinition`. Fix the params; the 0 ms disappears because the stages will do real work. Separately, surface `not_configured` and unit `attempt` in the stage read so a future no-op can never again read as a healthy 0 ms completion. |

### 1.6 Fix 5 boundary

Fix 5 owns the ledger disagreement (ledger reads checkpoint-only; panel reads checkpoint + stage-event journal). This RCA does not touch it. Note for the coordinator: once the params fix lands, the ledger/panel comparison should be re-checked on a fresh run — the "no stages recorded" ledger row for `research:mwttxg38-2` is Fix 5's symptom, independent of the 0 ms cause.

---

## 2. Item (3) — Data provenance + CSV downloads: survey

### 2.1 What data OODA actually used for this run (alpaca/paper + nasdaq100)

Provider: `EtradeResearchDataProvider`, constructed by `ResearchAgent.buildProvider` (`src/agents/research-agent.ts:576-625`) with Yahoo history deps, Nasdaq universe deps, `brokerId: "alpaca"`, `mode: "paper"`, and a persisted-chains `chainFeed` (dataset store, max age = `config.quoteFreshnessSeconds`).

| Data | Source (code) | Used by |
|---|---|---|
| Universe list (nasdaq100 symbols) | Stored Nasdaq listings via `universeDeps` (`nasdaqUniverseRouteBundle`); validated id `nasdaq100` (`researchProviders.ts:232-247`; #6032 refusal for unknown ids) | feed |
| Regime | SPY quote + SPY technicals (`researchProviders.ts:548+`) | feed |
| Quotes (one per screened symbol) | **Alpaca paper, live-strict** — `fetchQuoteLiveStrict(this.platform, symbol)` (`researchProviders.ts:256-292`); `source` = quote source or broker id; failed quote → null, never stale | feed |
| Options chains (near 30–45 DTE + LEAPS ≥180 DTE bands) | **Alpaca options chains live first**; persisted `alpaca-options-chains` dataset read first when fresh (`researchProviders.ts:294-370`); calibrated fallback only when demo-gated (off in PROD default) else provenance `unavailable` with `failureReason` | analyze (inside pipeline) |
| Technicals (trend / momentum / RSI14 / MACD notes) | **Yahoo history deps** (`fetchPlatformTechnicalsBatch`; `researchProviders.ts:492-519`); null when historyDeps absent — "honestly null, never fabricated" | enrich (inside pipeline) |
| Catalysts (earnings / ex-div dates) | Symbol event calendar (`getSymbolEventCalendar`; `researchProviders.ts:520-546`); null when uncovered | enrich (inside pipeline) |
| Evaluation history (track record) | `research_runs` / `research_evaluations` SQLite via `ResearchEvaluationStorePort` (`researchDataPorts.ts:78-130`); read once at run start, stated in `evaluationFeedback` | analyze (Decide) |
| Config snapshot + rules 1.0.0 | `ResearchConfig` (`configSnapshot` on the report) | whole run |

### 2.2 What each stage persists / keeps today

| Stage | Designed durable record | What THIS run actually persisted |
|---|---|---|
| feed | Engine step output, persisted as a stage-output artifact (`jobPipelineEngine.ts:3445`: `writeArtifact(ctx, "<path>/stage-output", …)`; durable DO-SQLite artifact store in production via `resolveResearchEngineAdapters` with `sql`) + step `descriptor` as the unit's `resultRef`. Type: `ResearchFeedStageOutput` (`researchFeedHandoff.ts:16-32`): runId, asOf, regime, universe, universeError, symbols, quotes[] (full `QuoteSnapshot` per symbol incl. price/ts/marketCap/isEtf/quoteStatus/source), universeSize, quotesRetrieved. | **Nothing.** `not_configured` output `{stage, runId, status}` only. The real feed data lived transiently inside analyze's pipeline call and survives only as the report's per-symbol summaries (see below). |
| enrich | Engine step output artifact, same seam. Type: `ResearchEnrichStageOutput` (`researchEnrichHandoff.ts:14-22`): runId, asOf, the feed output, `bySymbol` { technicals, catalysts } per symbol. | **Nothing** (same cause). Raw technicals/catalysts survive only as thesis/evidence prose in the report. |
| analyze | The `ResearchReport` (canonical row in `mas_reports` / `options_research` via `storeReportAtGeneration`, `researchPublish.ts:88-155`; report JSON on the ResearchAgent DO) + the document set (PDF/XLSX/CSV blobs via `reportBlobStore.ts`, R2 when bound else DO storage). Report carries per-symbol `symbolEvaluations` (quote price/ts/status/source/marketCap/isEtf + chain outcome/source/provenance/asOf/expiryCount/legCount/failureReason + strategies), idea `TradeCard`s (legs, economics, scenarios, sources, falsification, premortem), watchlist, rejected, stats, `oodaTrace`, `stageTrace`, `evaluationFeedback`, `configSnapshot`, brokerId/mode (`researchPipeline.ts:200-380`). | **Persisted** (inside analyze's inline publication). This is the only stage whose data survives for this run. |
| generate | Publication `{ reportId, created, artifacts: { pdfKey, xlsxKey, csvKey + statuses } }` (`researchPublish.ts:88-155`; `researchReportData.ts:125-145`). | **Nothing as a stage.** The publication was produced inline by analyze (`generateAndStoreResearchReport`); the artifact keys live on the canonical row. |
| deliver | Delivery via Slack/email/webhook of the canonical copy (`deliverResearchReport`, `researchPublish.ts:539-720`); confirmations via `ctx.createReportConfirmation` (`:580`). | **Nothing as a stage.** Delivery ran inline inside analyze. |
| evaluate | Evaluation JSON in `research_evaluations` via `ResearchEvaluationStorePort.saveEvaluation` (`researchDataPorts.ts:78-130`); track-record snapshot rebuilt from `research_runs` + `research_evaluations`. | **Nothing to store** (null evaluation; no due runs). |

**Key survey conclusion: the full chains and the raw enrich data are transient.** The only chain data that survives is per-symbol counts/provenance in `symbolEvaluations` and the selected legs of qualified ideas. No full chain (every expiry × leg with bid/ask/IV/volume/OI) is persisted for any symbol, in any store, for this run. Same for raw technicals/catalysts (only derived prose survives).

### 2.3 What is retrievable today (and how)

| Record | Retrieval path | Gaps |
|---|---|---|
| Canonical report JSON | Reports tab (#318) / `mas_reports` canonical row; `ResearchAgent.getLatest()` / `getHistory()`; `reportId` 2ea6bd7e-… | Report JSON is not downloadable as a file from the OODA page. |
| Report PDF | `GET /api/research/report.pdf?key=report:pdf:research:<id>` (`screenerResearch.ts:493-531`). Live: `…/report.pdf?key=report%3Apdf%3Aresearch%3A1fb1f6d0` | Key is minted by the PDF stage; the OODA page does not link it (see §2.4). |
| Report XLSX | `GET /api/research/report.xlsx?key=report:xlsx:research:<id>` (`:534-572`). 7 tabs: Ideas, Legs, Trade Cards, Watchlist, Rejected, Symbol Evaluations, Run Summary (`researchReportXlsx.ts:58-72`). | Same key problem; OODA page does not link it. |
| Report CSV | `GET /api/research/report.csv?key=report:csv:research:<id>` (`:573-600`). One file per run: `idea` rows (15 cols) + `symbol_evaluation` rows (19 cols) (`researchReportCsv.ts:17-30`, `researchReportData.ts:17-75`). | **The CSV key is a different random id from the PDF key** (XLSX+CSV share one `crypto.randomUUID().slice(0,8)` minted in `generateAndStoreResearchArtifacts`, `research-agent.ts:1015`; the PDF key is minted separately by the PDF stage, `researchPublish.ts:100-130`). The CSV key for `research:mwttxg38-2` is therefore **not derivable from the PDF key 1fb1f6d0** — it must be read off the run's canonical row / artifacts outcome. Do not guess it. |
| Stage outputs (engine artifacts) | Persisted durably in production (`artifacts` store: `doSqliteJobPipelineAdapter.ts:406` `getArtifact`; `d1JobPipelineAdapter.ts:272`). **No HTTP route serves them** — no research artifact-read route exists (only `optionsScreenEngine.ts:491` reads artifacts internally). | Retrievable in code, unreachable from any UX/API. This is the missing read seam for per-stage CSVs. |
| Checkpoint (stage statuses/durations/units) | `GET /api/research/runs/:runId/stages` → `readResearchStages` (checkpoint + terminal-row fallback). | Returns descriptors/statuses/durations only — not step outputs. |
| Stage-event journal | DO SQLite / D1 mirror terminal rows (`stageTerminalRows`, `jobPipelineEngine.ts:880-930`). | Same as checkpoint: statuses/durations/counts, not data. |
| Stored-index feed datasets | DataHub Feeds view + `GET /api/data-providers/:sourceId/feed-artifact?limit=` (see §3). | These are the *standing* datasets, not this run's data. |

### 2.4 What the report currently shows (OODA page)

`ResearchRunsPanel` (`src/client/options/ResearchRunsPanel.tsx:828-900`): trigger chip, created time, rules version, `stats.durationMs`, summary prose; Qualified ideas (full trade-card detail incl. legs/economics/scenarios/falsification/pre-mortem, per-idea `sources`); Watchlist; Rejected — **first 10 only** (`:878-884`, "…and N more"); link to the run ledger. It shows **no** symbol-evaluations table, **no** config snapshot, **no** broker/mode, **no** regime/evaluation-feedback, and **no download links at all** — zero hits for `report.csv` / `report.xlsx` / `report.pdf` / `csvKey` / `xlsxKey` / `pdfKey` in the file. (The XLSX "Run Summary" tab already carries broker/mode, quote_sources, chain_sources, regime, config_snapshot JSON — `researchReportData.ts:310-338` — but the page never surfaces it.)

### 2.5 Minimal addition (reuse-first)

No new storage home is needed. The designed homes already exist; the work is (a) making the stages actually run (Issue A — prerequisite: without it there are no feed/enrich step outputs to export), and (b) adding reads + renderers on existing seams:

1. **Read seam (one):** a research artifact-read route reusing the `/api/research/report.*` pattern in `screenerResearch.ts` (same auth/owner gating as `report.pdf`), serving a stage's persisted step output (`artifacts.getArtifact(runId, "<stage>/stage-output")`) — or, cheaper, extending the existing `GET /research/runs/:runId/stages` read to include an artifact reference per stage (the `ResearchStageResult.artifactRef` field already exists in the contract, `researchScreenEngine.ts:407-415`, but nothing populates it today).
2. **Renderers (reuse `#2167`):** extend `src/trading/researchReportData.ts` (row models) + `researchReportCsv.ts` (renderer) with per-source CSVs, and serve them through the existing `report.csv` route family with `report:csv:research:<id>` keys recorded on the canonical row — the same keying the XLSX/CSV already use.
3. **Per-stage CSV set (recommended):**
   - `feed.csv` — universe + one row per symbol: quote price/timestamp/status/source/marketCap/isEtf (already in `symbol_evaluation` rows; split out as its own file with the feed `asOf` + regime + universe header).
   - `chains.csv` — **new data**: one row per option leg per symbol (expiry, DTE, type, strike, bid, ask, IV, volume, OI, underlying, asOf, provenance, source). Requires persisting chains: either the analyze step writes its fetched chains as an artifact on the existing artifact store, or the feed stage (once fixed) is extended to carry chains — the survey recommends the analyze-artifact write, because chains are fetched inside analyze today and the artifact store is already the stage-output home.
   - `enrich.csv` — **new data**: one row per symbol: trend, momentum, RSI, MACD notes, catalysts (description/date/direction). Rendered from the persisted enrich step output once Issue A lands.
   - `analyze.csv` — the existing report CSV's `symbol_evaluation` + `idea` rows (already shipped by #2167; just surfaced per stage).
   - `generate.csv` — artifact manifest (reportId, pdf/xlsx/csv keys + statuses) — small; data already on the canonical row.
   - `deliver.csv` — delivery confirmations (channel, recipient, confirmation id, timestamp) — from `createReportConfirmation` records.
   - `evaluate.csv` — evaluation rows from `research_evaluations` (empty for this run; render headers + zero rows honestly).
4. **UX (one place):** per-stage download buttons on the OODA page's stage panel (`ResearchStageControl`), reusing the existing `downloadTextFile` exporter (`src/client/runExport.ts`, the one exporter per #1065) and the report route keys. Do **not** build a second download surface in DataHub for run data (see §3).
5. **What is NOT needed:** no new DO table, no new blob family, no new store. The engine artifact store + canonical report row + existing CSV route cover it. The only genuinely new persisted data is the full chains (and, until Issue A lands, the enrich output) — and even that rides the existing artifact store.

### 2.6 Recommended issue split (see `leg-b-issues.md` for full bodies)

- **Issue B (one issue):** provenance/CSV per stage — report shows all data used + one CSV per data source per stage, on the OODA page. Depends on Issue A (stages must run before their outputs exist to export). Reuse class: enhancement (extends #2167 CSV + `report.csv` route + `researchReportData` row model).
- **Issue C (one issue):** DataHub gap — OODA run stage data is not viewable/downloadable from DataHub. Depends on Issue B's read seam (same artifact→CSV rendering, surfaced in DataHub as a per-run link rather than a second implementation). Reuse class: enhancement (extends #6048 FeedsPanel preview + feed-artifact route).

---

## 3. Item (4) — DataHub: what it is, and can we view/download feed/enrich data there?

### 3.1 What "datahub" IS in this repo (verified, not assumed)

DataHub is the app's **one data surface**: `?tab=data-hub`, implemented by `DataHubHome.tsx` (rendered directly from the shell `Chat.tsx` `TAB_CONTENT`, #4585) with the sub-route scheme in `src/client/dataHubView.ts`:

- `DATA_HUB_TAB = "data-hub"` (`dataHubView.ts:31`).
- Views (`DATA_HUB_VIEWS`, `:36-46`): `data-providers` (default), `feeds`, `data-lifecycle`, `downloads`.
- It is **not** the `MarketDataResearchHub` surface (that is the stock research hub); DataHub is the Platform Admin split-off that owns "data providers, data lifecycle, and parameters & export" (`DataHubHome.tsx` scopeNote).

### 3.2 Verdict: PARTIAL YES — stored feed datasets yes; this OODA run's data no; CSV no

**Yes — stored feed datasets can be viewed (and a sample downloaded) from DataHub:**

- **Feeds view** (`?tab=data-hub&view=feeds`, `FeedsPanel.tsx`, #6048) lists the stored-index feed family (`family: "index100"`, `feedsFamily.ts:13`): 8 jobs from `FEED_PIPELINE_CATALOG` (`src/services/feedPipelineJobs.ts:99-352`):
  - `yahoo-nasdaq100-quotes` (yahoo/quotes), `yahoo-nasdaq100-fundamentals`, `yahoo-nasdaq100-technicals`, `yahoo-nasdaq100-sentiment`
  - `alpaca-nasdaq100-quotes` (alpaca/quotes), `etrade-nasdaq100-quotes`, `public-nasdaq100-quotes`
  - `nasdaq-nasdaq100-universe` (nasdaq/universe; `NASDAQ100_UNIVERSE_JOB_ID`, `:75`)
  
  Each row shows source, dataset, universe, state, last run (`received/requested` rows), persisted rows + freshness/staleness, schedule, consumers; actions run/pause/resume/cancel/retry + schedule toggle + Definition link. The **Output** button fetches a bounded preview of the latest persisted artifact (`fetchFeedArtifact(sourceId)`, `dataProvidersApi.ts:849-857`) and offers **Download JSON** — the sample only (≤100 rows server cap, default 20 client-side), via the one exporter `downloadTextFile` (`FeedsPanel.tsx:150-160`).
- **Downloads view** (`?tab=data-hub&view=downloads`, `DownloadsPanel.tsx`) exports **live** options chains per typed symbol (CSV/XLSX/JSON via `OptionsDataDownloadDropdown`) — live data, not stored run data.
- **Data Providers view** (`?tab=data-hub&view=data-providers`) is provisioning/BYOK (incl. Alpaca sign-in cards), not data browsing.

**No — this OODA run's feed/enrich/etc. data cannot be viewed or downloaded from DataHub:**

- The feeds view shows the *standing* datasets (latest persisted artifact per feed job), not per-run OODA stage outputs. There is no run selector, no `research:<runId>` surface, and no link from a run to its feed data.
- The options-chains feed jobs (`alpaca-options-chains`, `etrade-options-chains`, `public-options-chains`, `feedPipelineJobs.ts:330-352`) carry **no** `family: "index100"`, so they do not appear in the feeds view at all.
- No CSV download exists in DataHub (JSON sample only; the Downloads view's CSV is a live-chain export, not a stored-dataset export).
- For `research:mwttxg38-2` specifically there is nothing to show even if the surface existed: the feed/enrich stages never ran (see §1), so no per-run feed/enrich artifact exists; only the report's summaries survive.

### 3.3 Exact links (code-derived — NEED LIVE VERIFICATION by the parent's browser)

Base: `https://agent.openaimp.com/` (live app per task). Every link below is derived from the repo's own route/panel code cited; none is guessed from the domain. **The parent must click each one live — code-derived links prove the route exists, not that the deployment serves it or that the data is populated.**

| # | What | Link | Grounded in |
|---|---|---|---|
| 1 | DataHub home (Data Providers view, default) | `https://agent.openaimp.com/?tab=data-hub` | `dataHubView.ts:31` (`DATA_HUB_TAB`), `:58-62` (unknown/missing view → `data-providers`) |
| 2 | DataHub → Feeds (stored-index feed family) | `https://agent.openaimp.com/?tab=data-hub&view=feeds` | `dataHubView.ts:36-46`, `DataHubHome.tsx:71-75` (`FeedsPanel`) |
| 3 | DataHub → Parameters & Export (live chain export) | `https://agent.openaimp.com/?tab=data-hub&view=downloads` | `dataHubView.ts:36-46`, `DataHubHome.tsx:84-88` (`DownloadsPanel`) |
| 4 | DataHub → Data Lifecycle | `https://agent.openaimp.com/?tab=data-hub&view=data-lifecycle` | `dataHubView.ts:36-46`, `DataHubHome.tsx:79-83` |
| 5 | DataHub → Data Providers (BYOK cards) | `https://agent.openaimp.com/?tab=data-hub&view=data-providers` | `dataHubView.ts:36-46`, `DataHubHome.tsx:55-70` |
| 6 | Feeds list API | `https://agent.openaimp.com/api/data-providers` | `dataProvidersApi.ts:859-866` (`fetchDataProviders` → `/api/data-providers`); server `dataProviders.ts:868` (`path === "/data-providers"`) |
| 7 | Alpaca quotes artifact preview (latest persisted) | `https://agent.openaimp.com/api/data-providers/alpaca/feed-artifact?limit=20` | `dataProvidersApi.ts:849-857` (default `limit = 20`); server `dataProviders.ts:877,1030-1031` (`^/data-providers/([^/]+)/feed-artifact$`); preview capped at 100 rows (`previewFeedArtifact`, `:834-860`) |
| 8 | Yahoo quotes artifact preview | `https://agent.openaimp.com/api/data-providers/yahoo/feed-artifact?limit=20` | Same as 7 (`sourceId: "yahoo"`) |
| 9 | Nasdaq universe artifact preview | `https://agent.openaimp.com/api/data-providers/nasdaq/feed-artifact?limit=20` | Same as 7 (`sourceId: "nasdaq"`) |
| 10 | OODA page (for comparison — where run data SHOULD be linked) | `https://agent.openaimp.com/?tab=options-screener&view=ooda` | `OodaResearchPage.tsx` (task-given URL) |
| 11 | Research report CSV route (pattern; key must come from the canonical row — see §2.3) | `https://agent.openaimp.com/api/research/report.csv?key=report:csv:research:<id>` | `screenerResearch.ts:573-600` |

Notes on the links: (a) the `feed-artifact` preview returns the latest persisted artifact **per provider**, not per job — `yahoo` covers all four Yahoo datasets (preview picks quotes first, then fundamentals, bars, sentiment, chains: `previewFeedArtifact` order); the per-job granularity the table shows is not addressable by this API. (b) The preview's `sample` is a JSON array; "Download JSON" in the panel downloads exactly that sample. (c) No login/session behaviour is asserted here — live verification must confirm what an operator actually sees.

### 3.4 Gap to file (Issue C)

DataHub cannot answer "show me what OODA used in run X, and let me download it". The gap issue (draft in `leg-b-issues.md`) is: surface per-run OODA stage outputs from DataHub — reusing Issue B's artifact→CSV read seam — as a per-run entry (link from the OODA page / run ledger into DataHub, or a run-scoped section in the Feeds view), with CSV downloads, rather than a second data browser. If the coordinator prefers the OODA page as the only surface, Issue C can be closed as decided-not-to with that rationale recorded — but the decision must be explicit, since the user asked the DataHub question directly.

---

## 4. What I could not determine from the repo alone (needs the parent's browser)

1. **Live confirmation of the stage panel values for `research:mwttxg38-2`** (the 0 ms / bare descriptors / 35,325 ms / 9,270 ms) — taken from the task brief as observed; the RCA explains them from code, but the panel's *current* rendering (e.g. whether a Refresh changes durations, whether `attempt` is visible anywhere) needs a live read.
2. **Whether the analyze unit retried** (contribution to the 35,325 ms): the checkpoint records `attempt`, but no read surfaces it. Needs either a live store read or the Issue A acceptance (surface `attempt`).
3. **The research CSV/XLSX keys for this run** (`report:csv:research:<id>`): only on the canonical `mas_reports` row / Reports tab. Must not be guessed; live read required to produce a working CSV link for this run.
4. **DataHub live state:** whether the feeds view populates (8 jobs, persisted rows, freshness), whether the artifact previews return rows for `alpaca`/`yahoo`/`nasdaq`, and whether Downloads exports work. All links in §3.3 are code-derived and marked as needing live verification.
5. **Whether the deployed build contains the Fix 1 analyze-leg change** (merged 22:15:52Z as `3f8a8deb`, one minute after the 17:20 run — the task already records Fix 1 was NOT live-tested by this run; a fresh live run after the params fix is the real test).
6. **Run-total provenance:** the brief's "9,270 ms total" is taken as `report.stats.durationMs` (the value the OODA page renders at `ResearchRunsPanel.tsx:842`); if the live total came from the ledger row instead, the same conclusion holds (both derive from the pipeline/ledger clock, not the engine stage clock), but the exact field should be confirmed live.

## 5. Sequencing / dependencies for the coordinator

- **Issue A (params/0 ms) is the prerequisite for Issue B** (no feed/enrich outputs exist to export until the stages run) and for any live re-verification of stage durations.
- **Fix 2 (job-spec exec modes) is being prepared right now by a separate subagent touching `researchJobConfig.ts`, `researchPipelineJobs.ts`, `jobDefinitionCatalog.ts`.** Issue A's fix touches `researchPipelineJobs.ts` (`buildResearchJobDefinition`, same file) — implementation must land **after Fix 2 merges, or on a rebased tree**; do not stack edits. This is recorded in Issue A's `## Dependencies`.
- **Fix 5 owns the ledger disagreement.** None of the three drafted issues re-opens it.
- **No repo files were edited, no PRs opened, no issues filed** by this leg, per the task. Draft bodies only, in `leg-b-issues.md`.
