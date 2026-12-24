---
type: survey
status: snapshot
domains: [application]
capabilities: [SupraDoc, SupraRes, SupraTik]
issue: null
adr: []
---

# Leg C report — OODA report delivery, timestamps, ledger, and scheduling

**Scope:** read-only survey of the research (OODA / #319) delivery + scheduling path in
`Qunsultant/cfagent`, fresh main tree at `~/workspace/ooda-end-to-end/cfagent-main/`
(fetched 2026-11-23 ~20:51 UTC, not re-fetched). No code edited, nothing pushed.

**First target (user redirection 2026-11-23 15:54 EST): alpaca/paper + nasdaq100.**
Where a failure is broker- or universe-specific, that is noted per finding; the
delivery/scheduling failures themselves stand as surveyed.

**In-flight seams NOT touched** (per brief): `research-agent.ts` tool delegation,
`researchPublish.ts`, `orchestrator.ts` `enforceScheduleBinding`, scheduleMaintenance
repair, `SchedulesPanel` / `ResearchRunsPanel` labels. Each finding states whether
its fix is independent of those seams and names the files the fix would touch.

**Live baseline (from the brief, not re-verified here):** OODA button failed all day
2026-11-23; PR #6297 (model-id fix) merged as main `41ba2abf`; a turn-incomplete fix
is being pushed as a PR under #5109; a blank-broker defaults fix #6301 is being
pushed as a replacement PR.

---

## 1. PDF generation fails: WinAnsi cannot encode "≥" (U++2265)

### Cause chain (verified in the tree)

1. The research PDF renderer uses pdf-lib with the standard WinAnsi-encoded
   Helvetica fonts and passes **raw, unsanitized strings** straight into
   `widthOfTextAtSize` / `drawText`:
   - `src/trading/researchReportPdf.ts:319-321` — `PDFDocument.create()`,
     `embedFont(StandardFonts.Helvetica)` / `HelveticaBold`.
   - `src/trading/researchReportPdf.ts:59-90` — `text()` splits the raw string
     into words, measures with `font.widthOfTextAtSize`, and calls
     `ctx.page.drawText`. No sanitization anywhere in the file.
   - pdf-lib throws on any character outside WinAnsiEncoding when measuring
     or drawing; "≥" (U+2265) is outside WinAnsi, so the first such character
     aborts the whole PDF. The error is deterministic, not flaky.
2. The "≥" itself comes from the chain-provider failure reason, which flows
   verbatim into the report and then into the PDF:
   - `src/services/researchProviders.ts:363` —
     `` `... or LEAPS (≥${rules.leapsExpiryMinDte} DTE) bands.` ``
     (built when the chain source returned expiries but none fell in the
     configured near-term / LEAPS bands).
   - `src/services/researchPipeline.ts:1077` —
     `symbolEvaluation.reason = chain.failureReason ?? ...`, so the "≥"
     string lands in `evaluation.reason` of the `ResearchReport`.
   - `src/trading/researchReportPdf.ts` `renderSymbolEvaluations` —
     `if (evaluation.reason) text(ctx, evaluation.reason, ...)` renders it raw.
3. The sibling renderers already solved this exact problem and the research
   renderer did not get the same treatment:
   - `src/trading/screenerReportPdf.ts:69-84` — `cleanForPdf()` replaces
     Δ/▲/▼/→/←/•/—/–/quotes and then strips everything outside
     `\x20-\x7E\xA0-\xFF` (which is exactly the WinAnsi-safe range); `text()`
     at `:85-87` cleans before measuring.
   - `src/trading/optionsReportPdf.ts:50-64` — identical `cleanForPdf` idiom.
   - `src/trading/researchReportPdf.ts` has **no** `cleanForPdf` and no
     equivalent. `tests/research-report-pdf.test.ts` has no "≥" / sanitization
     coverage either (only a filename-sanitization test at `:120`).
4. The failure is **non-fatal to the run, fatal to the artifact**:
   - `src/services/unifiedReportPipeline.ts:100-101` — `generateReportPdf`
     dispatches type `"research"` to `generateResearchPdf`.
   - `src/services/unifiedReportPipeline.ts:179-239` — `generateReportStage`
     retries via the `#1278` retry policy, then returns
     `{ pdfStatus: "failed", pdfError: "FAILURE_REPORT_PDF_GENERATION: ..." }`.
     Retrying a deterministic encoding error just fails repeatedly.
   - `src/agents/orchestrator/researchPublish.ts:95-126`
     (`generateAndStoreResearchReport`) records `pdfStatus: "failed"` +
     `pdfError`, logs a warning, and **continues** — the canonical row is
     still stored and delivery still proceeds, with no PDF attached.
     (This file is an in-flight seam: read here, not edited.)

### Second latent crash in the same file

`src/trading/researchReportPdf.ts` itself emits a non-WinAnsi character:
the falsification-warnings line renders `` `⚠ ${w}` `` ("⚠" U+26A0 is
outside WinAnsi). Any run with a non-empty `falsificationWarnings` list
crashes the PDF even if no report field contains "≥". The same sanitizer
fix covers both.

### Broker / universe specificity

- **Defect is broker/universe-independent:** any non-WinAnsi character in
  *any* free-text report field (thesis, reasons, gate, `regime.notes`,
  config-snapshot JSON, trigger conditions — several are LLM-generated)
  kills the PDF the same way.
- **The observed trigger is chain-source/universe-dependent:** the "≥"
  string at `researchProviders.ts:363` is built only when the chain source
  returns expiries but none in the configured bands. For the first target
  (alpaca/paper + nasdaq100) the chain source is Alpaca; whether it fires
  depends on Alpaca's returned expiries vs the configured
  `nearExpiryMinDte`/`nearExpiryMaxDte`/`leapsExpiryMinDte` bands for a
  given symbol — so some nasdaq100 symbols can hit it while others do not.
  Fixing only that one string would leave every other "≥"/"≤"/"→"/"⚠"
  source (including LLM text) still able to kill the PDF.

### Correct fix

Add the sibling `cleanForPdf` idiom to the research renderer — sanitize
inside `text()` in `src/trading/researchReportPdf.ts` (same replacements +
the `[^\x20-\x7E\xA0-\xFF]` catch-all, mapping "≥" → ">=" or " ").
Reuse-first note: all three renderers inline their own copy of
`cleanForPdf`; the platform-wide version of this fix is one shared
sanitizer in `src/trading` used by all three, but the minimal correct fix
is local to this file. Embedding a full Unicode TTF font is the heavier
alternative; it is not needed — the siblings prove the replacement
approach is the accepted one. Do **not** fix it by editing the single
`researchProviders.ts:363` string: that whack-a-mole leaves the renderer
exposed to every other non-WinAnsi source.
Add a pin test in `tests/research-report-pdf.test.ts` rendering a report
whose `evaluation.reason` contains "≥" (and a `falsificationWarnings`
entry) and asserting the PDF generates.

### Independence

**Independent of the in-flight seams.** Files the fix touches:
`src/trading/researchReportPdf.ts` (the fix), `tests/research-report-pdf.test.ts`
(the pin). Optionally `src/trading/*` if the sanitizer is shared.
Does not touch `researchPublish.ts` (caller unchanged),
`research-agent.ts`, `orchestrator.ts`, scheduleMaintenance, or any panel.

---

## 2. Screening activity timestamps render "(Invalid Date)"

### Cause (verified in the tree)

A field-name mismatch between the server feed shape and the client view:

- Server: `src/services/screeningActivity.ts` `buildScreeningActivityFeed`
  returns `ScreeningActivityFeedItem[]`, whose timestamp field is **`at`**
  (`src/data/screeningActivityPorts.ts` — `ScreeningActivityFeedItem`
  `{ id, at, kind, summary, source, detail? }`). The three sources all
  populate `at` (activity entries from `entry.createdAt`, re-selections
  from `row.createdAt`, promotions from `r.created_at`).
- Client: `src/client/options/ScreeningActivityPanel.tsx` declares
  `ScreeningActivityEntryView { ..., createdAt: string }` and renders
  `new Date(entry.createdAt).toLocaleString()` with **no NaN guard**.
  The JSON it receives has `at`, not `createdAt`, so `entry.createdAt`
  is `undefined` on every row → `new Date(undefined)` → Invalid Date →
  `toLocaleString()` renders the literal string **"Invalid Date"**.
  The client never references `.at` anywhere.
- The route passes the feed through unchanged:
  `src/agents/routes/screenerResearch.ts:1641-1649`
  (`GET /screening/activity` → `buildScreeningActivityFeed(...)` →
  `Response.json({ count, feed })`).
- The stored values themselves are fine:
  `src/data/doSqliteScreeningActivityAdapter.ts:76` writes
  `input.createdAt ?? new Date().toISOString()`; `:119` reads
  `createdAt: String(r.created_at ?? "")`. The corruption is purely the
  `at` vs `createdAt` rename at the feed boundary.
- The repo already has the established guard pattern the panel should
  have used: `src/client/scheduledOptionsManager/format.ts:85-96`
  `formatAuditTimestamp()` returns `"not recorded"` for a missing /
  unparseable value instead of rendering "Invalid Date" or today's date.

### Broker / universe specificity

None — the feed is the autonomous-screening activity log, independent of
broker/mode/universe. Every row renders "(Invalid Date)", not just some.

### Correct fix

Either (a) server side: add a `createdAt` alias in
`buildScreeningActivityFeed` (`src/services/screeningActivity.ts`) so the
feed matches the client's declared view; or (b) client side: change
`ScreeningActivityEntryView` to read `at` in
`src/client/options/ScreeningActivityPanel.tsx`. Doing both (alias +
client reads `at` with a `formatAuditTimestamp`-style guard) is the
defensive option. Minimum is one side plus the NaN guard.

### Independence

**Independent of the in-flight seams.** Files: `src/services/screeningActivity.ts`
and/or `src/client/options/ScreeningActivityPanel.tsx`. Does not touch
`research-agent.ts`, `researchPublish.ts`, `orchestrator.ts`,
scheduleMaintenance, or `SchedulesPanel` / `ResearchRunsPanel` labels.

---

## 3. Ledger vs OODA panel stage disagreement (run `research:mwt7kazh-3`)

### The two read paths (verified in the tree)

**OODA panel — `GET /api/research/runs/:runId/stages`:**
- Route: `src/agents/routes/screenerResearch.ts:741-757` → `readResearchStages`.
- `src/workflows/researchScreenEngine.ts:450-560` `readResearchStages`:
  reads the live engine checkpoint via `control.getJob(engineJobId)`
  **and then falls back to the persisted stage-event journal**:
  DO SQLite `createDoSqliteJobStageEventStore(sql).listByRun(runId)` plus
  the D1 mirror (`createD1JobStageEventStore(d1).listByRun(runId)`) when
  the DO has nothing (`:505-522`). Stage events are written as stages run,
  so a run that wrote stage events but never settled still shows stages
  here. An unknown run answers the six stages "pending", never invented.
- The panel itself (`src/client/options/ResearchRunsPanel.tsx:119-133`,
  `:163-167`) renders exactly what this read returns.

**Workflow Runs ledger — `GET /api/workflow-runs`:**
- Route: `src/agents/routes/workflowRuns.ts:628` `handleWorkflowRunsRoutes`.
  Engine stages come from **one batch checkpoint-only read**:
  `readPipelineRunStagesFromScheduledAgent` (`:577-583`) →
  ScheduledAgent `getPipelineRunStages` (`src/agents/scheduled-agent.ts:1269-1279`)
  → `control.getJobStages(jobId)` (`src/services/jobPipelineEngine.ts:917`).
  **No stage-event-journal fallback exists on this path.**
- Identity gate: `stagesForRecord` (`workflowRuns.ts:967-971`) attaches a
  checkpoint's stages to a ledger record **only when
  `read.checkpointRunId === record.workflowId`**; a mismatch yields an
  empty stage list, never another run's stages.
- A run with no checkpoint renders "an honest empty stage list"
  (`workflowRuns.ts:896-923` comment).
- Job-row / outcome fallback: `runFromOutcome`
  (`src/supra/supraflo/core/workflowRuns.ts:1760+`) builds stages only from a unified
  canonical record (`body.stages`) or from stage transitions recorded under
  the run's own id; with neither, `stages` is `[]` and `stageCount` 0 —
  "an empty list is the truthful answer, not a fabricated one."

### Why they disagree

The panel and the ledger do not read the same store, and they do not
apply the same fallback:

1. **Checkpoint-only vs checkpoint + journal.** A run that wrote stage
   events (e.g. `analyze` ran for 10,369 ms) but never settled / never
   wrote an engine checkpoint shows stages in the panel (journal fallback)
   and zero stages in the ledger (checkpoint-only read). This matches the
   live observation exactly: manual runs on 2026-11-23 populated stages
   for `research:mwt7kazh-3` in the panel while the ledger showed
   "skipped / no stages recorded".
2. **Checkpoint identity gate.** Even when a checkpoint exists, the ledger
   drops its stages unless `checkpointRunId === record.workflowId`
   (`workflowRuns.ts:967-971`). A run whose engine job checkpointed under
   a different run id than the ledger row's `workflowId` (e.g. the manual
   run's engine job vs the tick's outcome row) loses its stages in the
   ledger only.
