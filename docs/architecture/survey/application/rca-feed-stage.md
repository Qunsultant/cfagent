---
type: survey
status: snapshot
domains: [application]
capabilities: [SupraKno, SupraRes, SupraTap]
issue: null
adr: []
---

# RCA — Feed stage of OODA research run `research:mwu2akp6-1`

- **Scope:** feed stage only (stage 1 of 6). RCA only — no fixes, no GitHub writes, no filing.
- **Run:** `research:mwu2akp6-1`, manual, OODA page, 2026-11-23 9:14:59 PM EST. Banner: "Done — canonical report stored (research:mwu2akp6-1 · engine/durable · 6 stages)." Outcome: 0 qualified / 0 watchlist / 14 rejected.
- **Observed feed row (OODA page):** feed — 3720ms — 0/1 units — result `research:mwu2akp6-1:feed (36/100)`, status `completed`.
- **Fresh main surveyed:** `b525e04986670559a4a44f0bb3ae8aa28060ca74` (the #6374 merge commit itself; tarball fetched 2026-11-24 ~02:29 UTC, head verified via authenticated `list_commits`). All file:line citations are against this head.
- **Parent ruling:** fix stage by stage, RCA first, feed first; #6354 and the rest of the sequence stay parked.

## 1. What happened in feed during `research:mwu2akp6-1`

### 1.1 The feed step, end to end

The engine's `research.feed` step (`src/supra/supraflo/adapters/researchPipelineJobs.ts:150-184`) calls
`deps.runFeedStage`, which is `ResearchAgent.runFeedStage`
(`src/agents/research-agent.ts:633-646`) → `runFeedStagePipeline`
(`src/services/researchPipeline.ts:877-928`, exported as `runFeedStage`). It does three
things, in order, all inside the step's measured 3720ms:

1. **Regime** — `deps.provider.getRegime()` (`researchPipeline.ts:887-892`).
   `EtradeResearchDataProvider.getRegime` (`src/services/researchProviders.ts:548-574`) fetches
   the SPY quote and the SPY MACD histogram in parallel and returns bull / bear / chop
   (histogram > 0 / < 0 / = 0). A failure inside `getRegime` returns
   `{ regime: "unknown", notes: ["Regime assessment failed."] }`; a throw out of it would
   be caught one level up and become `{ regime: "unknown", notes: ["Regime feed failed —
   proceeding without regime context."] }` (`researchPipeline.ts:889-891`). Either way the
   feed never fails on regime — it degrades to `"unknown"` and continues.
2. **Universe** — `deps.provider.getUniverseSymbols(config.universe)`
   (`researchPipeline.ts:895-902`). `config.universe` defaults to `"NASDAQ100"`
   (`src/services/researchConfig.ts:118`). `getUniverseSymbols`
   (`researchProviders.ts:232-244`) validates the id, reads the Nasdaq listings directory,
   and `resolveUniverse` (`src/trading/universes.ts:198-260`) returns the top
   `nasdaq100Size` NASDAQ listings by market cap — `nasdaq100Size: 100`
   (`src/trading/screenerConfig.ts:182`). On failure, `symbols` stays `[]` and
   `universeError` carries the message (an unknown id becomes the coded refusal
   `research_universe_unknown`, #6032).
3. **Quotes** — `screened = symbols.slice(0, config.maxCandidates * 3)`
   (`researchPipeline.ts:903`); `maxCandidates` defaults to `12`
   (`researchConfig.ts:142`), so the slice is **36 symbols**. Then a serial
   `for…of` loop awaits `deps.provider.getQuote(symbol)` per symbol
   (`researchPipeline.ts:905-915`); a throw becomes `quote: null`, a returned quote
   increments `quotesRetrieved`. The loop is strictly sequential — no parallelism.

### 1.2 What "36/100" means

The step descriptor is built as
`` `${researchArtifactKey(runId, "feed")} (${output.quotesRetrieved}/${output.universeSize})` ``
(`researchPipelineJobs.ts:181`). So:

- `universeSize = 100` — the NASDAQ100 resolved to 100 symbols.
- `quotesRetrieved = 36` — 36 non-null quotes.
- The other **64 symbols were never attempted**. They are outside the screened slice
  (`symbols.slice(0, 36)`), not failures. The slice is the OODA budget: the pipeline
  evaluates at most `maxCandidates` (12) candidates and feed fetches 3× headroom.

**Proof that the 64 are unattempted, not failed.** The feared alternative reading —
100 attempted, 64 failed — is ruled out by the observed rejected count. Every null
quote in the screened slice forces a `data_integrity` rejection entry
(`researchPipeline.ts:1095-1099`: `if (!quote) { … rejected.push({… gate:
"data_integrity", reason: "No quote retrieved." }) }`). The run recorded **14
rejected total**, so at most 14 quotes could have failed — 64 failures would have
produced ≥ 64 rejections. The primary reading is therefore: **36 attempted, 36
retrieved, 0 quote failures, 64 outside the budget.**

**One honest caveat.** The UI alone cannot distinguish `screened = 36, 0 failed`
from `screened = 39, 3 failed` (or 42/6 — `screened` is always a multiple of 3,
`maxCandidates × 3`). Both give `quotesRetrieved = 36`. The default config
(`maxCandidates: 12`) plus zero evidence of any failure makes 36/0 the finding;
the ground truth that settles it is the persisted feed artifact's `quotes.length`
(36 vs 39/42) and the report body's `symbolEvaluations` `not_screened` count (64
vs 61/58). Both are readable today by anyone with the run's stores — see §2.

### 1.3 Source / venue

Feed quotes come from the run's resolved venue. The provider is
`EtradeResearchDataProvider` (`research-agent.ts:613-637`) over the platform
registry; `resolveResearchVenue` (`src/services/researchVenue.ts:95`) resolves
broker/mode, defaulting to the vocabulary defaults — **broker `alpaca`, mode
`paper`** (`config/vocabulary.json` `defaults`: provider alpaca, broker alpaca,
mode paper, universe nasdaq100). The manual run named no broker/mode on the OODA
page (the panel's broker/mode fields are empty = configured default,
`src/client/options/ResearchRunsPanel.tsx:480-481`), so feed quoted Alpaca paper.

Per symbol, `getQuote` (`researchProviders.ts:256-289`) calls
`fetchQuoteLiveStrict` (`src/trading/quotePolicies.ts:72-101`): in paper mode it
tries `platform.getQuoteDetailed` first and falls back to `platform.getQuote`;
a failed live quote throws and becomes `null`, never a stale-cache snapshot
(LIVE_STRICT). A quote is accepted only when `lastPrice > 0`; the returned
snapshot carries price, timestamp, marketCap (converted back to dollars),
`isEtf`, `quoteStatus`, and `source` (the venue broker id).

### 1.4 What succeeded, what failed, what was skipped

- **Universe: succeeded.** 100 symbols resolved. `universeError` is therefore
  `null` — proven, because a universe failure leaves `symbols = []` and the
  descriptor would read `(0/0)`.
- **Quotes: 36/36 succeeded.** No `quote_unavailable` outcome is possible in
  bulk (see §1.2); the feed step itself completed with no error.
- **Regime: not established from the UI.** The regime value (bull/bear/chop/
  unknown) and its SPY note are in the feed artifact and the report body, not
  in the descriptor. If the SPY quote had failed, the note would read "SPY quote
  unavailable"; the run's actual regime is unknown from available evidence.
- **Skipped by design:** 64 symbols outside the 36-symbol budget; the enrich
  stage later processed exactly the 36 feed quotes (`36 symbols`).
- **Errors/warnings recorded:** none surfaced on the step (status `completed`).
  A per-symbol quote failure would have produced one sampled structured-log warn
  (`researchProviders.quote_unavailable`, with symbol/broker/mode/error —
  `researchProviders.ts:265-272`) and a `quote: null` entry; under the 36/0
  reading there were none to log. The warn is sampled (Analytics Engine dataset
  `observability` when bound, else console at 1%) and is **not run-scoped** — it
  cannot be joined back to this run from any ledger.

### 1.5 How the 3720ms was spent

Engine-measured wall time of the feed step (unit start → terminal transition,
recorded as `durationMs` on the checkpoint/terminal row). Shape, from the code:
regime (one SPY quote + one MACD batch, in parallel) → listings fetch (first call
in the run; `listingsCache` is per-provider-instance,
`researchProviders.ts:217-230`) → **36 serial `getQuote` awaits**. 3720ms over
~38 sequential network calls is ≈ 98ms per call on average. The serial loop is
the dominant cost; there is no per-symbol timing recorded anywhere, so the split
(regime vs listings vs quotes) cannot be broken out from any store — the 3720ms
is one number.

## 2. What feed records, field by field

Five stores touch this run. The feed facts each carries — and drops:

### 2.1 Stage-output artifact (the durable feed record)

- **Where:** the engine writes each stage's composed output to
  `<keyPart(path)>/stage-output` under the run id (`src/services/jobPipelineEngine.ts:3445`).
  In production the artifact store is DO-SQLite-backed
  (`createJobPipelineStoresFromSql`, `researchScreenEngine.ts:183-186`), in the
  **per-login OrchestratorAgent DO SQLite**.
- **What it carries** — the full `ResearchFeedStageOutput`
  (`src/services/researchFeedHandoff.ts:27-41`):

  | Field | Value for this run | Notes |
  |---|---|---|
  | `runId` | `mwu2akp6-1` | |
  | `asOf` | run start timestamp | |
  | `regime` | `{ regime, notes[], asOf }` | SPY note; value not visible from UI |
  | `universe` | `"NASDAQ100"` | |
  | `universeError` | `null` | Proven by the 100-symbol resolution |
  | `universeRefusalCode` | absent | Only on an unresolvable universe |
  | `symbols` | 100 symbols | Full universe, market-cap order |
  | `quotes` | 36 entries `{ symbol, quote \| null }` | Screened slice only |
  | `universeSize` | `100` | `symbols.length` |
  | `quotesRetrieved` | `36` | Non-null quotes |

- **What it drops:** per-symbol failure reasons (`quote: null` carries no
  reason — the pipeline's `catch { quote = null }` swallows it,
  `researchPipeline.ts:908-912`); per-symbol timing; the **venue** (broker/mode
  are step params, not echoed in the output); fetch counts per source.

### 2.2 Checkpoint (engine instance record)

- **Where:** `stage_checkpoint_json` on the job instance row, same per-login
  orchestrator SQLite (`src/data/jobPipelineStageCheckpoint.ts:27-57`).
- **What it carries for feed:** stage kind, `startedAt` / `endedAt`,
  `durationMs` (3720), unit list (1 unit, attempt, status), `resultRef` =
  the descriptor string `research:mwu2akp6-1:feed (36/100)`.
  The OODA page's live view reads this (`readResearchStages`,
  `researchScreenEngine.ts:494-620`).
