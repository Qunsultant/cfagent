---
type: survey
status: snapshot
domains: [application]
capabilities: [SupraKno, SupraRes]
issue: null
adr: []
---

# RCA — Analyze stage of OODA research run `research:mwu2akp6-1`

- **Scope:** analyze stage only (stage 3 of 6). RCA only — no fixes, no GitHub writes, no filing.
- **Run:** `research:mwu2akp6-1`, manual, OODA page, 2026-11-23 9:14:59 PM EST. Banner: "Done — canonical report stored (research:mwu2akp6-1 · engine/durable · 6 stages)." Outcome: 0 qualified / 0 watchlist / 14 rejected.
- **Observed analyze row (OODA page):** analyze — 1010ms — 0/1 units — result `research:mwu2akp6-1:analyze (0 ideas)`, status `completed`.
- **Fresh main surveyed:** `b525e04986670559a4a44f0bb3ae8aa28060ca74` (the #6374 merge commit itself; tarball fetched 2026-11-24 ~02:45 UTC, head verified via authenticated `list_commits` — same head as the feed and enrich RCAs, main has not moved). All file:line citations are against this head.
- **Parent ruling:** fix stage by stage, RCA first, feed first, then enrich, then analyze; #6354 and the rest of the sequence stay parked.
- **Shared findings reused, not re-derived:** the feed RCA (`~/workspace/ooda-followups/rca-feed-stage.md`) and enrich RCA (`~/workspace/ooda-followups/rca-enrich-stage.md`) already map the ledger read path — the OODA page reads `readResearchStages` over the per-login orchestrator DO SQLite; the ledger dialog reads only `body.stages` from `mas_reports`, which research bodies don't carry by design (#6369); the engine-stage join reads the wrong database, ScheduledAgent SQLite vs per-login OrchestratorAgent SQLite — the same two-database mismatch as the replay 404 (#6398); `stagesFromEngineViews` drops the descriptor. They also establish the feed→enrich handoff (enrich consumes feed's persisted output via the fail-closed stage-input handoff) and that analyze consumes the persisted enrich output with no second fetch (enrich RCA §2.6, from the enrich side — confirmed here from the analyze side, §1.1). This RCA cites those findings and focuses on what is analyze-specific.
- **Headline finding (new, §1.6):** the analyze step returns the publish **envelope**, not the report. That one shape mismatch is why generate/deliver are 0ms, why the "(0 ideas)" descriptor is vacuous, and why no canonical report or PDF exists for this run. The workflow-residency deps already unwrap the envelope correctly — the inline dispatch's deps do not. The two `runOodaAnalysis` implementations disagree on the return contract, and the step handler assumes the report.

## 1. What happened in analyze during `research:mwu2akp6-1`

### 1.1 The analyze step, end to end — inputs verified from the analyze side

The engine chains the six stages as siblings under one `research` wrapper node
(`src/supra/supraflo/core/jobDefinitionCatalog.ts:323-347`): root → `research` (`noop`) →
`[feed, enrich, analyze, generate, deliver, evaluate]`. In the sequential
branch the engine passes each sibling the previous sibling's composed output
as its `input` (`src/services/jobPipelineEngine.ts:3484`:
`current = await this.execNode(ctx, children[i], childPath(path, i), current)`),
and each node persists its own composed output to
`<keyPart(ownPath)>/stage-output` (`:3445`). So analyze (`0/2`) receives the
enrich artifact as `ctx.input`.

The analyze step handler (`src/supra/supraflo/adapters/researchPipelineJobs.ts:282-329`)
detects the threaded inputs by shape:

```ts
const inputFeed = (ctx.input as { feed?: ResearchFeedStageOutput } | null)?.feed;
const feed = inputFeed && Array.isArray(inputFeed.quotes) ? inputFeed
  : ctx.input && Array.isArray((ctx.input as { quotes?: unknown }).quotes)
    ? (ctx.input as ResearchFeedStageOutput) : undefined;
const enrich = ctx.input && (ctx.input as { bySymbol?: unknown }).bySymbol
  && typeof (ctx.input as { bySymbol?: unknown }).bySymbol === "object"
    ? (ctx.input as ResearchEnrichStageOutput) : undefined;
```

The enrich output embeds the whole feed output (`{ runId, asOf, feed, bySymbol }`,
enrich RCA §2.1), so one artifact carries both. In this run both were present:
feed's 36 quotes and enrich's 36 `bySymbol` entries. The handler then calls
`deps.runOodaAnalysis` with `{ runId, userLogin, trigger, feed, enrich,
deferPublication: true }` — `deferPublication` is set exactly when feed or
enrich is present (`:321`).

**`requireStageInputs` is OFF in the inline dispatch.** The guard
(`:298-301`) throws `research_stage_input_missing` only when
`deps.requireStageInputs` is set. It is set in the workflow-residency deps
(`src/supra/supraflo/adapters/researchWorkflowStageDeps.ts:63`, `requireStageInputs: true`)
— which have no production caller — and is **absent** from the dispatch deps
(`src/workflows/researchScreenEngine.ts:252-260`). In the live run that did
not matter (both inputs were present), but the fail-closed behavior the
residency promises does not exist on the path that actually runs: if
`ctx.input` had lacked feed/enrich, analyze would have silently run without
them instead of throwing. What that silent path does: the pipeline runs its
own feed internally (`src/services/researchPipeline.ts:1010`:
`opts.feed ?? (await runFeedStage(...))`) and re-fetches technicals/catalysts
per symbol (`:1131-1136`), and `runOodaAnalysis` without feed takes the
agent-turn branch (`src/agents/orchestrator/researchPublish.ts:373`,
`ctx.runAgentTool(ResearchAgent, ...)`) instead of the feed branch — a full
from-scratch run, not an engine-staged one.