3. **Outcome rows carry no stages by design.** See §5: the tick-outcome
   sink's payload has no stage field at all, so any ledger row derived
   from it is stage-less by construction, while the panel reads the
   journal for the same run id.

### Broker / universe specificity

None — this is a read-path divergence in the run ledger, independent of
broker/mode/universe.

### Correct fix

Give the ledger the same stage-event fallback the panel already has, or
make the checkpoint the single truth for unsettled runs — pick one, do not
keep two truths:
- Option A (smaller, matches the panel): in
  `src/agents/routes/workflowRuns.ts` (the `engineStages` build,
  `:896-923`) and/or `readPipelineRunStagesFromScheduledAgent` (`:577`),
  fall back to the DO SQLite / D1 stage-event journal
  (`createDoSqliteJobStageEventStore` / `createD1JobStageEventStore`,
  same as `readResearchStages`) when `getJobStages` returns no stages.
- Option B (structural): have the engine write its checkpoint (one
  terminal row per stage, cf. the `#6028` comment in
  `researchScreenEngine.ts`) when a run's stages terminate, even when
  the run as a whole never settles — so the checkpoint-only ledger read
  sees them. This is the larger change and touches the engine, not just
  the read path.
Either way the `checkpointRunId === workflowId` identity gate
(`workflowRuns.ts:967-971`) must stay; the fix is to supply stages that
pass it, not to relax it.

