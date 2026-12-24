---
type: survey
status: snapshot
domains: [application]
capabilities: [SupraKno, SupraRes]
issue: null
adr: []
---

# RCA — Enrich stage of OODA research run `research:mwu2akp6-1`

- **Scope:** enrich stage only (stage 2 of 6). RCA only — no fixes, no GitHub writes, no filing.
- **Run:** `research:mwu2akp6-1`, manual, OODA page, 2026-11-23 9:14:59 PM EST. Banner: "Done — canonical report stored (research:mwu2akp6-1 · engine/durable · 6 stages)." Outcome: 0 qualified / 0 watchlist / 14 rejected.
- **Observed enrich row (OODA page):** enrich — 12289ms — 0/1 units — result `research:mwu2akp6-1:enrich (36 symbols)`, status `completed`.
- **Fresh main surveyed:** `b525e04986670559a4a44f0bb3ae8aa28060ca74` (the #6374 merge commit itself; tarball fetched 2026-11-24 ~02:37 UTC, head verified via authenticated `list_commits` — same head as the feed RCA, main has not moved). All file:line citations are against this head.
- **Parent ruling:** fix stage by stage, RCA first, feed first, then enrich; #6354 and the rest of the sequence stay parked.
- **Shared findings reused, not re-derived:** the feed RCA (`~/workspace/ooda-followups/rca-feed-stage.md`) already maps the ledger read path — the OODA page reads `readResearchStages` over the per-login orchestrator DO SQLite; the ledger dialog reads only `body.stages` from `mas_reports`, which research bodies don't carry by design (#6369); the engine-stage join reads the wrong database, ScheduledAgent SQLite vs per-login OrchestratorAgent SQLite — the same two-database mismatch as the replay 404 (#6398); `stagesFromEngineViews` drops the descriptor. This RCA cites those findings and focuses on what is enrich-specific.

## 1. What happened in enrich during `research:mwu2akp6-1`

### 1.1 The enrich step, end to end

The engine's `research.enrich` step (`src/supra/supraflo/adapters/researchPipelineJobs.ts:185-214`) calls
`deps.runEnrichStage`, which is `ResearchAgent.runEnrichStage`
(`src/agents/research-agent.ts:648-665`) → `runEnrichStage`
(`src/services/researchPipeline.ts:852-873`, exported as `runEnrichStagePipeline`).
It takes the feed stage's persisted output as `ctx.input` — the engine's
`stageInput` reads the parent stage's persisted artifact at
`<keyPart(parentPath(nodePath))>/stage-output` and refuses rather than
fabricating input when it is absent (`src/services/jobPipelineEngine.ts:1588-1615`;
the handler's guard at `researchPipelineJobs.ts:195` returns the honest
`not_configured` output when there is no userLogin, no stage runtime, or no
feed input with an array `quotes`). Enrich therefore consumed feed's 36
quotes from the persisted handoff — it did **not** re-fetch any quote.

The step's own work, inside the measured 12289ms, is one serial `for…of`
loop over `feed.quotes`, skipping null quotes (`researchPipeline.ts:861-868`):

```ts
for (const entry of feed.quotes) {
  if (!entry.quote) continue;
  const [technicals, catalysts] = await Promise.all([
    deps.provider.getTechnicals(entry.symbol).catch(() => null),
    deps.provider.getCatalysts(entry.symbol).catch(() => null),
  ]);
  bySymbol[entry.symbol] = { technicals, catalysts };
}
return { runId, asOf: new Date().toISOString(), feed, bySymbol };
```

Per symbol the two provider calls run in parallel; across symbols the loop
is strictly sequential — no parallelism. Feed had 36 non-null quotes, so the
loop ran 36 iterations.

### 1.2 What it computed per symbol

**Technicals** — `EtradeResearchDataProvider.getTechnicals`
(`src/services/researchProviders.ts:492-519`) over Yahoo history bars
(`fetchPlatformTechnicalsBatch`, `src/trading/platformHistory.ts:320-355`,
single-symbol batch, `HISTORY_BATCH_CONCURRENCY = 8`,
`platformHistory.ts:76`), computed by `computeTechnicals`
(`src/trading/technicals.ts:943-1012`): RSI14 (needs `rsiMinBars` closes),
MACD line / signal / histogram + signal (needs `macdMinBars` closes),
ATR14, overnight gap % + direction. The returned `Technicals`
(`researchPipeline.ts:99-105`) is trend (`up`/`down`/`flat`, from the MACD
histogram sign), momentum (`clamp((rsi14 − 50) / 50)` in [−1, 1], null when
RSI14 is null), RSI, and notes (MACD signal, overnight gap). Returns `null`
only when the Yahoo history deps failed to resolve (`!this.historyDeps`,
`researchProviders.ts:493`) or the batch throws wholesale — a bars-fetch
failure does **not** yield null: the per-symbol catch in the batch returns
`computeTechnicals(sym, null)`, which yields a real object with trend
`"flat"`, RSI null, momentum null.

**Catalysts** — `getCatalysts` (`researchProviders.ts:520-547`) over the
Yahoo `quoteSummary` `calendarEvents` module
(`getSymbolEventCalendar`, `src/services/eventCalendar.ts:117-160`; needs a
Yahoo crumb session, cached calendars reused): the upcoming earnings date
(+ days) and the upcoming ex-dividend date (+ days), each pushed with
direction `"neutral"`. Returns `null` when the calendar is uncovered (no
session, non-OK response, no `calendarEvents`); returns `[]` when covered
but nothing is upcoming.

**What catalysts can and cannot do.** Every catalyst ever produced carries
direction `"neutral"`, and `draftThesis` counts only non-neutral catalysts
as aligned (`researchPipeline.ts:417`). So `alignedCatalysts` is always
empty: catalysts never change an outlook or a strength. Their only effect
is the contradicting note "No catalyst feed available — event-driven
drivers unassessed." when `catalysts === null` (`:436-438`, `:1297`).
Enrich computes catalysts, but analyze can only ever use their absence.

### 1.3 What "(36 symbols)" means

The step descriptor is built as
`` `${researchArtifactKey(runId, "enrich")} (${Object.keys(output.bySymbol).length} symbols)` ``
(`researchPipelineJobs.ts:212`). So:

- `36` = the number of keys in `bySymbol` — the number of feed quotes with
  a non-null quote that the loop visited.
- It is an **attempt count, not a success count.** An entry is recorded
  even when both `technicals` and `catalysts` are `null` — the loop stores
  the pair unconditionally. The descriptor cannot distinguish 36/36 healthy
  from 36/36 null. Feed's 36 quotes were all non-null (feed RCA §1.2), so
  all 36 were attempted; how many came back healthy is not in the
  descriptor — it is in the artifact's `bySymbol` (see §2.1).

### 1.4 What succeeded, what failed, what was skipped — derivable bounds

No per-symbol outcome is visible on the OODA page. The live run's rejected
list plus the code pins these bounds:

- **≥ 13 symbols had non-null technicals and a formed outlook.** The 13
  `quote_quality` rejections failed at the chain stage, which is only
  reached after `draftThesis` returns a non-`unknown` outlook
  (`researchPipeline.ts:1145-1152` → chain fetch → `quote_quality` on no
  near-term expirations). A non-`unknown` outlook requires non-null
  technicals (`:401-410`).
- **AAPL was thesis-rejected, but the cause is NOT established.** A
  `thesis_coherence` rejection means `draftThesis` returned outlook
  `"unknown"`, which has two distinct causes: (a) technicals null →
  thesis `"No technical data for AAPL; no outlook formed."` (`:401-408`);
  (b) technicals present but trend/momentum misaligned (up trend with
  negative momentum, or down trend with positive momentum — no branch fires,
  `:418-427`) → thesis `"No coherent outlook for AAPL."` The browser
  report recorded only the gate, not the reason text. The reason string in
  the report body's `symbolEvaluations` settles it — it is readable today
  by anyone with the run's stores (§2.4), but it was not read for this RCA
  (no browser access in this pass). Do not claim AAPL had null technicals.
- **The other 22 symbols: unknown split.** 36 screened − 14 rejected − 0
  qualified − 0 watchlist = 22 symbols whose outcomes are `filtered`
  (ETF excluded / market-cap below minimum / price above cap — all
  `continue` before the OBSERVE step, `:1108-1123`) or `not_evaluated`
  (chain budget exhausted, `:1158-1165`). The split is in the report
  body's `symbolEvaluations`; it was not read here.
- **Enrich work was computed for symbols analyze never used.** Enrich runs
  over all 36 feed quotes unconditionally; analyze's loop `continue`s past
  filtered symbols before reading their enrich entry. The enrich entries
  for the filtered symbols (up to 22) were computed and persisted, then
  never consumed. That is by design (enrich cannot know the filters), but
  it is work the ledger should not present as "used".
- **Catalyst coverage: nothing derivable from the UI.** No rejected reason
  and no qualified card names a catalyst outcome for this run, and with 0
  qualified ideas there is no TradeCard carrying supporting/contradicting
  evidence. Whether any symbol's catalysts were null is recoverable only
  from the artifact's `bySymbol`.
- **Errors/warnings recorded: none on the step** (status `completed`).
  Per-symbol enrich failures are swallowed to `null` silently at three
  levels: `getTechnicals`'s catch → null with no log
  (`researchProviders.ts:515-517`); `getCatalysts` uncovered → null with
  no log; the pipeline's `.catch(() => null)` on both calls
  (`researchPipeline.ts:862-865`). The one enrich-failure signal that
  exists anywhere is the history-resolution warn
  (`platformHistory.history_resolution_failed`,
  `platformHistory.ts:304-308`) — but it is logged with a freshly
  generated run id (`research-agent.ts:578-585`: `runId:
  crypto.randomUUID()`), not the research run id, so it cannot be joined
  back to `mwu2akp6-1` from any ledger. And it did not fire here in any
  case: had history resolution failed, **all** technicals would be null
  and every symbol reaching OBSERVE would be thesis-rejected — the 13
  `quote_quality` rejections prove that did not happen.

### 1.5 How the 12289ms was spent

Engine-measured wall time of the enrich step (unit start → terminal
transition, recorded as `durationMs` on the checkpoint/terminal row). Shape,
from the code: 36 serial iterations, each one Yahoo bars fetch +
Yahoo calendarEvents fetch in parallel. 12289ms over 36 iterations is
≈ 341ms per symbol on average. The serial loop is the dominant cost; there
is no per-symbol timing recorded anywhere, so the split cannot be broken
out from any store — the 12289ms is one number. (Contrast feed: 3720ms
over ~38 sequential calls, ≈ 98ms per call. Enrich's per-symbol cost is
~3.5× feed's per-quote cost because each iteration pays for two Yahoo
fetches — a bars series plus a calendarEvents page — instead of one quote.)

## 2. What enrich records, field by field

Five stores touch this run. The enrich facts each carries — and drops.
The store map itself (locations, engines, D1-mirror absence) is the feed
RCA's §2; this section gives only the enrich-specific contents.

### 2.1 Stage-output artifact (the durable enrich record)

- **Where:** the engine writes each stage's composed output to
  `<keyPart(path)>/stage-output` under the run id
  (`src/services/jobPipelineEngine.ts:3445`), DO-SQLite-backed in the
  **per-login OrchestratorAgent DO SQLite** (feed RCA §2.1).
- **What it carries** — the full `ResearchEnrichStageOutput`
  (`src/services/researchEnrichHandoff.ts:27-41`):

  | Field | Value for this run | Notes |
  |---|---|---|
  | `runId` | `mwu2akp6-1` | |
  | `asOf` | enrich completion timestamp | |
  | `feed` | the **entire** feed output | 100 symbols + 36 quotes, embedded wholesale — the enrich artifact duplicates the feed artifact |
  | `bySymbol` | 36 entries `{ technicals \| null, catalysts \| null }` | One per non-null feed quote; an entry exists even when both are null (§1.3) |

- **What it drops:** per-symbol failure reasons (`null` carries no reason —
  three silent swallow points, §1.4); per-symbol timing; any summary
  counts (no `technicalsNull` / `catalystsNull` fields — the counts must
  be computed by iterating `bySymbol`); the venue (broker/mode are step
  params, not echoed in the output).
- **Per-symbol enrich detail IS recoverable from this store** — the
  `technicals`/`catalysts` value per symbol is persisted. What is not
  recoverable anywhere is *why* a given entry is null, and *how long* it
  took.

### 2.2 Checkpoint (engine instance record)

- **Where:** `stage_checkpoint_json` on the job instance row, same
  per-login orchestrator SQLite (feed RCA §2.2).
- **What it carries for enrich:** stage kind, `startedAt` / `endedAt`,
  `durationMs` (12289), unit list (1 unit — the whole stage is one unit,
  rendered "0/1 units": `failedUnitCount ?? 0` / `unitCount`,
  `ResearchRunsPanel.tsx:181`), `resultRef` = the descriptor string
  `research:mwu2akp6-1:enrich (36 symbols)`. The OODA page's live view
  reads this (`readResearchStages`, `researchScreenEngine.ts:494-620`).
- **What it drops:** everything in §2.1 except the descriptor string.
  `stepStatus` is **null** for a healthy enrich run, for the same reason
  as feed: the OODA read (`readStageOutputStatus`,
  `researchScreenEngine.ts:474-492`) returns the artifact output's
  `status` field, and a real enrich output has no `status` field — only a
  `not_configured` no-op output does.

### 2.3 Stage events (terminal rows)

- **Where:** `job_stage_events` in the per-login orchestrator DO SQLite,
  written by the engine at settlement (feed RCA §2.3).
- **What the enrich row carries:** `stage_status: "completed"`,
  `duration_ms: 12289`, `result_ref:
  "research:mwu2akp6-1:enrich (36 symbols)"`, `unit_count: 1`,
  `failed_unit_count: 0`, timestamps, definition version.
- **D1 mirror: ABSENT for this run** — same as feed (feed RCA §2.3): the
  dispatch passes no `stageEventsMirror` (#6388). The OODA page read falls
  back to the D1 mirror only when the DO store is empty.

### 2.4 Canonical `mas_reports` body (the report)

- **Where:** the full `ResearchReport` spread into the canonical body
  (feed RCA §2.4).
- **What it carries about enrich:** the *consequences*, not the facts.
  - `symbolEvaluations` (`researchPipeline.ts:1046-1061`, type
    `:218-235`) carry **no** technicals/catalysts fields — only `symbol`,
    `outcome`, `reason`, `quote`, `chain`, `outlook`, `strategies`,
    `selectedStrategy`. The enrich facts surface only as: the `reason`
    string for thesis-rejected symbols (the thesis text, which names
    "No technical data" vs "No coherent outlook" — the AAPL disambiguator,
    §1.4); the `outlook` per symbol (which proves technicals were
    non-null for the 13 chain-reached symbols); and the
    supporting/contradicting evidence inside TradeCards — of which this
    run has none (0 qualified).
  - `stats` (`researchPipeline.ts:185-198`) carry **no** enrich counts
    (no `technicalsComputed`, no `catalystsCovered`, no enrich duration).
  - The enrich output itself is **not** stored in the report body.
- **What it drops:** per-symbol technicals/catalysts values; catalyst
  coverage for every symbol; the null/ok split; enrich duration. For
  this run, catalyst null-ness leaves **no trace at all** in the report
  body — it exists only in the artifact (§2.1).

### 2.5 D1 ledger row (`job_run_records`)

- **What it carries:** run-level fields only (feed RCA §2.5) — no
  per-stage data, no enrich facts, no per-stage durations, no
  broker/mode provenance.

### 2.6 Does analyze consume the persisted enrich output, or re-derive?

**It consumes the persisted output. This answers from code the question
the #6355 live verification left unverifiable from the UI.**

The chain, in order:

1. The engine's `stageInput` hands the analyze step the enrich stage's
   persisted artifact, fail-closed (`jobPipelineEngine.ts:1588-1615`;
   `executeStageAction` reads it at `:2307`).
2. The analyze step handler detects enrich in `ctx.input` by the
   `bySymbol` shape check and passes it through
   (`researchPipelineJobs.ts:294-317`); when `requireStageInputs` is set
   and feed or enrich is missing, it throws
   `research_stage_input_missing` rather than running without them
   (`:298-301`).
3. `runResearchPipeline` uses `opts.enrich` directly
   (`researchPipeline.ts:1012`: `const enrich = opts.enrich;`) and reads
   each symbol's entry from it (`:1127-1130`). The per-symbol re-fetch
   (`:1131-1136`) fires **only when the `bySymbol` entry is absent** —
   the documented case is a direct caller or a resumed run in another
   process (`researchEnrichHandoff.ts` header), not the engine path.
4. The publish path agrees: the analyze leg runs on the tenant agent
   "with the persisted feed/enrich (no second fetch, no second agent
   turn)" (`src/agents/orchestrator/researchPublish.ts:333-352`).

In the engine path every one of the 36 quoted symbols has a `bySymbol`
entry, so analyze performed **no second fetch** for this run. Caveat, stated
plainly: this is a code-level answer. The live run's UI shows no fetch log
and no artifact reference, so the no-second-fetch claim is not directly
observable on the run — the code path is the evidence. The fallback
re-fetch still exists in code for entries absent from `bySymbol`; in this
run no entry was absent.

### 2.7 What is NOT recorded anywhere (finding)

- **Per-symbol enrich failure reasons.** `null` swallows the reason at
  three levels (§1.4). Which fetch failed and why is recoverable only
  from no store at all — not even sampled logs (unlike feed's
  `quote_unavailable` warn, enrich logs nothing per symbol).
- **Per-symbol timing.** No store records it.
- **Any enrich summary count.** No store carries a precomputed
  null/ok split; it must be derived by iterating `bySymbol` (§2.1).
- **The resolved venue** on this run's records (same as feed, feed RCA
  §2.6).

