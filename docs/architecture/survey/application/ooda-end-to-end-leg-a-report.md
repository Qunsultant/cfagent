---
type: survey
status: snapshot
domains: [application]
capabilities: [SupraFlo, SupraRes]
issue: null
adr: []
---

# Leg A — OODA universes/indices and pipeline stages

**Tree surveyed (read-only, no edits, no pushes):** `~/workspace/ooda-end-to-end/cfagent-main/`
(fresh main fetched 2026-11-23 ~20:51 UTC; not re-fetched).
**Sequence per user direction 2026-11-23 15:57 EST:** the OODA page itself
(`?tab=options-screener&view=ooda`, "Run research now") FIRST; the run-ledger
button (`?tab=schedules&view=runs`) second.
**First target per user direction 15:54 EST:** alpaca/paper + nasdaq100, with the
same resilient job-spec exec modes; then generalize to all universes.
Research/report only — no order placement anywhere in this leg.
Seams not touched (per brief): `research-agent.ts` tool delegation,
`researchPublish.ts`, `orchestrator.ts` `enforceScheduleBinding`,
`scheduleMaintenance` repair, `SchedulesPanel`/`ResearchRunsPanel` labels.
(All three were read, not edited.)

## 0. Verdict up front

1. **The two buttons do NOT dispatch differently.** Both the OODA page's
   "Run research now" and the run-ledger "OODA" button POST to the same
   route, `POST /api/research/run`. The suspected split (page = direct
   pipeline, ledger = engine) is **not present at the client/route layer**
   (§1, §2). The real split is *inside* the dispatch.
2. **The pipeline only ever executes inside an agent-turn tool call.**
   No engine step calls `runResearchPipeline` directly. The engine's
   `analyze.ooda` step delegates to `runResearchAndPublish`, which delegates
   to `runAgentTool(ResearchAgent)`; the child turn's `run_options_research`
   tool is what calls `ResearchAgent.runResearch` → `runResearchPipeline`
   (`src/agents/research-agent.ts:264-267`, `:656`, `:708`). The engine owns
   staging/visibility; execution is delegated to the child turn. That is the
   "one engine, no bypasses" gap in its own right (§1.5).
3. **Engine mode with wired feed/enrich deterministically fails at analyze.**
   When the feed stage has run, `runResearchAndPublish` skips the agent turn
   (`child = { status: "feed_stage" }`,
   `src/agents/orchestrator/researchPublish.ts:326-330`) and the guard at
   `:348` requires `child.status === "completed"` — so analyze returns
   `research_agent_turn_incomplete: Research agent finished with status
   feed_stage.` No code in that function runs the pipeline or returns a
   report in the feed branch. Generate/deliver then report `not_configured`
   and the job can settle with 0 ideas and no report (§1.4).
4. **Without feed, the agent-turn path fails on the instance guard**
   (`researchPublish.ts:348`, `getLatest()` at `:347`) — the live
   "Research agent finished with status completed" text matches this branch,
   not the feed branch (§1.4).
5. **nasdaq100 on alpaca/paper is the only fully-wired first target:**
   universe `NASDAQ100` is the stored default
   (`src/services/researchConfig.ts:109`), venue defaults resolve to
   alpaca/paper (`config/vocabulary.json:4-9`,
   `src/services/researchVenue.ts:99-105`), and Alpaca exposes the full
   options data plane (`src/trading/alpaca/platform.ts:510-522`,
   `src/trading/alpaca/optionsData.ts:22-23`). Every other universe shares
   the identical code path — only membership selection differs (§3, §4).
6. **Dow / S&P 400 / Russell 1000 / Russell 3000 / sector lists / custom /
   watchlist universes cannot run at all** — declared in the vocabulary but
   refused by the research registry (§4).

---

## 1. FIRST — the OODA page control's dispatch path (most detail)

Page: `?tab=options-screener&view=ooda` → `src/client/OodaResearchPage.tsx:26-48`.
The page itself has no trigger logic: it renders `ResearchRunsPanel` (`:47`)
and a scope note naming the engine job and the 21:00–21:30 UTC guard (`:26`).

### 1.1 The handler

`src/client/options/ResearchRunsPanel.tsx:604-617` — `runNow`:

```ts
const runNow = async () => {
  ...
  const selection = {
    ...(brokerId.trim() ? { brokerId: brokerId.trim() } : {}),
    ...(mode.trim() ? { mode: mode.trim() } : {}),
  };
  const res = await apiFetch("/api/research/run", {
    method: "POST",
    headers: { ...hdrs(userLogin), ...csrfHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify(selection),
  });
```

- The button is `"Run research now"` (`ResearchRunsPanel.tsx:677`).
- It posts **only** `{brokerId, mode}` — no universe, no run parameters.
  The universe comes from the stored research config (default `NASDAQ100`,
  §3); the venue defaults to alpaca/paper when the selects are empty (§3.3).
- On `data.success && data.report` it shows the canonical report id plus
  `engineJobId · cutoverMode/storageMode · N stages`
  (`ResearchRunsPanel.tsx:630-648`); otherwise `Failed: <error>` (`:650`).
- The same panel also hosts the universe editor (select fed from the served
  registry, `:749-755`), per-stage controls
  (`POST /api/research/runs/:runId/stages/:stageId`, `:122-145`), and an
  Evaluate button (`POST /api/research/evaluate`, `:659-676`) — none of those
  is the run trigger.

### 1.2 The route: `POST /research/run`

`src/agents/routes/screenerResearch.ts:628` (route header `:15`).
Steps in order:

1. **Venue resolution first** (`:630-650`): `resolveResearchVenue({brokerId,
   mode})` — a misspelt mode or unsupported broker × mode pair returns a
   coded 400 instead of a silent paper run. Unset fields resolve to the
   tenant default (alpaca/paper, §3.3).
2. **Stored stage modes** (`:652-658`): `storedStageModesFor(ctx, userLogin)`
   — the owner's stored `ResearchConfig.stageModes` win over the deployment
   default `RESEARCH_STAGE_MODES` per stage/axis.