### Independence

**Independent of the in-flight seams as a code change.** Files:
`src/agents/routes/workflowRuns.ts`, `src/agents/scheduled-agent.ts`
(`getPipelineRunStages`), `src/services/jobPipelineEngine.ts`
(`getJobStages`) — and, for Option B, the engine's checkpoint writer.
Does not touch `research-agent.ts`, `researchPublish.ts`,
`orchestrator.ts`, scheduleMaintenance, or panel labels. Note the
dependency (not a conflict): until the in-flight turn-incomplete fix
lands, manual runs never settle, so the ledger will keep showing
stage-less rows for them even after this fix — the fix makes the ledger
truthful about *unsettled* runs, it does not make runs settle.

---

## 4. Nightly schedule never firing — "Last research: never"

### The schedule as displayed

- Derived (not stored) record: `src/services/unifiedScheduleManagement.ts:814-830`
  `nightlyResearchToRecord` — id `nightly-research`, `state: "active"`,
  `callback: "nightly-research"`, cron from
  `nightlyResearchDispatchCron(config)` =
  `` `0 ${config.scheduleUtcHour} * * 1-5` `` (default 21:00 UTC),
  `src/services/researchScheduleGuard.ts:58-66`.
- "Last research" comes from a ledger join, not from the record:
  `src/agents/routes/schedules.ts:552-571` `readNightlyResearchListItem`
  joins `SqlJobRunRecordStore.latestByJob("nightly-research")`; rendering
  is `src/client/SchedulesPanel.tsx:460-466` `formatLastEvent` (missing /
  unparseable → `"never"`) at `:1136`.