## 3. What the run ledger shows today vs what it should show

### 3.1 Today: nothing about enrich

Identical to feed (feed RCA §3.1, both misses apply unchanged): the
Workflow Runs ledger row for `research:mwu2akp6-1` shows **nothing** for
enrich — the dialog renders "No stages recorded"
(`src/client/WorkflowRunsPanel.tsx:774`) because the row's `stages` array
is empty. (a) The report-only path never fires for research rows, and
research bodies carry no `body.stages` by design. (b) The engine-stage
join reads the ScheduledAgent DO SQLite while the enrich checkpoint and
terminal rows live in the per-login OrchestratorAgent DO SQLite. A third
miss, also shared: even if the join worked, `stagesFromEngineViews`
projects `detail: view.nodePath || null` — the node path, not the
descriptor — so the `(36 symbols)` would not show either.

The OODA page itself shows the enrich row with duration + descriptor
(`ResearchRunsPanel.tsx:176-196`: status badge, stage id, `durationMs`,
`failedUnitCount/unitCount`, `result.descriptor`) — but no per-symbol
story: no null/ok split, no thesis consequence, no catalyst note.

### 3.2 What it should show — surfacing spec

For this run, the ledger's enrich row should read (through the existing
`WorkflowRunStage` shape — `stage / status / durationMs / detail / reason /
error / input / output`, `workflowRuns.ts:445`):