3. **Engine dispatch** (`:659-724`): `dispatchResearchEngineRun({userLogin,
   trigger: "manual", stageModes, sql, d1, env, ...selection, researchDeps,
   execute})`, with all four stage deps wired:
   - `runFeedStage` → `ctx.getResearchAgent(...).runFeedStage(...)`
   - `runEnrichStage` → `agent.runEnrichStage(feed, ...)`
   - `runGenerateStage` → `ctx.runResearchAndPublish("manual", login,
     {runId, stage: "generate", report})`
   - `runDeliverStage` → `ctx.runResearchAndPublish("manual", login,
     {runId, stage: "deliver", report, publication})`
   - `execute` (`:708-722`): when the engine supplies a run context, calls
     `runWithResearchRunId(runCtx.runId, () => triggerManualResearch(
     ctx.runResearchAndPublish, userLogin, {...selection, runId,
     ...(feed), ...(enrich), ...(deferPublication ? {stage: "analyze"} : {})}))`.
     `triggerManualResearch` is the thin manual trigger
     (`src/services/researchTriggers.ts:52-58`); the scheduled twin is
     `triggerScheduledResearch` (`:70-78`).
4. **Response** (`:725-733`): `{...dispatched.outcome, engineJobId, runId,
   trigger, stages: stageVisibility, storageMode, cutoverMode}`.

### 1.3 The engine job: `research:<runId>` on `JobPipelineControl`

`src/workflows/researchScreenEngine.ts:206-360` — `dispatchResearchEngineRun`:

- Owner identity is mandatory (`:212-215`: missing/`"default"` login throws
  `FAILURE_RESEARCH_OWNER_MISSING`); AOP compliance is asserted (`:217`).