- The ledger row it joins on is written **only after a successful
  firing**: `src/agents/routes/screenerResearch.ts:207-236`
  `recordNightlyResearchLedgerRun` (jobId = `nightly-research`), called
  from the tick handler at `:1122-1135` after the durable last-run marker
  is written. A fired-but-failed run writes no ledger row, so "never"
  is also consistent with "fired and failed every time" — the display
  cannot distinguish the two. The failure *is* observable in the
  tick-outcome sink (§5).

### Why it never fires — the trigger chain is broken in three places

**1. There is no Worker cron for it — by design, and the design's
replacement is the only live path.**
- `wrangler.jsonc:269-276` — the only active cron is `"0 * * * *"`.
  `"*/30 * * * *"` (the tick the nightly run rides) is **commented out**,
  as are `0 3` and `0 4`. The comment at `:262-268` says the three duty
  crons stay commented out and restoring one is an uncomment.
- `src/services/researchScheduleGuard.ts:1-14` states the reason: the
  account is at the Workers Free ceiling of 5 cron triggers (error
  10072), so the dedicated `0 21 * * 1-5` trigger cannot exist and the
  daily run "rides the `*/30` tick".
- `src/services/consolidatedCronEntries.ts:109-129`
  `entryPointForCron`: `"0 * * * *"` → `"watchdog"` only
  (`HEARTBEAT_WATCHDOG_CRON = "0 * * * *"` ,
  `src/config/heartbeatWatchdog.ts:50`). The watchdog entry point
  (`runWatchdogEntryPoint`, `consolidatedCronEntries.ts:617+`) only
  checks / re-arms the SDK alarm and records one ledger row — it
  **never calls `onCron` and never dispatches tick riders**. So the only
  live Worker cron can never fire the research run.