- **What it drops:** everything in §2.1 except the descriptor string. The
  checkpoint is gone after settlement in the general case; the persisted
  terminal rows (§2.3) are the fallback.

### 2.3 Stage events (terminal rows)

- **Where:** `job_stage_events` in the per-login orchestrator DO SQLite,
  written by the engine at settlement (`writeStageRows`,
  `jobPipelineEngine.ts:2411-2445`, called at `:2499`). One terminal row per
  stage (`stageTerminalRows`, `:868-…`; `eventKey =
  <runId>:<stageId>:terminal`). Schema:
  `src/data/doSqliteJobStageEventAdapter.ts:83-…` — `event_key, claim_key,
  run_id, job_id, stage_id, unit_id, action, at, started_at, ended_at,
  detail, stage_status, duration_ms, unit_count, failed_unit_count,
  result_ref, definition_version`.
- **What the feed row carries:** `stage_status: "completed"`,
  `duration_ms: 3720`, `result_ref: "research:mwu2akp6-1:feed (36/100)"`,
  `unit_count: 1`, `failed_unit_count: 0` (the OODA page renders these as
  "0/1 units" — `src/client/options/ResearchRunsPanel.tsx:181`:
  `{row.failedUnitCount ?? 0}/{row.unitCount} units`), timestamps, definition
  version. `stepStatus` is **null** for a healthy feed run: the OODA read
  (`readStageOutputStatus`, `researchScreenEngine.ts:474-492`) returns the
  artifact output's `status` field, and a real feed output has no `status`
  field — only a `not_configured` no-op output does.