**The analyze leg in this run took the feed branch, not an agent turn.**
`runOodaAnalysis` in the dispatch (`researchScreenEngine.ts:252-260`) is
`input.execute(...)`, and the route's `execute`
(`src/agents/routes/screenerResearch.ts:710-721`) calls
`triggerManualResearch(ctx.runResearchAndPublish, userLogin, { ...selection,
runId, feed, enrich, stage: "analyze" })` (the `stage: "analyze"` comes from
`deferPublication`, via `src/services/researchTriggers.ts:54-67`). In
`runResearchAndPublish` (`researchPublish.ts:161-…`), `stage === "analyze"`
plus a present feed takes the feed branch (`:345-368`):
`agent.runResearch({ trigger, userLogin, runId, feed, enrich })` — a direct
DO call on the tenant ResearchAgent, **no second agent turn**. `runResearch`
(`src/agents/research-agent.ts:730-803`) calls `runResearchPipeline` with
`opts.feed` / `opts.enrich`, then `persistRun(report)`. The pipeline uses
`opts.enrich` directly (`researchPipeline.ts:1012`:
`const enrich = opts.enrich;`) and reads each symbol's entry from it
(`:1127-1130`); the per-symbol re-fetch (`:1131-1136`) fires only when the
`bySymbol` entry is absent — in the engine path every one of the 36 quoted
symbols has an entry, so **analyze performed no second fetch for this run**.
This confirms from the analyze side what the enrich RCA established from the
enrich side. Caveat, restated: this is a code-level answer. The live run's UI
shows no fetch log and no artifact reference, so the no-second-fetch claim is
not directly observable on the run — the code path is the evidence.

**Duration as proof the inputs were present.** A from-scratch analyze would
have needed feed (3720ms) + enrich (12289ms) before any chain work. Analyze
measured 1010ms. The only way to produce 14 rejections over the same
36-symbol universe in 1010ms is to have consumed the persisted feed/enrich
outputs.

### 1.2 The pipeline loop for this run — what analyze did, symbol by symbol

`runResearchPipeline` (`researchPipeline.ts:928-…`) loops serially over
`feed.quotes` (36 entries). Config defaults (`src/services/researchConfig.ts`):
`maxCandidates: 12` (→ 36-symbol budget), `oodaMaxIterations: 40`,
`maxChainsPerRun: 12`, `maxIdeas: 5`. No loop break fired: 36 iterations ran
(`oodaIterations: 36`), the idea/watchlist limits were never approached, and
the chain budget — see the tension below — did not stop the loop early.

Per symbol, in order:

1. **Quote null** → outcome `quote_unavailable`, `data_integrity` rejection
   (`:1095-1099`). None this run: all 36 quotes were non-null (feed RCA §1.2).
2. **Initial filters** (`:1108-1123`): ETF excluded, market cap below minimum,
   price above cap → outcome `filtered`, `continue` — **not** a rejection.
   These are the symbols analyze never evaluated, and whose enrich entries
   were computed but never consumed (enrich RCA §1.4).
3. **Technicals/catalysts** (`:1127-1136`): read from the enrich entry when
   present (this run: always), else re-fetched in parallel. No re-fetch
   happened this run.
4. **Thesis** — `draftThesis` (`:395-449`): outlook `unknown` →
   outcome `thesis_rejected`, gate `thesis_coherence`, reason = the thesis
   text (`:1140-1148`). **AAPL is the one thesis rejection.** Its cause is
   NOT established from the UI: `draftThesis` returns `unknown` for two
   distinct reasons — (a) technicals null → thesis `"No technical data for
   AAPL; no outlook formed."` (`:401-408`); (b) technicals present but
   trend/momentum misaligned (up trend with negative momentum, or down
   trend with positive momentum — no branch fires, `:418-427`) → thesis
   `"No coherent outlook for AAPL."` (`:445-448`). The reason string in the
   report body's `symbolEvaluations` settles it; it was not read in this
   pass (no store access here). Do not claim AAPL had null technicals.
   Note the enrich RCA's bound still holds: the 13 chain-reached symbols
   prove their technicals were non-null (`draftThesis` must return a
   non-`unknown` outlook to reach chains).
5. **Chain budget** (`:1150-1158`): `chainAttempts >= maxChainsPerRun` →
   `break`, remaining symbols marked "Not evaluated because the configured
   option-chain budget was exhausted." (not rejections).
6. **Chain fetch** (`:1160-1196`): one serial `await
   deps.provider.getChain(symbol)` per symbol that formed an outlook.
   `getChain` (`src/services/researchProviders.ts:300-…`) calls
   `getOptionExpireDates(symbol)` once, picks the near band (30–45 DTE)
   and LEAPS band (≥180 DTE), and fetches contracts only for picked
   expiries. For this run every reached symbol returned expiries but
   **none picked**: `failureReason` =
   `"alpaca returned 3 expiration(s) for ${symbol}, but none were in the
   configured near-term (30–45 DTE) or LEAPS (≥180 DTE) bands."`
   (`researchProviders.ts:363`). The returned chain has `expiries: []`,
   so the pipeline takes the `chain_failed` path
   (`researchPipeline.ts:1156-1177`): outcome `chain_failed`, gate
   `quote_quality`, reason = `chain.failureReason`. `stats.chainsFetched`
   does **not** increment (the `continue` fires first); `chainsAttempted`
   does. No chain-contract fetch happened for any symbol this run.
7. **Structure building / gates** — never reached for any symbol this run
   (0 candidates evaluated). No structure was built, no gate ran, no score
   was computed, no TradeCard was produced.