**2. The replacement path is the SDK heartbeat alarm — and it is gated
twice.**
- Alarm: `DEFAULT_HEARTBEAT_INTERVAL_SECONDS = 1800`
  (`src/config/heartbeatWatchdog.ts:64`), armed on ScheduledAgent start
  (`src/agents/scheduled-agent.ts:1097-1110`) and re-armed by the hourly
  watchdog. Alarm ticks run `runAlarmTickWork`
  (`scheduled-agent.ts:2798+`) → `dispatchTickRiders`
  (`src/services/tickRiders.ts:97-111`) → `POST
  https://agent.internal/research/scheduled-tick`.
- Gate A — provisioning (`#2331` slice 2): the alarm tick requires a
  configured `SERVICE_USER_LOGIN` **and** a live platform-tier member
  binding (`scheduled-agent.ts:1915-1939`); otherwise the riders are
  skipped. The Worker-side equivalent (`src/server/routes/queue.ts:326-333`)
  states the consequence plainly: "after this deploys, scheduled goals
  pause until a platform admin provisions the platform tier via POST
  /api/admin/service-user/provision **(nothing is provisioned today)**."
  If the service user is unprovisioned in production, the research POST
  never happens on any path. **This is the most likely proximate cause
  of "never" and needs a live check** (provisioning state is not visible
  from the static tree).
- Gate B — the fire decision inside the tick route:
  `src/agents/routes/screenerResearch.ts:824-849` →
  `shouldFireResearchTick` (`src/services/researchScheduleGuard.ts:95-124`):
  fires exactly once per weekday (Mon–Fri UTC), only on ticks at/after
  `scheduleUtcHour` (default 21:00 UTC), unless the durable marker
  `research_scheduled_last_run` already equals today. Weekend /
  too-early / already-fired all record a `skipped` outcome (§5) and
  return without running.
- The tick route also refuses a missing/empty/`"default"` `x-user-login`
  header (`screenerResearch.ts:818-823`) — satisfied by the rider's
  background headers only when a service user is configured (same Gate A).

**3. Even if the tick fired on 2026-11-23, the run itself was broken
all day.** The manual OODA path failed deterministically with the invalid
model id, and the scheduled path dispatches the same engine run
(`dispatchResearchEngineRun`, `screenerResearch.ts:866+`). A fired tick
would have produced a `failed` tick-outcome row, not a research run —
and no ledger row (see the "only on success" rule above). So "never"
does not by itself prove the tick never fired; the tick-outcome sink
(§5) is the record that distinguishes "never fired" from "fired and
failed".

### What would need to be true for it to fire

1. The SDK heartbeat alarm is armed and firing every 30 min (or the
   `*/30` Worker cron is uncommented in `wrangler.jsonc` — the
   documented restore path).
2. `SERVICE_USER_LOGIN` is configured **and** the service user holds a
   live platform-tier binding (POST `/api/admin/service-user/provision`).
3. A tick lands on a weekday at/after 21:00 UTC with the durable marker
   not already set for that day.