- **D1 mirror: ABSENT for this run.** The engine mirrors terminal rows to D1
  only when the control was built with `stageEventsMirror`
  (`jobPipelineEngine.ts:2438-2445`); the research dispatch passes none
  (`researchScreenEngine.ts:276-301` — `publisher: null`, `stageEvents` only).
  This is filed gap #6388 (under #5109); the D1 stage-event store has no rows
  for this run. The OODA page read falls back to the D1 mirror only when the
  DO store is empty (`researchScreenEngine.ts:535-544`).

### 2.4 Canonical `mas_reports` body (the report)

- **Where:** the full `ResearchReport` is spread into the canonical body
  (`src/workflows/researchCanonicalLeg.ts:63-74`:
  `body: { ...(report), ...cleanArtifacts, success, jobRunId?, … }`),
  stored by `storeReportAtGeneration` (`src/agents/orchestrator/researchPublish.ts:143-147`).
- **What it carries about feed:**
  - `stats` (`researchPipeline.ts:185-198`): `universeSize: 100`,
    `quotesRetrieved: 36`, plus `candidatesEvaluated`, `chainsFetched`,
    `qualified / watchlist / rejected / unverified`, `durationMs`.
  - `symbolEvaluations` (`researchPipeline.ts:345`, built at `:1046-1061`):
    **one entry per universe symbol (100)** — outcome `not_screened` with
    reason `Outside the configured screening budget of ${maxCandidates * 3}
    symbols.` for the 64, `not_evaluated` → later outcomes for the 36. A null
    quote becomes outcome `quote_unavailable`, reason `No quote was returned
    by the configured quote source.` (`researchPipeline.ts:1095-1099`) — the
    reason does **not** name the underlying error.
  - `configSnapshot`: the effective config — universe, `maxCandidates` (the
    budget's other half), rules version. This is the record that settles the
    §1.2 caveat.
  - `regime` (with notes), `stageTrace` (stage/detail/at — **no durations**),
    `trigger`, `userLogin`, `createdAt`, `success`, `jobRunId:
    "research:mwu2akp6-1"` (when the engine job id is proven, `:53-54, 67`).
  - `brokerId` / `mode` **only if the run named them**
    (`researchPipeline.ts:1488-1489`); this run named none, so the report does
    **not** name the venue — a reader must know the alpaca/paper default.
- **What it drops:** `body.stages` — **by design**. The leg's own comment
  (`researchCanonicalLeg.ts:71-73`): "A canonical report is not proof that a
  J-stack job ran. The run view reads stages only when an actual engineJobId
  was supplied above; this body never synthesizes a competing stage ledger."
  Per-symbol quote-failure reasons (see §2.1) and per-symbol timing are also
  absent.

### 2.5 D1 ledger row (`job_run_records`)

- **Where:** the engine's terminal run record, written by the run recorder
  (`jobPipelineEngine.ts:2489-2495` → `recordRun`); the D1 mirror is a
  best-effort copy (`researchScreenEngine.ts:176-196`).
- **What it carries** (`src/data/d1JobRunRecordAdapter.ts:123-153`): `system,
  jobId ("research:mwu2akp6-1"), operation, started, finished, outcome
  ("success"), triggeredBy, triggerText ("manual"), scheduleId, asyncJobId,
  workflowId (= `instance.currentRunId` = the research run id, `:2489`),
  kind, originRunId, definitionVersion`, the #5102 binding tuple,
  `errorText / detail / descriptor / artifactRefsJson`, and `tenant_id`
  (NULL on engine rows, filled by the projector).
- **What it drops:** **broker/mode provenance entirely** — "the D1 table has
  no columns for it, and the engine's D1 writes drop it too — the DO row
  keeps it" (`d1JobRunRecordAdapter.ts` comment). No per-stage data, no feed
  facts, no durations per stage (only run-level started/finished).

### 2.6 What is NOT recorded anywhere (finding)

- **Per-symbol feed failure reasons.** The provider logs the error in a
  sampled structured-log warn; the pipeline stores only `quote: null`; the
  report stores only the generic `quote_unavailable` reason. Which symbol
  failed and why is recoverable only from sampled logs, never from a
  run-scoped store.
- **Per-symbol timing.** No store records it.
- **The resolved venue** on this run's records (report, artifact, D1 row).
  Only the provider's in-memory `venue` knew it at run time.

## 3. What the run ledger shows today vs what it should show

### 3.1 Today: nothing about feed

The Workflow Runs ledger row for `research:mwu2akp6-1` (a D1 job-outcome row,
source `"job-outcome"`, family `"other"`) shows, for feed: **nothing**. The
dialog renders "No stages recorded" (`src/client/WorkflowRunsPanel.tsx:774`)
because the row's `stages` array is empty. The row itself reads outcome
`"skipped"` (filed gap #6370: research bodies carry neither `body.success`
nor `body.trigger`, so the outcome join degrades) and broker `"—"` (no broker
provenance on D1 rows, §2.5). Two independent misses produce the empty stage
list:

**(a) The report-only path never fires for research rows.** `buildWorkflowRunsPage`
mints report-only runs from `reportDocs` (`src/supra/supraflo/core/workflowRuns.ts:2691-2706`),
whose `stages` come from `canonicalBodyStages(body)`
(`src/agents/routes/workflowRuns.ts:383-432`). But
`reportDocumentsFromCanonicalHit` returns `null` for any row that is not a Docs
family — "research reports, IV collection … never appear in the Docs tab, so
they never attach here either" (`workflowRuns.ts:378-382`). And even if it
fired, `canonicalBodyStages` returns `[]` when `body.stages` is absent — and
research bodies carry no `body.stages` by design (§2.4). This is the miss
filed as #6369.

**(b) The engine-stage join reads the wrong database.** For D1 records, stages
come from the #4359 join: `readPipelineRunStagesFromScheduledAgent`
(`src/agents/routes/workflowRuns.ts:913-943`) → `ScheduledAgent.getPipelineRunStages`
(`src/agents/scheduled-agent.ts:1348-1361`) → `createScheduledAgentPipelineControl`
over the **ScheduledAgent DO's own SQLite**. Research checkpoints and terminal
stage rows live in the **per-login OrchestratorAgent DO SQLite** (§2.2–2.3).
`control.getJobStages(jobId)` on the ScheduledAgent finds no definition and
the catch returns no entry, so `stagesForRecord` returns `null`
(`workflowRuns.ts:975-993`) — the same two-database mismatch behind the
replay-button 404 (#6398), now on the ledger read. The identity check
(`read.checkpointRunId === record.workflowId`) never gets a chance to pass.

A third, smaller miss: **even if the join worked, the counts would not show.**
`stagesFromEngineViews` (`src/supra/supraflo/core/workflowRuns.ts:1424-1475`) projects
each engine stage with `detail: view.nodePath || null` — the node path, not
the descriptor. The `(36/100)` lives only in `resultRef`, which the projection
drops. The ledger's feed row would show a duration and a status, but not what
feed did.

(Adjacent observation, cause not established: at 9:17 PM the ledger's latest
row was still the 5:20 PM run `mwttxg38-2`, not `mwu2akp6-1` — three minutes
after the run settled. Candidates are the best-effort D1 mirror write, the
projection lag, or the page window; the code does not pin one. Not part of
this feed RCA.)

### 3.2 What it should show — surfacing spec

For this run, the ledger's feed row should read (through the existing
`WorkflowRunStage` shape — `stage / status / durationMs / detail / reason /
error / input / output`, `workflowRuns.ts:445`):

- `stage: "feed"`, `status: "completed"`, `durationMs: 3720`
- `detail`: `Feed — NASDAQ100 (Alpaca/paper, default): 36/100 quotes retrieved, 36 screened within the 36-symbol budget (maxCandidates 12 × 3), 0 quote failures, 64 outside budget; regime <value from report>.`
- `output` (evidence object, same pattern as `canonicalBodyStages`' feed
  evidence): `{ universe: "NASDAQ100", universeSize: 100, quotesRetrieved: 36,
  screened: 36, quoteFailures: 0, notScreened: 64, budget: 36, regime:
  "<value>", asOf: "<feed asOf>", venue: "alpaca/paper (default)" }`
- `reason` / `error`: null on this run; on a universe failure, the
  `universeError` / refusal code; on quote failures, the count plus the
  generic `quote_unavailable` reason (the underlying per-symbol errors are
  not recorded anywhere — §2.6 — so the row must not invent them).
- The row should link to the canonical report for the per-symbol ledger
  (`symbolEvaluations`: which 64 are `not_screened`, which symbols if any are
  `quote_unavailable`) — the detail lives in the body already; the ledger
  only needs to point at it, not duplicate it.

**Read path (reuse-first):** reuse the OODA page's read — `readResearchStages`
(`researchScreenEngine.ts:494-620`) over the orchestrator-side stores — for
ledger rows whose job id is a research engine job (`research:<runId>`). That
read already returns duration, descriptor, stepStatus, attempt, and
started/ended per stage from the checkpoint + DO terminal rows. The Workflow
Runs route's stage batch (`workflowRuns.ts:913-943`) should route research
job ids to that read instead of the ScheduledAgent door; no new store, no new
read contract. The D1 mirror (#6388) stays out of scope for this fix — the
DO read is authoritative and already exists.

**What the fix must also carry:** the descriptor into the stage detail.
`stagesFromEngineViews` must project `resultRef` (the `(36/100)` descriptor)
as the stage `detail` for engine stages (or a feed-specific detail synthesis
from the artifact/report stats where the descriptor is absent). Without this,
the join fix only moves the ledger from "no stages" to "stages with no story".

**Venue naming:** the report does not name the venue for this run (§2.4), so
the read-time detail must resolve the same default the provider used
(`config/vocabulary.json` defaults via the existing resolver) and label it
"(default)" — never present a re-derived default as a recorded selection.
Stamping the resolved venue onto the feed output at write time is the
hardening follow-up, not the minimal fix.

## 4. Fix direction

- **Owner: extend #6369** (under #5109) — do not file a new issue. #6369
  already owns "ledger shows no stages for a run the OODA page shows six
  completed stages for". This RCA refines its root cause (it is not only the
  `body.stages` read: the engine-stage join reads the wrong DO) and adds the
  second half (the descriptor must surface, or the stages arrive story-less).
  A #6355 follow-up issue would be the wrong home — #6355 fixed the stages
  running; this is the ledger read, which is #6369's subject. A new sub-issue
  would duplicate #6369.
- **Files a fix PR would touch (no code changes now):**
  1. `src/agents/routes/workflowRuns.ts` — route research engine-job ids in
     the stage batch to the orchestrator-side stage read (reuse
     `readResearchStages` / `readStagesFromPipelineStores` over the
     orchestrator sql) instead of the ScheduledAgent door.
  2. `src/supra/supraflo/core/workflowRuns.ts` — `stagesFromEngineViews`: project the
     stage `resultRef`/descriptor into `detail` (today: node path only);
     add the research-feed detail synthesis (counts from the descriptor,
     with the report body's `stats`/`symbolEvaluations` as the evidence
     source where the descriptor is absent).
  3. Tests: pin the research-row stage join (ScheduledAgent door returns
     nothing for a research job id; the orchestrator read returns the six
     stages) and the descriptor-in-detail projection — in the existing
     workflow-runs / stage-view pin suites, per gitops §7.
  4. Explicitly **not** touched by the minimal fix: `body.stages` synthesis
     on research bodies (refused by design, §2.4); the D1 stage-event mirror
     (#6388, separate gap); per-symbol failure reasons (not recorded
     anywhere — recording them is a pipeline change in
     `researchPipeline.ts`/`researchProviders.ts`, a follow-up, not this
     fix); the venue stamping (§3.2 hardening follow-up).
- **Verification for the fix PR:** a live manual OODA-page run, then the
  Workflow Runs ledger dialog for that run shows six stages with the feed
  row carrying duration + the `(36/100)` detail; read-back of the report
  body's `symbolEvaluations` confirms the 64 `not_screened` count the
  detail claims. A passing test alone does not verify this — live run or it
  does not count.
- **Follow-ups this RCA does not own:** enrich / analyze / generate /
  deliver / evaluate RCAs (same stage-by-stage sequence); #6378
  (stage-output viewer — the per-symbol drill-down complement); #6370
  (outcome/trigger join — why the row reads "skipped"); the 9:17 PM ledger
  lag (cause not established).