**Rejection tally for the run:** 14 total = 1 `thesis_coherence` (AAPL) +
13 `quote_quality` (per the enrich RCA and the browser report's gate counts).
`candidatesEvaluated: 0`, `qualified: 0`, `watchlist: 0`, `unverified: 0`.

**⚠ Unresolved count tension — do not smooth over.** The default chain
budget is `maxChainsPerRun: 12` (`researchConfig.ts:143`), which caps chain
attempts at 12 per run: the 13th symbol reaching the chain stage would hit
the budget check and `break`, not fetch. Thirteen `quote_quality`
rejections require thirteen chain attempts, which the default budget does
not allow. Either (a) the run's stored config overrode `maxChainsPerRun`
to ≥ 13 — the settings page exposes config overrides, and the effective
value is recorded in the report's `configSnapshot` — or (b) the "13"
count is wrong and one of the 14 rejections is a different gate. The
report body's `rejected[]` array and `configSnapshot.maxChainsPerRun`
settle it; both live in the analyze artifact's embedded report (§2.1)
and the ResearchAgent's `research_runs` row, neither of which was read
in this pass (no store access here). The tally above (13 + 1) is the
reported count, carried with this explicit caveat — not a code-proven one.

**The other 22 symbols:** 36 screened − 14 rejected − 0 qualified − 0
watchlist = 22 symbols whose outcomes are `filtered` (ETF / market-cap /
price-cap, `:1108-1123`) or `not_evaluated` (chain budget exhausted).
The exact split is in the report body's `symbolEvaluations`; it was not
read here.

### 1.3 Why 0 ideas

No symbol survived to structure building. Thirteen formed an outlook and
reached chains, but every chain came back with expirations outside the
configured bands — so zero chains were fetched, zero candidates were
evaluated, and zero structures were gated. One symbol never formed an
outlook (AAPL). The remaining 22 never reached the thesis step. There was
nothing for the gates to pass or fail: the run failed at data (chains),
not at judgment. This is the same 0-idea outcome as the two earlier live
runs (mwttperr-1, mwttxg38-2), for the same reason — the near-term/LEAPS
expiry bands admit no Alpaca expirations for these symbols on this feed
(#6354 owns the `quote_quality` vs `chain_failed` question; #6322 owns the
near-band hole). Analyze did its work correctly on the data it was given;
the data had no usable expirations.

### 1.4 How the 1010ms was spent

Engine-measured wall time of the analyze step (unit start → terminal
transition, recorded as `durationMs` on the checkpoint/terminal row).
Shape, from the code: one `agent.runResearch` DO call, inside which the
pipeline loop runs 36 serial iterations — local filter/thesis work for
all 36, plus one serial `getOptionExpireDates` call per chain-reached
symbol (12–13 calls; each fetched only the expiry list, no contracts).
1010ms over 12–13 serial expiry-list calls is ≈ 78–84ms per call on
average, plus local work. The serial chain loop is the dominant cost;
there is no per-symbol timing recorded anywhere, so the split cannot be
broken out from any store — the 1010ms is one number. Contrast: had any
symbol had in-band expiries, each picked expiry would have added a
`getOptionChains` contract fetch, and analyze would have been much
slower. The 1010ms is small *because* every chain failed at the expiry
list.

### 1.5 Where the report and the PDF actually get generated — correction

The **report object** is built inside analyze: `runResearchPipeline`
returns the full `ResearchReport` via `finishReport`
(`researchPipeline.ts:1456-1509`), and `runResearch` persists it to the
ResearchAgent's KV (`research:latest`, `research:history`) and the
`research_runs` SQL table via `persistRun`
(`src/agents/research-agent.ts:1469-1495`). That is the report the OODA
page shows.

The **canonical `mas_reports` body and the PDF are NOT generated in
analyze.** They are generated only by `generateAndStoreResearchReport`
(`src/agents/orchestrator/researchPublish.ts:75-158`), which runs the
unified report pipeline (`generateReportStage`, PDF + XLSX/CSV) and
stores the canonical row via `storeReportAtGeneration` (`:143-147`).
That function is called only from `runResearchAndPublish` when
`stage !== "analyze"` (`:443-460`). In this run `stage === "analyze"`,
so the canonical store write never happened — **for
`research:mwu2akp6-1` there is no canonical `mas_reports` body and no
PDF.** The OODA page showed the report anyway because the route response
carries it (`data.report` = the envelope's `report` field, §1.6).

The banner "Done — canonical report stored" is therefore **false for
this run**. It fires in the client whenever `data.success && data.report`
(`src/client/options/ResearchRunsPanel.tsx:633-640`):
`setRunMsg(\`Done — canonical report ${data.reportId ?? ""} stored…\`)`.
For this run `data.reportId` is `null` (stage `"analyze"` leaves it
null — `reportId` is initialized `null` at `researchPublish.ts:433`
and only set inside `if (stage !== "analyze")` at `:436`), so the banner rendered with an empty
reportId — "canonical report  stored" — claiming a store that never
happened. The report was visible because it rode the response envelope,
not because it was stored canonically.

The earlier runs' PDFs (mwttperr-1, mwttxg38-2) came from the **full**
publish path, not from their generate stages. Before #6355, feed/enrich
returned `not_configured` outputs, so analyze detected no threaded
inputs, passed no `deferPublication`, and `runResearchAndPublish` ran
the full leg (agent turn + `generateAndStoreResearchReport` +
`deliverResearchReport`). The generate/deliver *stages* were 0ms then
too — the canonical store happened inside the analyze leg's full publish
call. #6355 moved the work into engine stages but did not move the
publication: with feed/enrich present, analyze defers publication, and
nothing else performs it (§1.7).

### 1.6 The envelope finding — why the descriptor is vacuous and generate/deliver never ran

The analyze step handler treats `deps.runOodaAnalysis(...)` as returning
the report:

```ts
// researchPipelineJobs.ts:310-327
const report = await deps.runOodaAnalysis({ ... feed, enrich, deferPublication: true });
const ideaCount = Array.isArray((report as { ideas?: unknown[] }).ideas)
  ? (report as { ideas: unknown[] }).ideas.length : 0;
return { output: report, descriptor: `${researchArtifactKey(runId, "analyze")} (${ideaCount} ideas)` };
```

But `runOodaAnalysis` in the inline dispatch returns the publish
**envelope** (`researchScreenEngine.ts:252-260`):

```ts
runOodaAnalysis: async (ctx) => input.execute({ runId, engineJobId, feed, enrich, deferPublication })
```

`input.execute` is the route's `triggerManualResearch(ctx.runResearchAndPublish,
…)` (`screenerResearch.ts:710-721`), and `runResearchAndPublish` returns
`{ success, error?, reportId?, created?, emailed?, artifacts?, report?,
taskId?, executionPath? }` (`researchPublish.ts:161-…`). For
`stage === "analyze"`, `reportId` is `null`, `created` `false`,
`emailed` `false`, `artifacts` `undefined`, and `report` is the full
`ResearchReport` — **inside** the envelope.

Consequences, all following from this one shape mismatch:

1. **The "(0 ideas)" descriptor is vacuous.** The envelope has no `ideas`
   array, so `ideaCount` is 0 for every engine run, whatever the report
   contains. The live run's "(0 ideas)" is consistent with the true 0
   ideas, but it would read "(0 ideas)" for a 5-idea run too. The
   descriptor cannot distinguish them.
2. **The analyze stage-output artifact is the envelope, not the report.**
   The engine persists the handler's `output` (`jobPipelineEngine.ts:3445`,
   `:3595-3639`: `executeUnit` returns `executed.output`), so
   `0/2/stage-output` holds `{ success, reportId: null, …, report: <full
   ResearchReport>, taskId, executionPath }`. The report is recoverable
   from inside it (`.report`), but nothing in the artifact says so.
3. **Generate can never consume it.** The generate handler requires
   `usable` = `report && typeof report === "object" &&
   Array.isArray(report.ideas)` (`researchPipelineJobs.ts:225-227`).
   The envelope has no `ideas` array → `usable` is false → generate
   returns `{ stage: "generate", runId, status: "not_configured" }`,
   0ms, bare descriptor (`:228-233`). This is the live run's generate
   row, exactly.
4. **Deliver can never consume it either.** The deliver handler requires
   `input?.report && input.publication !== undefined` (`:253-256`).
   Generate's `not_configured` output carries neither → deliver returns
   `not_configured`, 0ms, bare descriptor. This is the live run's
   deliver row, exactly.
5. **No canonical report, no PDF, for any engine run with feed/enrich
   present** (§1.5). The only publication path was inside the analyze
   leg's full publish call, and `deferPublication` removes it.

**Proof the fix is a one-seam unwrap — the residency already does it.**
The workflow-residency deps (`researchWorkflowStageDeps.ts:89-96`)
unwrap the envelope and fail closed when the report is absent:

```ts
runOodaAnalysis: async (input) => {
  const result = await door().runResearchAndPublish(input.trigger, input.userLogin,
    { runId: input.runId, stage: "analyze", feed, enrich, … });
  if (!result.success || !result.report) {
    throw new Error(result.error ?? "research_stage_failed: analyze.ooda did not return a report.");
  }
  return result.report as ResearchReport;
},
```

The inline dispatch's `runOodaAnalysis` is the only one that returns the
envelope raw. The two `runOodaAnalysis` implementations disagree on the
return contract, and the step handler assumes the report. The same drift
exists for `requireStageInputs` (on in the residency deps, absent in the
inline dispatch, §1.1): the inline dispatch hand-duplicates the
residency's dep wiring and has drifted from it in two places.

### 1.7 What generate/deliver then do (when they run)

- **Generate** = `runResearchAndPublish(stage: "generate", report)`
  (`screenerResearch.ts:696-701` → `researchPublish.ts:220-230`):
  `generateAndStoreResearchReport` — unified report pipeline (PDF +
  XLSX/CSV generation), canonical `mas_reports` store via
  `storeReportAtGeneration`, returns `{ reportId, created, artifacts }`.
  Its output is `{ report, publication }`; its descriptor carries the
  report id (`researchPipelineJobs.ts:244-247`).
- **Deliver** = `runResearchAndPublish(stage: "deliver", report,
  publication)` (`screenerResearch.ts:702-708` →
  `researchPublish.ts:231-243`): `deliverResearchReport` — Slack, email,
  webhook through the #308 seams, delivering the canonical stored copy,
  HITL-gated (#277), best-effort. Its output is the delivery outcome;
  its descriptor is the bare key (`researchPipelineJobs.ts:267`).
- Neither ran in this run, for the reason in §1.6 — not because they
  are unwired (both are wired in the route's `researchDeps`,
  `screenerResearch.ts:696-708`), and not because their inputs were
  absent (analyze's composed output existed; it was the wrong shape).

### 1.8 Errors/warnings recorded

None surfaced on the step (status `completed`). The 13 chain failures and
the 1 thesis rejection are recorded as reason strings in the report
body's `symbolEvaluations` / `rejected` arrays (§2.1) — they are data,
not errors. No structured-log event marks a per-symbol chain failure
that this survey found: the provider returns the `failureReason` on the
chain object rather than logging it, and the pipeline records it in the
evaluation. A run-level failure (pipeline throw, agent RPC throw,
`research_stage_input_missing`) would have failed the stage; none
occurred.

## 2. What analyze records, field by field

Five stores touch this run. The analyze facts each carries — and drops.
The store map itself (locations, engines, D1-mirror absence) is the feed
RCA's §2; this section gives only the analyze-specific contents.

### 2.1 Stage-output artifact (the durable analyze record)

- **Where:** the engine writes the step handler's `output` to
  `<keyPart(path)>/stage-output` under the run id
  (`src/services/jobPipelineEngine.ts:3445`; `executeUnit` returns
  `executed.output`, `:3595-3639`). For analyze (`0/2`), in the
  per-login OrchestratorAgent DO SQLite (feed RCA §2.1).
- **What it carries** — the publish **envelope** (§1.6), not the bare
  report:

  | Field | Value for this run | Notes |
  |---|---|---|
  | `success` | `true` | The publish leg succeeded |
  | `reportId` | `null` | Stage `"analyze"` leaves it null — no canonical store happened |
  | `created` | `false` | No canonical row created |
  | `emailed` | `false` | No delivery attempted |
  | `artifacts` | `undefined` | No PDF/XLSX/CSV generated |
  | `report` | the full `ResearchReport` | See below — the whole analyze story lives here |
  | `taskId` | the research task id | Durable task ledger (#577) |
  | `executionPath` | `"agent"` | The feed branch still labels itself "agent" |

  The embedded `report` (`finishReport`, `researchPipeline.ts:1479-1508`):

  | Field | Value for this run | Notes |
  |---|---|---|
  | `runId` | `mwu2akp6-1` | |
  | `generationId` | `options_research:mwu2akp6-1` | Idempotent generation id |
  | `trigger` / `userLogin` | `manual` / the login | |
  | `createdAt` / `rulesVersion` | run start / `1.0.0` | |
  | `brokerId` / `mode` | **absent** | Only recorded when the run names them (`:1488-1489`); this run named none — same venue gap as feed |
  | `configSnapshot` | the effective config | Includes `maxChainsPerRun` — the record that settles the §1.2 tension |
  | `evaluationFeedback` | track-record read | 0 evaluated; no reordering applied |
  | `regime` | `{ regime, notes[], asOf }` | From feed |
  | `summary` | run summary text | |
  | `ideas` / `watchlist` | `[]` / `[]` | 0 / 0 |
  | `rejected` | 14 entries `{ symbol, outlook, structure, gate, reason }` | 13 `quote_quality` + 1 `thesis_coherence` (reported counts — see the §1.2 tension) |
  | `symbolEvaluations` | 100 entries | One per universe symbol: `not_screened` (64), `filtered`, `thesis_rejected`, `chain_failed`, `not_evaluated`; each carries `outcome`, `reason`, and — for chain-reached symbols — `chain: { outcome, source, provenance, asOf, expiryCount, legCount, failureReason }` |
  | `stats` | `universeSize: 100, quotesRetrieved: 36, candidatesEvaluated: 0, chainsAttempted: 12-or-13, chainsFetched: 0, chainsCalibrated: 0, qualified: 0, watchlist: 0, rejected: 14, unverified: 0, oodaIterations: 36, durationMs: <pipeline wall time>` | The counts that settle the run (see §1.2 tension on `chainsAttempted`) |
  | `oodaTrace` | stage/detail/at per OODA step | Includes one `orient` entry per symbol (`${symbol}: outlook ${draft.outlook}.`) — the per-symbol thesis record |
  | `stageTrace` | stage/detail/at | **No durations** |
  | `dataRefusal` | absent | No refusal: feed succeeded, universe resolved |

- **What it drops:** per-symbol timing; per-symbol chain-fetch detail
  beyond `symbolEvaluations.chain` (the expiry-list calls themselves —
  how many expirations Alpaca returned per symbol — survive only inside
  the `failureReason` string); the venue (not in the report, §2.1
  table); any agent-turn evidence (none — no turn ran this run).

### 2.2 Checkpoint (engine instance record)

- **Where:** `stage_checkpoint_json` on the job instance row, same
  per-login orchestrator SQLite (feed RCA §2.2).
- **What it carries for analyze:** stage kind, `startedAt` / `endedAt`,
  `durationMs` (1010), unit list (1 unit, attempt, status), `resultRef`
  = the descriptor string `research:mwu2akp6-1:analyze (0 ideas)`.
  The OODA page's live view reads this (`readResearchStages`,
  `researchScreenEngine.ts:494-620`).
- **What it drops:** everything in §2.1 except the descriptor string —
  including the fact that the descriptor's idea count is vacuous (§1.6).
  The checkpoint is gone after settlement in the general case; the
  persisted terminal rows (§2.3) are the fallback.

### 2.3 Stage events (terminal rows)

- **Where:** `job_stage_events` in the per-login orchestrator DO SQLite,
  written by the engine at settlement (feed RCA §2.3).
- **What the analyze row carries:** `stage_status: "completed"`,
  `duration_ms: 1010`, `result_ref:
  "research:mwu2akp6-1:analyze (0 ideas)"`, `unit_count: 1`,
  `failed_unit_count: 0`, timestamps, definition version.
  `stepStatus` is **null** for this run: the OODA read
  (`readStageOutputStatus`, `researchScreenEngine.ts:474-492`) returns
  the artifact output's `status` field, and the envelope has no `status`
  field (it has `success`, which the read does not look at) — only a
  `not_configured` no-op output carries `status`.
- **D1 mirror: ABSENT for this run** — same as feed/enrich (feed RCA
  §2.3): the dispatch passes no `stageEventsMirror` (#6388).

### 2.4 Canonical `mas_reports` body (the report) — ABSENT for this run

- **Where it would be:** the full `ResearchReport` spread into the
  canonical body (`src/workflows/researchCanonicalLeg.ts:63-74`),
  stored by `storeReportAtGeneration`
  (`src/agents/orchestrator/researchPublish.ts:143-147`).
- **For `research:mwu2akp6-1`, there is no canonical body.** It is
  written only by `generateAndStoreResearchReport`, which runs only
  when `stage !== "analyze"` — and this run's analyze leg ran with
  `stage === "analyze"` while its generate stage took `not_configured`
  (§1.5–1.6). This is analyze-specific and compounds #6369: the
  ledger's report-only path has nothing to attach for this run even if
  the family filter were fixed — there is no report document to mint a
  run from. The only records of the report are the analyze artifact's
  embedded report (§2.1) and the ResearchAgent's `research_runs` row +
  KV `research:latest` / `research:history` (`persistRun`,
  `research-agent.ts:1469-1495`).
- **What it drops (when it exists):** `body.stages` — by design (feed
  RCA §2.4). The leg's comment stands: a canonical report is not proof
  a J-stack job ran.

### 2.5 D1 ledger row (`job_run_records`)

- **What it carries:** run-level fields only (feed RCA §2.5) — no
  per-stage data, no analyze facts, no per-stage durations, no
  broker/mode provenance.

### 2.6 The analyze turn's durability shape (from the code)

This run took the **feed branch** (`agent.runResearch`, a DO RPC via
the actor-gateway stub to the tenant ResearchAgent), not the agent-turn
branch. Its durability shape:

- One awaited call, no turn checkpointing, no resume position. The
  pipeline loop has no checkpoint of its own: `runResearchPipeline`
  iterates 36 symbols in one synchronous-ish pass on the tenant agent
  isolate. If the isolate is evicted mid-call, the RPC fails and the
  in-flight symbols' work is lost.
- Recovery is whole-leg re-execution: the engine's retry bucket for
  analyze is `"report"` (`researchJobConfig.ts`, Fix 2) — a retry
  re-runs the entire pipeline from scratch over the same persisted
  feed/enrich inputs. That is safe by construction (the pipeline is a
  pure function of feed + enrich + config; `persistRun` overwrites
  latest/history and `research_runs.replaceRun` upserts by run id), but
  it is not a resume — a retry after 12 chain fetches pays for all 12
  again.
- Bounds: one attempt is bounded by the Fix 2 per-stage timeout,
  analyze 600,000ms (`DEFAULT_RESEARCH_STAGE_TIMEOUTS_MS`,
  `researchJobConfig.ts:155-162`). `timed_out` is **never** retried at
  the engine level (G4, same file). `oodaBudgetMs` (90,000ms) is
  declared as the "maximum wall-clock budget for one OODA analysis
  loop" (`researchJobConfig.ts:342,360`) and logged at analyze start
  (`researchPipelineJobs.ts:307`) — but **nothing in src enforces it**:
  the only hits for the literal are the config, the log line, and the
  `> 0` validation (`:419`). The loop's real bounds are
  `oodaMaxIterations` (40) and `maxChainsPerRun` (12). The 90s budget
  is a declared number with no enforcement — a finding, not a fix for
  this RCA.
- The **agent-turn branch** (no feed present,
  `researchPublish.ts:373`, `ctx.runAgentTool(ResearchAgent, …)`) has
  the same no-checkpoint shape, worse: the turn's model calls are not
  checkpointed, an eviction mid-turn loses the turn, and the only
  recovery is re-running the whole analyze leg. That is #6381/#6399
  territory — recorded here, not filed. The dispatch itself awaits
  `dispatch.completion` (`researchScreenEngine.ts`, `invocation:
  "sync"`), so the HTTP request holds open and the in-process control
  dies with the isolate.

### 2.7 What is NOT recorded anywhere (finding)

- **Per-symbol timing.** No store records how long any symbol's thesis
  or chain fetch took.
- **The per-symbol expiry-list counts, except inside reason strings.**
  How many expirations Alpaca returned per symbol survives only as
  the `"3 expiration(s)"` inside each `quote_quality` reason string.
- **The resolved venue** on this run's records (same as feed/enrich,
  feed RCA §2.6) — the report records `brokerId`/`mode` only when the
  run names them, and this run named none.
- **A canonical report body or PDF for this run** (§2.4) — absent, not
  merely unlinked.

## 3. What the run ledger shows today vs what it should show

### 3.1 Today: nothing about analyze — plus a third, analyze-specific miss

Identical to feed/enrich for the two shared misses (feed RCA §3.1, both
apply unchanged): the Workflow Runs ledger row for `research:mwu2akp6-1`
shows **nothing** for analyze — the dialog renders "No stages recorded"
(`src/client/WorkflowRunsPanel.tsx:774`) because the row's `stages`
array is empty. (a) The report-only path never fires for research rows,
and research bodies carry no `body.stages` by design. (b) The
engine-stage join reads the ScheduledAgent DO SQLite while the analyze
checkpoint and terminal rows live in the per-login OrchestratorAgent DO
SQLite.

**A third miss, analyze-specific: there is no canonical body for this
run at all (§2.4).** Even if miss (a) were fixed — say, the family
filter let research rows mint report-only runs — there is no report
document to mint from. The ledger's report-only path is doubly blind
for this run: wrong family AND absent body. The only places the analyze
story exists are the analyze artifact (envelope with embedded report)
and the ResearchAgent's `research_runs` row. Any ledger read that
sources the story from `mas_reports` alone will show nothing for this
run even after #6369/#6416 land, until the unwrap fix (§4) makes
generate run and the canonical body exist.

The OODA page itself shows the analyze row with duration + descriptor
(`ResearchRunsPanel.tsx:176-196`) — but the descriptor is vacuous (§1.6):
"(0 ideas)" says nothing about what analyze did. The page also shows
the report itself (from the response envelope), so a reader on the OODA
page can see 0 ideas / 14 rejected — but the stage row carries none of
that story.

### 3.2 What it should show — surfacing spec

For this run, the ledger's analyze row should read (through the existing
`WorkflowRunStage` shape — `stage / status / durationMs / detail / reason /
error / input / output`, `workflowRuns.ts:445`):

- `stage: "analyze"`, `status: "completed"`, `durationMs: 1010`
- `detail`: `Analyze — 36 symbols from enrich (36/100 quotes): 13 formed an outlook and reached chains, 13 chain_failed (quote_quality — Alpaca returned 3 expirations, none in the configured near-term 30–45 DTE or LEAPS ≥180 DTE), 1 thesis-rejected (AAPL — <reason from report: "No technical data…" or "No coherent outlook…">); 22 filtered/not evaluated before chains; 0 ideas, 0 watchlist; chains attempted 13, fetched 0; 1010ms.`
  (The chain-attempt count carries the §1.2 tension — the spec must read
  the count from the artifact's embedded report, not assert 13. The AAPL
  reason must be read from the report body's `symbolEvaluations`, not
  guessed — §1.2.)
- `output` (evidence object): `{ symbolsScreened: 36, thesisFormed: 13,
  thesisRejected: 1, chainsAttempted: <from report.stats>, chainsFetched: 0,
  candidatesEvaluated: 0, qualified: 0, watchlist: 0, rejected: 14,
  filteredBeforeThesis: <F>, analyzeMs: 1010, venue: "alpaca/paper (default)" }`
- `reason` / `error`: null on this run. On a run where the pipeline
  threw or the agent RPC failed, `reason` must name the coded failure
  (`research_stage_input_missing`, `research_agent_turn_incomplete`,
  the RPC error) — never a bare "failed".
- The row should link to the per-symbol ledger (`symbolEvaluations`:
  which symbols are `chain_failed` and why, which are `filtered`) — for
  THIS run that ledger lives in the analyze artifact's embedded report
  and the ResearchAgent's `research_runs` row, not in `mas_reports`
  (§2.4). The ledger only needs to point at it, not duplicate it. The
  per-symbol chain detail (`symbolEvaluations.chain`, expiry counts,
  failure reasons) belongs to the stage-output viewer (#6378), not the
  ledger row.

**Derivation rule (reuse-first):** the counts come from the artifact's
embedded report — `output.report.stats` and `output.report.rejected` /
`output.report.symbolEvaluations` (pre-unwrap shape) — which the
orchestrator-side read already has access to (the same artifact
`readStageOutputStatus` reads). The descriptor `"(0 ideas)"` must
**never** be presented as the idea count: it is vacuous (§1.6). No new
write, no schema change, no new store. If the unwrap fix (§4) lands
first, the artifact becomes the bare report and the synthesis reads
`output.stats` / `output.rejected` directly — the detail text is
unchanged. The synthesis must handle both shapes, or land after the
unwrap.

**Dependency — the shared ledger read-path fix, decided in the feed step:**
new issue #6416 (route research job ids to the orchestrator-side stage
read, project the descriptor into `detail`). This spec assumes #6416
lands as specified. If it lands differently, this spec changes as follows:

- If the routing lands via the **D1 mirror** (#6388) instead of the DO
  read: the analyze detail **degrades to the descriptor alone** — and
  the descriptor is `"(0 ideas)"`, which says nothing. The D1
  stage-event mirror carries only terminal rows (status, duration,
  `result_ref`) — not artifacts — so the embedded report is
  unreachable and no count in the spec can be derived. The row would
  read `Analyze — (0 ideas)` with no story, and the evidence object
  collapses to `{}`. That is a strictly worse outcome than for
  feed/enrich (whose descriptors at least carry real counts) and should
  be recorded as a known limitation of a D1-routed fix, not presented
  as the full story. For analyze, a D1-routed fix is nearly worthless
  without the unwrap.
- If the **unwrap fix lands first** (the recommended new issue, §4):
  the descriptor becomes truthful (`"(N ideas)"`), the artifact
  becomes the bare report, and generate runs — which creates the
  canonical body the ledger's report-only path can attach to. The
  synthesis then reads the bare report and the detail text is
  unchanged. This is the preferred order: unwrap first, surfacing
  second.

**Venue naming:** same rule as feed/enrich — the report does not name
the venue for this run, so the read-time detail must resolve the same
default the provider used (`config/vocabulary.json` defaults via the
existing resolver) and label it "(default)" — never present a re-derived
default as a recorded selection.

## 4. Fix direction

Two fixes, different homes. They must not be conflated: one is a
pipeline/dispatch defect, the other is a ledger-read gap.

### 4.1 THE DEFECT — the envelope unwrap: NEW sub-issue under #5109

- **What:** the analyze step must return the report, not the publish
  envelope. Unwrap `result.report` in the inline dispatch's
  `runOodaAnalysis` (`src/workflows/researchScreenEngine.ts:252-260`),
  matching the residency's contract
  (`src/supra/supraflo/adapters/researchWorkflowStageDeps.ts:89-96`): fail closed
  when `!result.success || !result.report`. One seam; the step handler
  is shared with the residency, so the unwrap must NOT go in the
  handler (the residency already unwraps — a handler-side unwrap would
  double-unwrap and break it).
- **Why it is its own issue, not part of #6416:** it is not a ledger
  question. It breaks publication for every engine run with feed/enrich
  present: generate/deliver can never run, no canonical report or PDF
  is ever stored, the analyze descriptor is vacuous, and the OODA page
  banner over-claims "canonical report stored" with an empty reportId.
  #6416 is the feed ledger-surfacing fix; this defect is the reason the
  generate/deliver stages the user is about to RCA are 0ms. It is also
  the reason the #6355 live-verification criterion "analyze consuming
  persisted feed/enrich outputs with no second fetch" was the wrong
  shape of proof: the consumption was real, but the handoff downstream
  of it was broken.
- **Also in scope for the same issue (same drift, same file area):**
  set `requireStageInputs: true` on the inline dispatch's deps, matching
  the residency — so a missing feed/enrich input throws
  `research_stage_input_missing` instead of silently running the
  from-scratch path (§1.1). Two lines, same review, same test.
- **Files a fix PR would touch (no code changes now):**
  1. `src/workflows/researchScreenEngine.ts` — `runOodaAnalysis` in
     `dispatchResearchEngineRun` unwraps `result.report` (fail closed);
     add `requireStageInputs: true` to the dispatch deps.
  2. Tests: pin the analyze output shape (the step output IS the
     report — `output.ideas` is an array; the envelope never leaks
     into the stage artifact) and the fail-closed unwrap (a publish
     leg returning `{ success: false }` or no `report` throws, never
     yields a `not_configured` generate) — in the existing research
     stage pin suites, per gitops §7. Also pin the two dep
     implementations agree (inline dispatch vs residency) on the
     `runOodaAnalysis` return contract.
  3. Explicitly **not** touched: the step handler (shared — must stay
     as is); the publish leg (its envelope is the right return for its
     HTTP callers); the generate/deliver handlers (they are correct
     given a report input); `body.stages` synthesis (refused by design);
     the D1 mirror (#6388).
- **Verification for the fix PR:** a live manual OODA-page run, then:
  the analyze descriptor carries the true idea count; generate is
  non-zero with a report id in its descriptor; deliver is non-zero; a
  canonical `mas_reports` row exists for the run; the PDF downloads;
  the banner's report id is non-empty. A passing test alone does not
  verify this — live run or it does not count.
- **Ordering:** this fix lands FIRST, or together with the surfacing
  fix (§4.2). Without it, the surfacing spec reads a vacuous
  descriptor and an envelope artifact, and generate/deliver stay 0ms.

### 4.2 THE SURFACING — the analyze ledger row: extend #6416

- **What:** add the analyze detail synthesis to #6416's read-path fix
  (same PR if #6416 has not landed, otherwise a follow-on change under
  #6416): in `stagesFromEngineViews`
  (`src/supra/supraflo/core/workflowRuns.ts`), synthesize the analyze detail and
  evidence object from the artifact's embedded report per §3.2
  (handling both the envelope shape and the post-unwrap bare-report
  shape). No route change beyond #6416's.
- **Why #6416 and not a new issue:** the user chose a new per-stage
  issue for feed (#6416) over extending #6369; the analyze surfacing
  is the same read-path work with an analyze-specific projection — it
  needs the orchestrator-side read #6416 establishes, and it adds one
  projection to it. A new sub-issue would duplicate #6416's read-path
  half. A #6355 follow-up issue would be the wrong home — #6355 fixed
  the stages running; this is the ledger read.
- **Why not #6369:** #6369 owns the ledger-no-stages gap generally,
  but the user has already moved the feed fix out of #6369 into #6416;
  analyze surfacing follows the same home as feed. (Note: the enrich
  RCA recommended extending #6369 alongside the feed fix — that
  recommendation predates the user's #6416 choice and should be
  revisited in the same terms: enrich surfacing should ride with
  #6416 too, not #6369.)
- **Verification:** a live manual OODA-page run, then the Workflow
  Runs ledger dialog for that run shows the analyze row carrying
  duration + the detail with the chain/thesis split; read-back of the
  artifact's embedded report confirms the counts the detail claims,
  and read-back of the report body's `symbolEvaluations` confirms the
  AAPL reason the detail names. A passing test alone does not verify
  this — live run or it does not count.

### 4.3 What this RCA does not own

- Generate / deliver / evaluate RCAs (same stage-by-stage sequence, in
  order — generate and deliver are next, and §1.6–1.7 already predicts
  their finding: both take `not_configured` because analyze returns
  the envelope; their RCAs should confirm from their side and carry
  the same unwrap fix, not re-derive it).
- #6378 (stage-output viewer — the per-symbol chain/thesis drill-down
  complement); #6370 (outcome/trigger join — why the row reads
  "skipped"); #6388 (D1 stage-event mirror); #6381/#6399 (durable
  analyze turn / eviction re-entry — the no-checkpoint shape in §2.6
  is recorded here, owned there); #6354 (the `quote_quality` vs
  `chain_failed` question — why 13 symbols failed on expirations
  outside the bands); #6322 (the near-band hole); the `oodaBudgetMs`
  enforcement question (declared, logged, never enforced — §2.6 — if
  the 90s budget is meant to bound the loop, that is a separate config
  question, not this fix).
- **Open items this RCA leaves unresolved:** (1) the §1.2 count
  tension — 13 reported `quote_quality` rejections vs the default
  `maxChainsPerRun: 12` budget; resolution is a read-back of the
  analyze artifact's embedded report (`configSnapshot.maxChainsPerRun`
  + `rejected[]`), a verification step, not a fix. (2) The AAPL
  thesis-rejection cause (null technicals vs misaligned trend/momentum)
  — resolution is the same read-back (`symbolEvaluations` reason for
  AAPL). (3) The regime value for this run (feed's open item, not
  analyze's). (4) The 9:17 PM ledger lag (cause not established, feed
  RCA §3.1).