4. The research run itself can start — i.e. the in-flight
   turn-incomplete fix (under #5109) has landed and deployed.

### Broker / universe specificity

None for the firing mechanism — the schedule carries no broker/mode/
universe; those resolve at fire time inside the run. Note the adjacent
in-flight fix: #6301 (blank-broker defaults, alpaca/paper) governs what
broker/mode a fired run resolves to. A fired nightly run today would
resolve its broker through that (in-flight) path.

### Correct fix

Restore a firing trigger **and** verify the two gates live:
- Either uncomment `"*/30 * * * *"` in `wrangler.jsonc:270-276`
  (restores the Worker-cron tick path), or verify the SDK alarm is
  actually armed and ticking in production (the intended path since
  #4234).
- Verify/provision the platform tier for the service user
  (`POST /api/admin/service-user/provision`); without it every tick is
  a recorded skip.
- Separately, make "Last research: never" distinguishable: the
  Schedules row already joins the tick-outcome sink in principle, but
  today it only joins successful ledger rows. (Optional; the ledger
  row for a failed firing would need a writer — see §5.)
- No change to the displayed cron is needed: the displayed
  `0 21 * * 1-5` is derived from the same config the fire decision
  reads (`researchScheduleGuard.ts:58-66`, `#6030`), so display and
  guard cannot disagree.

### Independence

**Independent of the in-flight seams as a code change.** Files:
`wrangler.jsonc` (uncomment), `src/config/heartbeatWatchdog.ts`,
`src/agents/scheduled-agent.ts` (alarm), `src/services/consolidatedCronEntries.ts`
/ `consolidatedScheduling.ts` (routing) — plus the provisioning action,
which is an admin operation, not code. Does not touch
`research-agent.ts`, `researchPublish.ts`, `orchestrator.ts`,
scheduleMaintenance, or panel labels. Dependency (not a conflict):
even with the trigger restored, no successful nightly run is possible
until the in-flight turn-incomplete fix lands.

---

## 5. Outcome-only record — the only research record in the ledger is a 486 ms outcome-only record with 0 stages

### What writes outcome-only records

`recordTickJobOutcome` — `src/agents/routes/screenerResearch.ts:168-196` —
writes one row per tick decision into the **single mas_events sink**
(type `scheduled_job.outcome`) via `recordScheduledJobOutcome`
(`src/observability/scheduledJobOutcomes.ts`):

- Skip (guard decided no-fire): `screenerResearch.ts:831-849`
  (`outcome: "skipped"`, `reason` = `weekend` / `too-early` /
  `already-fired`).
- Ran: `:1137-1145` (`outcome: "ran"`, after the durable marker).
- Failed (handler threw): `:1146-1160` (`outcome: "failed"`,
  `errorCode` only — codes, never messages).

The payload (`scheduledJobOutcomes.ts`, `ScheduledJobOutcomePayload`) is
`{ job, outcome, traceId, errorCode?, reason?, linkage }` — **no runId,
no stages, no duration, no report reference, by design**. The module
docstring states the intent: "a skip is an outcome, not an absence"
so a quiet tick is distinguishable from a lost one; and "observation
must never fail the tick it observes" (writes are best-effort, never
throw).

### When stages are / aren't recorded

- Stages are recorded only by the engine's stage-event journal and (on
  settle) the job checkpoint — see §3. The tick-outcome sink is a
  different store with a different purpose (tick observability), and
  nothing joins an outcome row to a run's stages: the outcome row does
  not even carry the run id.
- The Workflow Runs ledger renders an outcome with no job twin as its
  own run with `stages: []`, `stageCount: 0` (`runFromOutcome`,
  `src/supra/supraflo/core/workflowRuns.ts:1760+`; "an empty list is the truthful
  answer, not a fabricated one"). So an outcome-only research record
  with 0 stages is the *expected* rendering of a tick-outcome row, not
  a rendering bug.
- **Duration caveat (not pinned statically):** the outcome payload has
  no duration field and `runFromOutcome` sets `durationMs: null`, so
  the "486 ms" in the live observation cannot be attributed to a
  mas_events outcome row from the static tree alone. The
  duration-bearing writers in this area are the cron-dispatch ledger
  record (`recordDispatch`, `src/server/routes/queue.ts:376-404`,
  `started`/`finished`) and the job-run record
  (`recordNightlyResearchLedgerRun`, `screenerResearch.ts:207-236` —
  success only). Which of those produced the live 486 ms row needs a
  live read-back against the ledger; it is listed as an open
  verification item below.

### Broker / universe specificity

None — the outcome sink is per-job (`research`), not per-broker or
per-universe.

### Correct fix

There is no bug to fix in the outcome writer; the gap is a **join**
gap, not a write gap. If the team wants tick outcomes to be traceable
to runs and stages, the change is:
- `src/observability/scheduledJobOutcomes.ts` — add `runId` (and,
  for the fired case, the engine job id) to `ScheduledJobOutcomeInput` /
  payload; the tick handler (`screenerResearch.ts`) passes the
  dispatched run's id on the `ran`/`failed` paths (the skip path has
  no run by definition).