- `stage: "enrich"`, `status: "completed"`, `durationMs: 12289`
- `detail`: `Enrich — 36 symbols from feed (36/100 quotes): technicals computed for N, null for M; catalysts covered for X, unavailable for Y; 13 symbols formed an outlook and reached chains; AAPL thesis-rejected (<reason from report: "No technical data…" or "No coherent outlook…">); <F> symbols filtered before thesis, so their enrich entries were computed but never consumed.`
  (N, M, X, Y, F are the counts for this run, derived as §3.3 describes.
  The AAPL reason must be read from the report body's
  `symbolEvaluations`, not guessed — §1.4.)
- `output` (evidence object): `{ symbolsAttempted: 36, technicalsOk: N,
  technicalsNull: M, catalystsCovered: X, catalystsNull: Y,
  thesisFormed: 13, thesisRejected: 1, filteredBeforeThesis: F,
  enrichMs: 12289, avgMsPerSymbol: 341, venue: "alpaca/paper (default)" }`
- `reason` / `error`: null on this run. On a run where history resolution
  failed (all technicals null), `reason` must name it —
  `platformHistory.history_resolution_failed` — and the detail must say
  all N symbols reached OBSERVE with null technicals; the row must not
  present the `(36 symbols)` attempt count as a success count.
- The row should link to the canonical report for the per-symbol ledger
  (`symbolEvaluations`: which symbols are `thesis_rejected` and why, which
  are `filtered`) — the detail lives in the body already; the ledger only
  needs to point at it, not duplicate it. The per-symbol technicals /
  catalysts values themselves live only in the enrich artifact (§2.1) and
  belong to the stage-output viewer (#6378), not the ledger row.

**Derivation rule (reuse-first):** the null/ok counts are NOT stored
anywhere today (§2.7) — they must be computed at read time by iterating
the persisted enrich artifact's `bySymbol`, which the orchestrator-side
read already has access to (the same artifact `readStageOutputStatus`
reads). No new write, no schema change, no new store. The descriptor
`"(36 symbols)"` must be presented as an attempt count, never as a
success count — the synthesis must say "attempted 36" and give the split.

**Dependency — the shared ledger read-path fix, decided in the feed step:**
the feed RCA's fix direction is to extend #6369 (route research job ids
to the orchestrator-side stage read, project the descriptor into
`detail`). This spec assumes that lands as specified. If it lands
differently, this spec changes as follows:

- If the routing lands via the **D1 mirror** (#6388) instead of the DO
  read: the enrich detail **degrades to the descriptor alone**. The D1
  stage-event mirror carries only terminal rows (status, duration,
  `result_ref`) — not artifacts — so the `bySymbol` iteration is
  impossible and the null/ok split, the AAPL reason, and the
  filtered-before-thesis count cannot be derived. The row would read
  `Enrich — 36 symbols attempted` with no split, and the spec's evidence
  object collapses to `{ symbolsAttempted: 36 }`. That is a strictly
  worse outcome and should be recorded as a known limitation of a
  D1-routed fix, not presented as the full story.
- If the feed step instead decides to **stamp counts at write time**
  (e.g. the enrich output gains a summary object): the ledger spec
  changes to read the stamped summary instead of deriving from
  `bySymbol`, and the evidence object reads the stamped fields. The
  detail text is unchanged. Stamping is the hardening follow-up, not the
  minimal fix — the artifact already carries everything the read needs.

**Venue naming:** same rule as feed (feed RCA §3.2) — the report does not
name the venue for this run, so the read-time detail must resolve the same
default the provider used (`config/vocabulary.json` defaults via the
existing resolver) and label it "(default)" — never present a re-derived
default as a recorded selection.

## 4. Fix direction

- **Owner: extend #6369 alongside the feed fix** (same PR if the feed fix
  has not landed, otherwise a follow-on change under #6369) — do not file
  a new issue. #6369 already owns "ledger shows no stages for a run the
  OODA page shows six completed stages for" plus, after the feed RCA,
  the descriptor-projection half. The enrich detail synthesis is the same
  read-path work with an enrich-specific projection: it needs the
  orchestrator-side read the feed fix establishes, and it adds one
  projection (derive the null/ok split from the enrich artifact) to the
  projection the feed fix adds (descriptor into detail). A #6355
  follow-up issue would be the wrong home — #6355 fixed the stages
  running; this is the ledger read, which is #6369's subject. A new
  sub-issue would duplicate #6369.
- **Files a fix PR would touch (no code changes now):**
  1. `src/supra/supraflo/core/workflowRuns.ts` — `stagesFromEngineViews`: the
     enrich detail synthesis (derive `technicalsOk/Null` and
     `catalystsCovered/Null` by iterating the enrich artifact's
     `bySymbol`; compose the detail string per §3.2; the AAPL-style
     thesis reason comes from the report body's `symbolEvaluations`,
     not from the artifact). This is in addition to the feed fix's
     descriptor-into-detail projection in the same function.
  2. `src/agents/routes/workflowRuns.ts` — no enrich-specific change:
     the feed fix's routing of research engine-job ids to the
     orchestrator-side stage read covers enrich identically (same
     read, same stores). If the feed fix has not landed, this file is
     touched once for both stages.
  3. Possibly `src/workflows/researchScreenEngine.ts` —
     `readResearchStages`: expose an enrich summary (the null/ok counts)
     on the stage row so the ledger projection does not re-read the
     artifact itself. Flagged as an option to decide at implementation,
     not a requirement — only if the projection cannot read the artifact
     directly.
  4. Tests: pin the enrich detail synthesis (an artifact with a known
     null/ok mix → the expected detail string and evidence object) and
     the attempt-vs-success distinction (an artifact with all-null
     entries still renders "(36 symbols)" as attempted, with the split
     showing 0 ok) — in the existing workflow-runs / stage-view pin
     suites, per gitops §7.
  5. Explicitly **not** touched by the minimal fix: the enrich pipeline
     itself (no change to what enrich computes — including the
     all-`neutral` catalysts, which are a #6064 design fact, not a
     defect for this fix); `body.stages` synthesis on research bodies
     (refused by design, feed RCA §2.4); the D1 stage-event mirror
     (#6388, separate gap); per-symbol failure reasons (not recorded
     anywhere — recording them is a pipeline change in
     `researchPipeline.ts`/`researchProviders.ts`, a follow-up, not this
     fix); the venue stamping (§3.2 hardening follow-up).
- **Verification for the fix PR:** a live manual OODA-page run, then the
  Workflow Runs ledger dialog for that run shows the enrich row carrying
  duration + the detail with the null/ok split; read-back of the
  artifact's `bySymbol` confirms the counts the detail claims, and
  read-back of the report body's `symbolEvaluations` confirms the
  thesis-rejected reason the detail names. A passing test alone does not
  verify this — live run or it does not count.
- **Follow-ups this RCA does not own:** analyze / generate / deliver /
  evaluate RCAs (same stage-by-stage sequence, in order); #6378
  (stage-output viewer — the per-symbol technicals/catalysts drill-down
  complement); #6370 (outcome/trigger join — why the row reads
  "skipped"); the 9:17 PM ledger lag (cause not established, feed RCA
  §3.1); the all-`neutral` catalysts design fact (catalysts can never
  change a thesis — if that is ever intended to change, it is a #6064 /
  pipeline-design question, not a ledger question).