- **Cutover gate** (`:67-79`, `isResearchEngineCutoverEnabled`): the engine
  is the default; the direct path exists only behind the explicit emergency
  flag `research_engine_direct_rollback`. When the flag is ON
  (`:222-250`), `input.execute` is called directly with **no** `defineJob`,
  and every stage reports `status: "unknown"` ("Direct rollback has no
  durable per-stage checkpoint", `:232-238`) with
  `cutoverMode: "direct_rollback"` (`:241`).
- Engine path: `control.defineJob(buildResearchJobDefinition(...))` then
  `control.runJob(engineJobId, ...)` (`:300-315` approx.; definition builder
  at `src/supra/supraflo/adapters/researchPipelineJobs.ts:437`). The job id is
  `research:<runId>` (`src/workflows/researchDataPorts.ts`,
  `researchEngineJobId`).
- Children execute **sequentially by default, each receiving the previous
  sibling's output as its input**
  (`src/services/jobPipelineEngine.ts:3440-3452`: `current = await
  this.execNode(ctx, children[i], childPath(path, i), current)`; parallel
  only when `mode.concurrency === "parallel"`, `:3422-3445`). Step outputs
  within a node chain the same way (`:3920-3952`). This is why the analyze
  step's `ctx.input` is the enrich output (which embeds `.feed`) — §1.4.

The six engine stages and their step ids
(`src/config/researchJobConfig.ts:15-23`,
`src/workflows/stageRuntimeIds.ts:148-155`,
`src/supra/supraflo/core/jobDefinitionCatalog.ts:323-341`,
`src/supra/supraflo/adapters/researchPipelineJobs.ts:41-46`):

| # | Stage | Step | Registered behaviour (`researchPipelineJobs.ts:145-360`) |
|---|-------|------|----------------------------------------------------------|
| 1 | feed | `research.feed` | regime + universe + quote snapshot (`runFeedStage`) |
| 2 | enrich | `research.enrich` | technicals + catalysts per quoted symbol |
| 3 | analyze | `analyze.ooda` | the OODA loop; produces the `ResearchReport` |
| 4 | generate | `research.generate` | document set + canonical store row |
| 5 | deliver | `research.deliver` | Slack / email / webhook for the stored report |
| 6 | evaluate | `evaluate.apply` | §9 outcome evaluation (24 h lookback, §5) |

Unwired steps do **not** fail: each registration returns
`{stage, runId, status: "not_configured"}` when its dep (or input) is absent,
and analyze then re-fetches its own inputs
(`researchPipelineJobs.ts:150-260`). Stage visibility can therefore show a
stage "completed" that never ran — see gap G8.

`analyze.ooda` (`researchPipelineJobs.ts:265-330`): extracts `feed`/`enrich`
from `ctx.input` (`:270-290`); throws `research_stage_input_missing` when
`requireStageInputs` is on and either is missing (`:294-299` — on only in
the workflow residency, §1.6); calls `deps.runOodaAnalysis` with
`...(feed || enrich ? { deferPublication: true } : {})` (`:314`); returns
`{output: report, descriptor: "<key> (<N> ideas)"}`. It never calls
`runResearchPipeline` itself.

### 1.4 What the OODA page control calls TODAY — the two branch outcomes

There is no direct `runResearchPipeline` call on this path. The pipeline
executes only inside the agent-turn tool:

- `runResearchAndPublish` (`src/agents/orchestrator/researchPublish.ts:161`)
  dispatches via `ctx.runAgentTool(ResearchAgent, {input: {trigger,
  userLogin, runId, brokerId, mode}})` (`:332-345`).
- The child turn's `run_options_research` tool executes
  `this.runResearch(input)` (`src/agents/research-agent.ts:264-267`),
  and `runResearch` calls `runResearchPipeline` (`:656`, `:708`) and persists
  via `persistRun` (`:723` approx.).
- The parent then reads `agent.getLatest()` (`researchPublish.ts:347`) and
  the guard at `:348` requires `child.status === "completed"` **and** a fresh
  report whose `runId`/`trigger`/`userLogin` match; otherwise it returns
  `research_agent_turn_incomplete: <child.error or "Research agent finished
  with status <status>.">` (`:366`).

**Branch A — feed/enrich wired (the normal engine path from this route).**
`analyze.ooda` receives the enrich output as `ctx.input`, extracts `feed`,
passes `feed + enrich + deferPublication` to `execute`, and the route passes
them to `runResearchAndPublish(stage: "analyze")`. There,
`if (effectiveSelection?.feed)` sets `child = { status: "feed_stage" }`
(`researchPublish.ts:326-330`) — **the agent turn is skipped and nothing in
that branch runs the pipeline or returns a report** (the comment at `:327-328`
says "the direct pipeline consumes its persisted output instead of a second
fetch", but no code in the function does that; the only `feed_stage`
reference in the file is line 329). The guard at `:348` then fails
deterministically:

> `research_agent_turn_incomplete: Research agent finished with status feed_stage.`

`analyze.ooda` does not throw on this — it returns the error object as its
"report" (`ideaCount` 0, `researchPipelineJobs.ts:315-325`). Generate then
sees no `ideas` array and returns `not_configured`; deliver likewise. The
job can settle with 0 ideas and no canonical report — matching the live
11:57 run's "analyze at 10,369 ms and 0 ideas and no new recorded run".

**Branch B — no feed (rollback flag ON, or feed/enrich `not_configured`).**
`execute` is called without a run context (route `:720-722`) or analyze gets
no input, so `runResearchAndPublish` takes the `runAgentTool` branch. The
child turn runs; the live text `Research agent finished with status
completed` matches **this** branch failing at the `:348` guard on the
`getLatest()` mismatch (report on the wrong DO instance / stale `previousRunId`
— the RCA behind the in-flight #5109 fix; that seam is not this leg's to
touch). In this branch the pipeline *does* execute (inside the tool), but the
parent discards the result.

Either way, the OODA page control cannot produce a valid report today: in
Branch A analyze never runs the pipeline; in Branch B it runs it but the
parent cannot accept the result.

### 1.5 What would have to change to route it through the engine job

(The first fix target; implementation is for the fix leg, not this survey.)

1. **`analyze.ooda` must execute the pipeline as engine step work.**
   Wire `runOodaAnalysis` to a direct executor — e.g. the route's `execute`
   (or the workflow door) calling `ResearchAgent.runResearch({trigger,
   userLogin, runId, brokerId, mode, feed, enrich})` — instead of
   `runResearchAndPublish`'s agent turn. The seam already exists:
   `runResearch` accepts `feed`/`enrich` and threads them into
   `runResearchPipeline` (`research-agent.ts:656-722`, esp. `:708-716`), and
   `runFeedStage`/`runEnrichStage` are already direct agent methods
   (`:620-650`). The engine step should own the pipeline; the agent turn
   should not be the executor.
2. **The feed branch in `runResearchAndPublish` must produce a report.**
   Either the analyze leg runs the pipeline with the persisted feed/enrich
   (the direct execution #6250 removed — `researchPublish.ts:314-324`
   records the removal) scoped to the analyze leg, or the `:348` guard must
   accept the `feed_stage` outcome together with the report the leg
   produced. Today it does neither.
3. **The parent must read the report the leg produced, not re-read
   `getLatest()`** (`researchPublish.ts:347-348`) — the wrong-instance
   validation is what fails Branch B.
4. **Keep the engine as the only dispatch:** the `direct_rollback` branch
   (`researchScreenEngine.ts:222-250`) must stay an emergency-only flag, and
   the `not_configured` step fallback (`researchPipelineJobs.ts:150-260`)
   must not silently let analyze re-fetch outside the engine's persisted
   inputs. The job-spec exec modes are the resilience levers for the fix:
   per-stage axes `concurrency | pacing | delivery | shape`
   (`src/config/researchJobConfig.ts:26-31`), set via `RESEARCH_STAGE_MODES`
   (env) or stored `ResearchConfig.stageModes` and merged per stage/axis
   (`:105-125`, `mergeResearchStageModes`), applied per child node
   in `buildResearchJobDefinition` (`researchPipelineJobs.ts:437-520`); the
   engine itself provides batch/online pacing, sequential/parallel children,
   sharding, and retry budgets (`jobPipelineEngine.ts:3422-3452`, `:3920-3952`).

### 1.6 The second residency: `JobPipelineWorkflow`

`src/supra/supraflo/adapters/researchWorkflowStageDeps.ts:54-130` —
`createWorkflowResearchStepDeps` (used from
`src/workflows/jobPipelineWorkflow.ts:87`) wires the same six stages through
the Orchestrator door, with `requireStageInputs: true` (`:56`). Its
`runOodaAnalysis` (`:83-96`) calls `runResearchAndPublish(stage: "analyze",
feed, enrich)` and **throws** unless `result.success && result.report`.
Combined with §1.4 Branch A, the workflow residency's analyze stage cannot
succeed when feed/enrich are passed — the throw is deterministic. This
residency is the stricter proof of the same break: the route residency
swallows it as a 0-idea "completed" step; the workflow residency fails the
stage outright.

---

## 2. SECOND — the run-ledger button's path

Page: `?tab=schedules&view=runs` → `src/client/ScheduleRunLedgerPanel.tsx`.
The "OODA" button (`:555-562`, title "Start an OODA research run now — it
appears in this ledger") calls `runNow("ooda")` (`:492-512`), which calls
`triggerResearchRun()` (`:498`).

`src/client/jobsApi.ts:312-327` — `triggerResearchRun()`:

```ts
export async function triggerResearchRun(): Promise<{ runId: string | null }> {
  const data = await api<{ success?: boolean; engineJobId?: string; reportId?: string }>(
    "/api/research/run",
    { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}) },
  );
  return { runId: data.engineJobId ?? data.reportId ?? null };
}
```

The header comment (`:312-316`, issue #6157) states the intent: "Reuses the
existing manual door (`POST /api/research/run`): one trigger path, and the
run lands in this ledger like any other."

**Differences from the OODA page control — exactly two, both shallow:**

| | OODA page ("Run research now") | Run ledger ("OODA") |
|---|---|---|
| Handler | `ResearchRunsPanel.runNow` (`ResearchRunsPanel.tsx:604-617`) | `ScheduleRunLedgerPanel.runNow("ooda")` (`:492-512`) → `triggerResearchRun()` (`jobsApi.ts:317-327`) |
| POST body | `{brokerId, mode}` from the panel's selects (empty = default) | `{}` — no selection at all; venue resolves entirely to defaults (alpaca/paper, §3.3) |
| Error surfacing | `setRunMsg("Failed: <error>")` (`ResearchRunsPanel.tsx:650`) | `Notice` titled **"Run trigger"** with `Could not start the run: <error>` (`ScheduleRunLedgerPanel.tsx:593-599`, message set at `:505-509`) — this is the exact live text seen 2026-11-23 (`Run trigger / Could not start the run: research_agent_turn_incomplete: …`) |
| Success surfacing | report id + `engineJobId · cutoverMode/storageMode · N stages` (`:630-648`) | `OODA run started: <engineJobId>` + ledger refresh (`:498-504`) |

**Everything downstream is identical:** same route (`screenerResearch.ts:628`),
same venue resolution, same `dispatchResearchEngineRun` (`trigger: "manual"`),
same engine job, same §1.4 Branch A/B failure. The ledger button inherits
whatever fix lands on the URL path — it is, as the user put it, "the same
route extended to it". No second trigger path exists on the client; the only
other dispatch divergence is the server-side `research_engine_direct_rollback`
flag (§1.3) and the MCP/stage-control doors (§6).

---

## 3. FIRST TARGET — nasdaq100 on alpaca/paper

### 3.1 How nasdaq100 is defined

- **Registry:** `src/trading/universes.ts:18-26` (`UniverseId` includes
  `NASDAQ100`); definition at `:40-47` ("Top 100 Nasdaq listings by market
  cap", `defaultMaxSymbols` from `src/trading/screenerConfig.ts:168-178`).
- **Resolution:** `resolveUniverse("NASDAQ100", listings)` (`universes.ts:216-218`):
  listings sorted by market cap descending, filtered to
  `exchange === "NASDAQ"`, sliced to `nasdaq100Size = 100`
  (`screenerConfig.ts:182`). It is a **rank proxy, not the index constituent
  list** — the top 100 Nasdaq-exchange listings by market cap in the live
  directory, whatever they are that day.
- **Default:** the research config default universe is `"NASDAQ100"`
  (`src/services/researchConfig.ts:109`); the vocabulary default is
  `nasdaq100` (`config/vocabulary.json:4-9`); the screener default resolves
  through the same vocabulary block (`src/config/defaultUniverse.ts:20-28`).

### 3.2 Symbol source (same for every universe)

1. `runFeedStage` calls `deps.provider.getUniverseSymbols(config.universe)`
   (`src/services/researchPipeline.ts:837-845`).
2. `EtradeResearchDataProvider.getUniverseSymbols`
   (`src/services/researchProviders.ts:232-247`): validates the id first
   (`normalizeResearchUniverseId`, `src/trading/universes.ts:130-138` —
   unknown/`ALL` throws `ResearchUniverseRefusal`, `:146-165`), then
   `resolveUniverse(id, listings)`.
3. Listings come from `fetchAllUsStockListings`
   (`src/services/nasdaqListings.ts:68-84`): live Nasdaq screener API
   (`https://api.nasdaq.com/api/screener/stocks`, `:84`), exchanges
   nasdaq/nyse/amex, 5-minute in-memory cache, **fail-explicit — the curated
   universe is never substituted** (`:130-140` approx., issue #1554).
   In the research agent the listings are bound through the routed universe
   bundle (`src/agents/research-agent.ts:571-597`); if the bundle fails,
   `universeDeps` is undefined and `listings()` degrades to `[]` with a warn
   (`researchProviders.ts:215-230`, issue #1378) — an empty universe, not a
   throw.
4. The 161-symbol curated universe (`src/config/curatedStockUniverse.json`,
   `.ts`) is **not used by research at all** (zero references in any
   research file) — it serves the Yahoo screener/discovery engine.

### 3.3 Venue: alpaca/paper

- Defaults: vocabulary `defaults: {broker: "alpaca", mode: "paper", ...}`
  (`config/vocabulary.json:4-9`); `resolveResearchVenue` with no input
  returns the tenant default broker and `mode "paper"`
  (`src/services/researchVenue.ts:99-105`).
- `public + paper` is refused (`researchVenue.ts:132-135`,
  `paperMode: false`); unknown brokers are refused, never substituted
  (`:108-122`); `mode` must be `paper`/`live` (`:18-21`).
- The provider is constructed per run with the resolved venue
  (`researchProviders.ts:155-207`): `TradingPlatformRegistry.getPlatform(
  venue.brokerId, env, undefined, userLogin, venue.mode)`. The class keeps
  the historical name `EtradeResearchDataProvider` but is venue-generic
  (`:152-155`).
- **No order placement exists on this path.** Research is report-only: the
  pipeline builds option *structures* from quotes/chains; delivery is
  Slack/email/webhook of the stored report (§5, deliver stage). The venue
  matters only for which quote/chain feed is read.

### 3.4 Quote path on alpaca/paper

`getQuote` (`researchProviders.ts:256-292`):

- `fetchQuoteLiveStrict(platform, symbol, {isLive: venue.mode === "live"})`
  (`:262-266`) — `false` for paper. A failed live quote throws inside and
  becomes `null`, never a stale-cache snapshot (`:260-261`).
- Alpaca quote: `AlpacaPlatform.getQuote` → `alpacaData.getQuote`
  (`src/trading/alpaca/platform.ts:399-402`).
- `marketCap` arrives in $B and is converted to dollars (`×1e9`, `:285-289`);
  ETF marking comes from the listings heuristic (`etfMap`, `:276-283`).
- A null quote is a per-symbol `quote_unavailable` outcome, not a run
  failure (`researchPipeline.ts:1000-1006`) — unless **zero** quotes arrive
  for a non-empty universe, which is a coded `research_data_unavailable`
  refusal (`:1345-1355`, §7).

### 3.5 Chain path on alpaca/paper

`getChain` (`researchProviders.ts:294-490`):

- Live first: `platform.getOptionExpireDates` /
  `platform.getOptionChains`. Alpaca implements both
  (`src/trading/alpaca/platform.ts:510-522`): expiries via
  `fetchAlpacaOptionExpireDates`, chains assembled from contracts +
  snapshots in `src/trading/alpaca/optionsData.ts`.
- Endpoints (`optionsData.ts:22-23`): `GET {trading}/v2/options/contracts`
  and `GET {data}/v1beta1/options/snapshots/{underlying}`; paper trading
  host is `https://paper-api.alpaca.markets` (`:112`, `:132-137`).
  Snapshots throw `Alpaca option snapshots unavailable [HTTP <status>]`
  (`:334`) — the live secondary "options-chain run failed on Alpaca
  snapshots HTTP 400" lands here, as a per-symbol chain failure
  (`researchPipeline.ts:1093-1100`, gate `quote_quality`), not a run failure.
- Expiry selection: near band 30–45 DTE **and** LEAPS ≥180 DTE, up to
  `maxExpiriesPerBand = 4` each (`researchProviders.ts:340-360`,
  `researchConfig.ts:115-122`).
- Persisted feed first when a `chainFeed` is bound (`:300-330`); otherwise
  live only.
- **Calibrated fallback is demo-gated OFF in PROD**
  (`:427-441`, `isDemoCalibratedChainsEnabled`): a failed live chain returns
  `provenance: "unavailable"` with `failureReason`, never a synthetic chain.
  When the gate is on, calibrated chains return with
  `provenance: "calibrated"` and can only ever reach watchlist, never
  qualified (§7).

### 3.6 Budgets that bind a nasdaq100 run (defaults)

From `src/services/researchConfig.ts:107-135`:

| Budget | Default | Effect |
|---|---|---|
| `maxCandidates` | 12 | feed screens `maxCandidates × 3 = 36` symbols (`researchPipeline.ts:846`) — the first 36 of the 100 by market-cap order |
| `oodaMaxIterations` | 40 | candidate-evaluation loop cap (`:981`) |
| `maxChainsPerRun` | 12 | at most 12 symbols ever get an option chain (`:1060-1070`) |
| `maxIdeas` | 5 | qualified ideas kept after ranking (`:1334-1340`) |
| `marketCapMin` | $5B | non-ETF filter (`:1023`) |
| `maxQuoteAgeSeconds` / `quoteFreshnessSeconds` | 900 s / 300 s | gate thresholds (§7) |

So a nasdaq100 run quotes at most 36 symbols, chains at most 12, and
publishes at most 5 ideas — even when all 100 resolve and quote cleanly.

---

## 4. Generalize — the full universe matrix

### 4.1 Two registries that disagree

- **Research registry (authoritative for runs):**
  `src/trading/universes.ts:18-26`, `RESEARCH_UNIVERSE_IDS`
  (`:108-112`) = `TECH, NASDAQ100, SP100, SP500, RUSSELL2000, ETF, LEV_ETF`
  (`ALL` filtered out — "a shard plan is not resolvable for a single run",
  `:100-107`). Served to the UI by `GET /research/settings`
  (`src/agents/routes/screenerResearch.ts:1590-1604`,
  `universes: researchUniverseIds()`), and the schema select's options
  (`src/services/researchConfig.ts:148-158`).
- **Vocabulary (job declarations):** `config/vocabulary.json` universe axis
  (`:85-165`) declares `nasdaq100, sp100, sp500, russell2000, russell1000,
  russell3000, etf, lev_etf, all, dow, sp400`, and `universeValues()`
  derives one `sector-*` entry per sector (`src/config/vocabulary.ts:320-328`).
  A job *declaration* may name `dow`/`sp400`/`russell1000`/`russell3000`/
  `sector-*`; the research run then refuses it by name
  (`normalizeResearchUniverseId` returns null, `universes.ts:130-138`;
  config validation errors the same way,
  `researchConfig.ts:243-252`; `defaultUniverse.ts:20-28` documents
  the `dow`/`sp400`/`sector-*` failure explicitly).

### 4.2 Per-universe table (all share §3.2–3.5; only membership differs)

| Universe | Resolver (`universes.ts:206-247`) | Size control | Runnability |
|---|---|---|---|
| `TECH` | keyword filter on company name (`tech, software, semiconductor, computer, internet, data, cloud, cyber, chip`, `:206-214`) | unbounded; feed still slices to 36 | Runs. Not an index — keyword discovery. Also a vocabulary conflation: `TECH` is a sector, not a universe (`config/vocabulary.json` conflations) |
| `NASDAQ100` | Nasdaq-exchange only, market-cap desc, top `nasdaq100Size = 100` (`:216-218`, `screenerConfig.ts:182`) | 100 | Runs — **first target** (§3) |
| `SP100` | all listings, market-cap desc, top `sp100Size = 100` (`:220-221`, `:183`) | 100 | Runs. Rank proxy, not S&P 100 constituents |
| `SP500` | all listings, top `sp500Size = 500` (`:222-223`, `:184`) | 500 (only first 36 quoted) | Runs. Rank proxy, not S&P 500 constituents |
| `RUSSELL2000` | market-cap ranks 1001–3000 (`slice(1000, 3000)`, `:224-225`, `:185-186`) | 2000 (only first 36 quoted) | Runs. Rank proxy, not Russell 2000 constituents |
| `ETF` | name/`etf` heuristic (`isEtfListing`, `:177-186`, `:226-227`) | all matches (feed slices to 36) | Runs. ETFs skip the $5B market-cap filter (`researchPipeline.ts:1023`) |
| `LEV_ETF` | leveraged-ETF regex over name/industry/sector (`:188-199`, `:228-230`) | all matches (`defaultMaxSymbols 0` = unbounded, `screenerConfig.ts:175-177`) | Runs, same 36-slice |
| `ALL` | **throws `ResearchUniverseRefusal`** (`:231-240`) | — | Cannot run as a single run; coded `research_universe_unknown` report |
| `dow` / `sp400` / `russell1000` / `russell3000` | — (not in registry) | — | **Refused** at validation and at `getUniverseSymbols` |
| `sector-*` (11 sectors) | — (not in registry) | — | **Refused**, despite being declarable in the vocabulary |
| custom / watchlist | — (no such id exists) | — | **No such universe**; `universe` is a single select string (`researchConfig.ts:35-36`) |

**No per-universe quote/chain source exists.** Every universe reads quotes
and chains from the same resolved venue broker (§3.3–3.5); the regime is
always SPY-based (`getRegime`, `researchProviders.ts:548-578`) regardless of
universe; technicals always come from the Yahoo history deps
(`getTechnicals`, `:492-518`). The only universe-specific gating is
membership selection plus the shared filters in §7.

---

## 5. Pipeline stage map (kept)

### 5.1 Two stage taxonomies — do not conflate them

- **Engine stages (6, run-level, durable):** `feed, enrich, analyze,
  generate, deliver, evaluate` (`researchJobConfig.ts:15-23`,
  `stageRuntimeIds.ts:148-155`). These are the stages the Workflow Runs /
  stage-control surfaces address.
- **Legacy pipeline stages (8, trace-only):** `configure, observe, orient,
  decide, build-and-price, challenge-and-gate, rank-and-report,
  evaluate-later` (`src/services/researchPipeline.ts:266-274`,
  `PipelineStage`). They are only a `stageTrace` array on the report
  (`:317-318`); `evaluate-later` is never emitted as a `stage()` call inside
  `runResearchPipeline` — evaluation happens separately (§5.2, evaluate).
  The OODA steps `observe/orient/decide/act` (`OodaStep`, `:236-251`) are
  candidate-level, inside these stages.

### 5.2 What each engine stage does, needs, and what fails it

| Stage | Implementation | Inputs | Success | Failure mode |
|---|---|---|---|---|
| **feed** | `runFeedStage` (`researchPipeline.ts:822-871`); step `researchPipelineJobs.ts:148-175` | `config.universe`, provider (listings + quotes), SPY for regime | regime + symbols + quotes; `quotesRetrieved / universeSize` in the descriptor | Universe refusal → coded `research_universe_unknown` report, 0 ideas (`:926-960`); listings `[]` → same shape with empty universe; 0 quotes on non-empty universe → `research_data_unavailable` (`:1345-1355`); regime failure is swallowed with `regime: "unknown"` (`:829-834`) |
| **enrich** | `runEnrichStage` (`:797-815`); step `:176-205` | feed output (quoted symbols only) | `{symbol: {technicals, catalysts}}` per symbol | Null-tolerant by design: per-symbol failures become `null` (`:808-812`) — which later rejects the thesis (§7). Missing feed input → `not_configured` |
| **analyze** | `analyze.ooda` (`researchPipelineJobs.ts:265-330`) → `runResearchPipeline` (`researchPipeline.ts:873-1365`) via the agent-turn delegation (§1.4) | feed + enrich (+ config, track record) | `ResearchReport` with ideas/watchlist/rejected/`symbolEvaluations` | §1.4 Branch A/B — the stage cannot succeed as wired today. Budgets: 36 screened, 12 chains, 5 ideas (§3.6) |
| **generate** | `research.generate` → `runResearchAndPublish(stage: "generate")` → `generateAndStoreResearchReport` (`researchPublish.ts:88-160`, `:220-232`) | the analyze `ResearchReport` | PDF/XLSX/CSV artifacts + canonical store row (`researchReportToStoreInput`, `src/workflows/researchCanonicalLeg.ts:43-75`) — **this is the stage responsible for the research report as a stored document** | Missing report → `research_stage_report_missing` (`researchPublish.ts:218-220`); unusable analyze output → step `not_configured` (`researchPipelineJobs.ts:206-230`). PDF generation is in this stage (the live WinAnsi `≥` failure is a generate-stage failure, not analyze) |
| **deliver** | `research.deliver` → `runResearchAndPublish(stage: "deliver")` → `deliverResearchReport` (`researchPublish.ts:488-580`) | report + generation result | Slack (gated/HITL, `:526-575`), email (`autoEmail`/`emailTo`), webhook via the #308 seams | Best-effort by design: "delivery never fails the run" (`:482-487`); failures only warn (`:394-409`) |
| **evaluate** | `evaluate.apply` (`researchPipelineJobs.ts:330-360`) → `runEvaluateStage` → `agent.evaluateRun` / `evaluateDueRuns` | stored runs + later prices | evaluation row for runs ≥24 h old, max 5 per pass (`src/agents/research-agent.ts:1353-1358`, `selectRunsDueForEvaluation`, `researchPipeline.ts:1608-1620`) | Best-effort after the scheduled tick (`screenerResearch.ts:925-955`); no `runEvaluateStage` binding in the default deps → step returns `null` output, not a failure (`researchPipelineJobs.ts:367-395`) |

### 5.3 Entry points (all converge on the same dispatch except where noted)

| Entry | Handler | Dispatch |
|---|---|---|
| **OODA page "Run research now"** (FIRST) | `ResearchRunsPanel.runNow` (`ResearchRunsPanel.tsx:604-617`) | `POST /api/research/run` → engine job, `trigger: "manual"` (§1) |
| **Run-ledger "OODA"** (second) | `ScheduleRunLedgerPanel.runNow("ooda")` → `triggerResearchRun()` (`jobsApi.ts:317-327`) | Same route, empty body (§2) |
| **Nightly schedule** | `*/30` tick rider posts `POST /research/scheduled-tick` (`src/services/tickRiders.ts:97-110`); route `screenerResearch.ts:811-935` | Guard `shouldFireResearchTick` (`src/services/researchScheduleGuard.ts:95-110`): weekdays only, at/after `scheduleUtcHour` (default 21:00 UTC, `researchJobConfig.ts:163-172`), once per day via durable `research_scheduled_last_run` marker (`:33`); skips write a `mas_events` row. Note: `wrangler.jsonc:270-275` currently has active cron `"0 * * * *"` (hourly) with `"*/30 * * * *"` commented out — the guard still fires on the 21:00 hourly tick, but the documented `*/30` cadence and the deployed cron disagree (gap G9). Record id `nightly-research` (`researchScheduleGuard.ts:45`). After a scheduled run, due evaluations run best-effort (`screenerResearch.ts:925-955`) |
| **Per-stage control** | `POST /research/runs/:runId/stages/:stageId` (`screenerResearch.ts:759-808`) | `executeResearchStageControl` (`meshResearchDoor.ts`); analyze re-run goes through `runResearchAndPublish` with `runId` only (no feed) — i.e. Branch B |
| **MCP** | `run_research_job` (`src/mcps/openaimp/researchJobCommands.ts:40-42`) | Engine dispatch / one-stage control; requires the chat turn's acting identity |
| **Manual evaluate** | `POST /research/evaluate` (`screenerResearch.ts:1623`) | `agent.evaluateRun(runId)` — not a run trigger |
| **Settings** | `GET/POST /research/settings` (`screenerResearch.ts:1590-1621`) | Serves `{config, universes, execution}`; unknown universe refused with the accepted set on POST — the only place the universe is chosen |

---

## 6. Why a universe produces 0 ideas / all-rejected

Reference case: live run `research:mwt7kazh-3` — 0 qualified, 0 watchlist,
14 rejected. From the code alone the split cannot be attributed (it needs
that run's `symbolEvaluations` ledger), but every mechanism that can produce
it is below. Mechanisms are in pipeline order.

### 6.1 Silent pre-gate filters (outcome `filtered`, NOT counted as rejected)

`researchPipeline.ts:1018-1031` — a symbol that fails these never reaches a
gate and never appears in `rejected`:

- ETF excluded when `etfsIncluded` is false (`:1018`) — default `true`, so
  normally inert.
- **Market cap < $5B** (non-ETFs only) (`:1023`) — the biggest silent
  shrinker for `RUSSELL2000` (small-caps) and `TECH` (keyword matches with
  no cap floor in the resolver).
- Price above `priceCap` (`:1028`) — default `null`, inert unless configured.

### 6.2 Rejection pushes before any gate

- **No quote** → `rejected`, gate `data_integrity`, "No quote retrieved."
  (`:1000-1006`). One missing Alpaca credential, one failed quote feed, and
  every symbol lands here. (Live note: no Alpaca/Public.com credential is
  stored at all — §3.4's quote path throws per symbol and returns null.)
- **Thesis unknown** → `rejected`, gate `thesis_coherence`
  (`:1050-1057`). `draftThesis` returns `outlook: "unknown"` with strength 0
  when `technicals` is null (`:370-380`), and also when trend/momentum do
  not align (up-trend with negative momentum, down-trend with positive
  momentum — only up+`momentum ≥ 0`, down+`momentum ≤ 0`, and `flat` form an
  outlook, `:388-400`). Technicals are null whenever the Yahoo history deps
  are absent (`researchProviders.ts:492-495`: "Absent, getTechnicals …
  honestly null — the old direct Yahoo fetch is deleted") or the batch fetch
  fails (`:515-518`). **A dead Yahoo history path rejects every symbol at
  thesis.**
- **Chain failed / unavailable / empty** → `rejected`, gate `quote_quality`
  (`:1073-1100`). Covers: broker returns no expirations, none in the
  30–45 / ≥180 DTE bands, per-expiry errors, and the Alpaca snapshots HTTP
  400 (`researchProviders.ts:334`).

### 6.3 The seven gates (`runStageGates`, `src/services/researchGates.ts:398-440`)

Run in order; first decisive failure decides the status
(`reject`/`watchlist_only`/`refresh_or_unverified` actions at `:410-438`).

| Gate | Function | Rejects when (defaults) |
|---|---|---|
| 1 `data_integrity` | `:100-137` | no quote; price ≤ 0; quote age > `maxQuoteAgeSeconds` (900 s) or timestamp in future; chain underlying drifts > 2% from quote. Failure action `refresh_or_unverified` → status `unverified`, not `rejected` |
| 2 `contract_integrity` | `:140-177` | no legs; bad type/strike; any leg DTE < `minDte` (7); unsupported leg quantity |
| 3 `quote_quality` | `:179-242` | **no chain → reject**; **calibrated chain → `watchlist_only`** (never qualified); leg bid ≤ 0 or ask < bid; spread > `maxSpreadPct` (15%); leg quote age > `quoteFreshnessSeconds` (300 s); volume < `minOptionVolume` (10); open interest < `minOpenInterest` (50) |
| 4 `thesis_coherence` | `:256-295` | thesis < 20 chars; outlook `unknown`; structure family mismatched to outlook (bullish → spread/pmcc; bearish → spread; range_bound → condor/butterfly/pmcc; volatile → straddle/strangle). `llm_idea` is exempt from the family check |
| 5 `strategy_integrity` | `:300-340` | economics missing; independent recomputation of a vertical spread disagrees > $0.05; max loss invalid; breakeven invalid |
| 6 `risk_review` | `:342-370` | short leg within `assignmentRiskDte` (7 DTE); **`eventRisk` present — any dated catalyst**. The pipeline sets `eventRisk` from the first catalyst with a date (`researchPipeline.ts:1169-1171`), and `getCatalysts` always dates earnings/ex-dividend (`researchProviders.ts:520-547`). **Any symbol with a known upcoming earnings or ex-div date is rejected at risk_review.** |
| 7 `publication` | `:372-395` | no sources; no falsification. In practice inert: `falsificationPresent` is hardcoded `true` in the pipeline (`researchPipeline.ts:1213`) and sources are always `[quote.source, chain:<provenance>]` (`:1204-1205`) |

Additional all-rejected mechanisms:

- **Missing IV** → `rejected` with the pseudo-gate `"missing-iv"`
  (`researchPipeline.ts:1155-1165`): straddle/strangle/PMCC builds fail when
  the required leg lacks chain IV, and no IV is ever assumed (`missingIvForStructure`, `:530-560`).
- **Chain budget** (`:1060-1070`): after 12 chains, remaining screened symbols
  are marked "not evaluated because the configured option-chain budget was
  exhausted" — not rejected, but they can never qualify.
- **Calibrated chains** (`scoreCandidate` penalty −1,
  `researchPipeline.ts:746-766`, `:763`): score affects ranking only, not
  qualification — but gate 3 already caps calibrated ideas at watchlist.
- **Data outage vs quiet night** (`:1345-1355`): non-empty universe + 0
  quotes → `dataRefusal: research_data_unavailable`; the report is still
  published but the run is recorded failed (`research-agent.ts:729-735`). A 0-idea run with `dataRefusal` is an outage, not "nothing
  qualified" — the two must never be read alike.
- **Universe refusal** (`:926-960`): unknown/`ALL` universe → a 1-row
  `rejected` (`symbol: "*"`, gate `data_integrity`) plus coded
  `research_universe_unknown` refusal.

---

## 7. Gaps found in this leg (universe × stage cells broken or untested from code alone)

**Dispatch (first fix target — OODA page path):**

- **G1 — Engine-mode analyze deterministically fails when feed ran.**
  `researchPublish.ts:326-330` (feed branch) + `:348` (guard requires
  `completed`). The OODA page control's normal engine path can never return
  a report. Fix direction in §1.5.
- **G2 — The pipeline executes only inside the agent-turn tool.**
  `research-agent.ts:264-267` → `:656` → `:708`. No engine step owns
  `runResearchPipeline`. One engine, no bypasses, is not the current shape:
  the engine wraps a delegation. (The child-turn instance mismatch behind
  Branch B is the in-flight #5109 fix — noted, not touched.)
- **G3 — `not_configured` steps mask unwired stages.**
  `researchPipelineJobs.ts:150-260`: a stage with no dep/input reports
  `not_configured` while analyze silently re-fetches; stage visibility can
  show success for work that never ran.
- **G4 — Workflow residency analyze always throws with feed/enrich.**
  `researchWorkflowStageDeps.ts:83-96` (throws unless `success && report`)
  × G1. The stricter residency fails the stage; the route residency swallows
  it as a 0-idea step.
- **G5 — Rollback flag is a second dispatch shape.**
  `researchScreenEngine.ts:222-250`: `research_engine_direct_rollback`
  bypasses `defineJob` and fabricates "unknown" stage rows. Any run taken
  while the flag is on leaves no stage evidence.

**Universes:**

- **G6 — `dow`, `sp400`, `russell1000`, `russell3000`, `sector-*`, custom,
  watchlist cannot run.** Declared in `config/vocabulary.json:85-165` and
  `src/config/vocabulary.ts:320-328`, refused by
  `src/trading/universes.ts:108-138`. "All indices/universes" is not
  satisfiable without new resolvers.
- **G7 — `SP100`/`SP500`/`RUSSELL2000`/`NASDAQ100` are rank proxies, not
  constituent lists.** A "nasdaq100"/"sp500" report is the top-N by market
  cap of the live Nasdaq directory (`universes.ts:206-225`), not the index.
- **G8 — Large universes run as a top-36 mega-cap slice.**
  `maxCandidates × 3 = 36` quoted, 12 chains max (`researchPipeline.ts:846`,
  `:1060-1070`): `SP500` (500) and `RUSSELL2000` (2000) are effectively
  36-symbol runs. No per-universe budget scaling exists.
- **G9 — Deployed cron disagrees with the documented tick.**
  `wrangler.jsonc:270-275`: active `"0 * * * *"` (hourly), `"*/30 * * * *"`
  commented out, while `researchScheduleGuard.ts:1-14` and
  `tickRiders.ts:97-110` describe the `*/30` tick. The 21:00 hourly tick
  still fires the guard, but the cadence claim is wrong in one of the two
  places.
- **G10 — `TECH` is keyword discovery, not a universe.**
  `universes.ts:206-214`; the vocabulary already conflates it as a sector.
  Any "tech universe" run is a name-substring filter.

**Stages × data:**

- **G11 — Any dated catalyst rejects the candidate.**
  `researchPipeline.ts:1169-1171` × `researchGates.ts:342-370` (risk_review).
  Earnings season systematically empties the qualified set; the gate cannot
  distinguish "event inside the holding window" from "event exists".
- **G12 — Thesis requires Yahoo history; its absence rejects everything.**
  `researchProviders.ts:492-495` (null technicals) ×
  `researchPipeline.ts:370-380` (unknown outlook) × `:1050-1057`.
- **G13 — Calibrated chains can never qualify.**
  `researchProviders.ts:427-441` (demo-gated off in PROD → chain failure)
  × `researchGates.ts:179-242` (calibrated → watchlist-only). In PROD a
  dead live chain is a rejection; in demo it is a watchlist entry. Either
  way 0 qualified is the designed outcome for that symbol.
- **G14 — Regime is always SPY-based.**
  `researchProviders.ts:548-578`: a `RUSSELL2000` (small-cap) run still
  orients on SPY trend/MACD. No universe-specific regime exists.
- **G15 — `evaluate-later` is never emitted; evaluation is best-effort.**
  `researchPipeline.ts:266-274` vs `research-agent.ts:1353-1358` (24 h
  lookback, max 5/pass) and the advisory post-tick pass
  (`screenerResearch.ts:925-955`). The engine `evaluate` stage has no
  binding in the default deps (`researchPipelineJobs.ts:367-395`).
- **G16 — No Alpaca/Public.com credential is stored (live state, 2026-11-23).**
  Every alpaca/paper quote returns null per symbol (§3.4) and every chain
  fails (§3.5) until credentials exist — the pipeline will produce
  `research_data_unavailable` (0 quotes) or all-`quote_unavailable`
  rejections for nasdaq100 regardless of the dispatch fix. Credential
  provisioning is outside this leg; the fix leg must not mistake a
  credential outage for a pipeline failure.
- **G17 — Alpaca snapshots HTTP 400 (live secondary).**
  `src/trading/alpaca/optionsData.ts:334` throws per symbol; the pipeline
  records it as a `quote_quality` chain failure (`researchPipeline.ts:1093-1100`).
  If the 400 is systematic (auth/plan/symbol-set), every symbol fails at the
  chain step even with valid quotes — worth one live probe on a single
  nasdaq100 symbol before judging the analyze fix.