- The ledger's outcome projection (`src/supra/supraflo/core/workflowRuns.ts`
  `runFromOutcome` / `src/agents/routes/workflowRuns.ts`) joins the
  outcome row to the job/stage read by that id.
That is a deliberate schema + projection change, not a one-line fix,
and it should be filed as its own issue rather than folded into the
firing fix.

### Independence

**Independent of the in-flight seams.** Files:
`src/observability/scheduledJobOutcomes.ts`,
`src/agents/routes/screenerResearch.ts` (tick handler call sites),
`src/supra/supraflo/core/workflowRuns.ts` / `src/agents/routes/workflowRuns.ts`
(projection). Does not touch `research-agent.ts`, `researchPublish.ts`,
`orchestrator.ts`, scheduleMaintenance, or panel labels.

---

## 6. Other delivery / scheduling failures found in the research path

### 6a. Failed-PDF runs still deliver a report URL — and it silently serves another run's PDF

- `src/agents/orchestrator/researchPublish.ts:552`
  (`deliverResearchReport`) builds
  `` `${APP_BASE_URL}/api/research/report.pdf${pdfKey ? `?key=...` : ""}` ``
  **unconditionally** — even when `pdfKey` is null because PDF generation
  failed (§1). The URL is embedded in the email body and in the
  `research.completed` webhook payload (`researchPublish.ts:600+`,
  `reportUrl` in the webhook body).
- The download route treats a missing key as `"latest"`:
  `src/agents/routes/screenerResearch.ts:493-497` —
  `url.searchParams.get("key") || "latest"` → `getResearchPdfByKey`,
  which maps `"latest"` to `RESEARCH_PDF_LATEST_KEY`
  (`src/agents/research-agent.ts:909-919`).
- Consequence: a recipient of a failed-PDF run's delivery gets a link
  that serves **the most recent successfully generated research PDF —
  a different run's report — with no indication it is not this run's**.
  If no PDF was ever generated, the link 404s ("No research report PDF
  available yet"). Either way the delivered link does not mean what it
  says. (Contrast the screener routes, which only set `reportUrl` when a
  `pdfKey` exists: `src/agents/routes/etradeBrokerScreen.ts:299,418`,
  `src/agents/routes/marketDataResearch.ts:462,548`.)
- **Independence: NOT independent — this fix touches
  `src/agents/orchestrator/researchPublish.ts`, which is an in-flight
  seam.** Do not change it in this leg; coordinate with the in-flight
  #5109 PR (or file it as a follow-up against that PR). The fix itself
  is small: omit `reportUrl` (and the "PDF report:" line) when
  `pdfKey` is null, or include the failure state explicitly.

### 6b. PDF failure is non-fatal by design — the run reports success with a failed artifact

Per §1: `generateReportStage` returns `pdfStatus: "failed"` and the run
continues; `generateAndStoreResearchReport` stores the canonical row and
delivery proceeds (§6a). This is the documented `#1278` per-format
failure-domain contract, not a bug — but it means **a "successful" OODA
run can have no PDF**, and nothing in the run's own status surfaces that
until someone opens the delivery. Worth naming in the run's stage
output (the deliver stage's result descriptor), not changing the
contract. Files if pursued: `src/services/unifiedReportPipeline.ts`,
`src/workflows/researchScreenEngine.ts` (deliver-stage result).
Independent of the in-flight seams.

### 6c. The OODA panel offers no PDF download link

`src/client/options/ResearchRunsPanel.tsx` contains no `pdfKey` /
`reportUrl` reference at all — a run's PDF is not reachable from the
OODA page itself. The only in-client research PDF link found is
`src/client/chat/tabs/ResearchRunDetail.tsx:319`
(`<a className="report-pdf-link" href={props.reportUrl} ...>`).
For the end-to-end directive ("produce a valid research report"), the
report must be retrievable from both entry points (ledger OODA button
and the OODA page), not only from the chat detail view. Files:
`src/client/options/ResearchRunsPanel.tsx` (add the link from the
report's `pdfKey`/`reportUrl`).
**Independence: the panel file is named in the brief's seam list only
for its *labels* — adding a download link is a different change, but
because the file is under active in-flight work, coordinate rather than
landing it inside this leg.** Flagged, not assumed independent.

### 6d. The nightly record cannot be triggered manually from the panel

`src/services/unifiedScheduleManagement.ts:1782-1790` — the
`nightly-research` derived record has no alarm, so panel trigger/cancel
verbs are refused with "a derived record with no alarm". The only
manual entry points are the OODA button (manual run route) and the
tick. Not a bug per se, but it means there is no "run the nightly job
now" path for verification — verification must use the manual run route.
Independent: no fix proposed (behavioral note only).

### Not in this leg (noted, not surveyed)

- Hourly Options Market Screen runs failing on missing Alpaca/Public.com
  credentials, the Alpaca snapshots HTTP 400 options-chain failure, and
  the payment-ledger DO CPU resource-cap alert: all outside the research
  delivery/scheduling path. The blank-broker schedule defect behind the
  options failures is the in-flight #6301 fix.
- The manual OODA run's turn-incomplete failure itself is the in-flight
  #5109 PR's seam (`research-agent.ts` tool delegation) and is not
  re-diagnosed here.

---

## Gap list (open items)

1. **#1 live verification:** confirm the "≥" crash reproduces from the
   live failing report (which field carried the "≥" — the LEAPS-band
   reason at `researchProviders.ts:363` is the prime suspect, but an
   LLM-generated thesis/reason is equally possible). Add the
   `tests/research-report-pdf.test.ts` pin with a "≥"-bearing fixture.
2. **#2 fix side:** decide server alias vs client `at` read (or both);
   apply the `formatAuditTimestamp` guard pattern in the panel.
3. **#3 fix shape:** decide Option A (ledger reads the stage-event
   journal fallback) vs Option B (engine checkpoints unsettled runs).
   Either way, keep the `checkpointRunId === workflowId` gate.
4. **#4 live verification (highest priority):** check in production
   whether (a) the SDK heartbeat alarm is armed and ticking every
   30 min, and (b) the service user is provisioned for the platform
   tier (`POST /api/admin/service-user/provision`). If either is false,
   the nightly run cannot fire regardless of code. Then restore a
   firing trigger (uncomment `*/30` in `wrangler.jsonc` or confirm the
   alarm path) and watch for a `ran` tick-outcome row.
5. **#4 display gap:** "Last research: never" cannot distinguish
   "tick never fired" from "fired and failed" — a failed firing writes
   no ledger row (`recordNightlyResearchLedgerRun` is success-only).
   Decide whether failed firings should write a ledger row.
6. **#5 attribution:** the live "486 ms" duration could not be pinned
   to a writer from the static tree (the outcome sink carries no
   duration). Read the live ledger row back and name its writer
   (`recordDispatch` cron-dispatch row vs job-run record vs other).
7. **#5 join gap:** file the outcome→run join (add `runId`/engine job
   id to the tick-outcome payload + ledger projection) as its own issue.
8. **#6a coordination:** the keyless-`reportUrl` fix touches
   `researchPublish.ts` — an in-flight seam. Coordinate with the #5109
   PR owner; do not land it from this leg unilaterally.
9. **#6c coordination:** the OODA page has no PDF download link; adding
   one touches `ResearchRunsPanel.tsx`, which is under in-flight work —
   coordinate.
10. **End-to-end verification owed (both entry points, in this order):
    the OODA page URL first (`?tab=options-screener&view=ooda`), then the
    run-ledger OODA button.** Once the in-flight turn-incomplete fix
    lands, verify from the live UI that a manual OODA run completes with
    stages, a stored canonical report, a generated PDF (alpaca/paper +
    nasdaq100 first), and a delivery whose link serves that run's PDF —
    then generalize to all universes. No live-browser verification was
    possible from this subagent.
