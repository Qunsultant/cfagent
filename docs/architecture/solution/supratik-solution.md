# SupraTik solution — scheduling

Solution architecture for SupraTik: how scheduling conforms to the
enterprise architecture and the agentic/platform domain architectures.
Scheduling is a capability solution concern, not an architectural
domain; the former `docs/architecture/solution/` folder is
consolidated here (taxonomy migration, #8051). 
## 3121 S0 inventory (consolidated verbatim)

# #3121 Slice S0 — Scheduling feature inventory + target design + parity harness

**Status as of promotion (2026-12-11):** historical S0 inventory. The
consolidation slices S1–S6 have merged; #3121 remains open for deploy
verification, live proof (a signed-in ledger showing a cron-dispatch row)
and the completion report. Open items are owned, not dangling: the filed
sub-issues named in §9 (including #3312 live proof, #3314, #3361,
#3640–#3645 unbuilt per owner direction, #3652, #4110), Phase 2 goal-store
unification (#3123) and the Phase 3 chat scheduler surface (#3122). This
file is the single source: it carries the S6 final-parity amendment (§9.7)
and the later amendments recorded below, which govern where they differ
from the 2026-12-11 status above (for example #3314, #3361 and #4110 have
since landed — see §9). The duplicate survey copies
(`supratik-3121-s0-inventory.md`, `supratik-3121-s0-inventory-p2.md`) were
archived path-mirrored under `archive/docs/architecture/survey/` on
2026-12-23 (documentation folder-by-folder consolidation, #8051); this
status header is the unique content reconciled from them.

- **Program:** Qunsultant/cfagent#3121 — consolidate scheduled implementations and
  schedule surfaces into one scheduler and one surface family, losslessly.
- **Slice:** S0 only — inventory + target design + parity-test harness.
  No migration, no behavior change, no file deletions.
- **Verified against:** fresh `main` at `3c352390`
  (`docs(3241): free vs paid screen entitlements definition`), 2026-11-05.
- **Baseline compared against:** the 2026-11-04 verification behind the #3121
  body and comment 6628479442, and the #2366 seed inventory (main `f61128c`,
  2026-10-29).
- **Parity harness:** `tests/schedule-3121-s0-parity.test.ts` — every inventory
  item below carries a test id (`S0-Pxx`). A feature not on this inventory is
  a defect in the inventory, not permission to drop it.
- **Related:** #2366 (this program consolidates into #2366's target: one
  scheduler + one run ledger; S0 inventory shared, no duplicate work),
  #2299 (Back to Basics convergence), #1972 (workflows are execution, not
  scheduling), #2461 (ET-aware timing rides the consolidated scheduler after
  parity), #2489 (wipe/recreation), #2457 (cross-tenant rules), #3264 (the
  null-trigger run-ledger gap this program closes).
- **S1 amendment (Slice S1, #3121):** O4 decided below (§4, "O4 decision
  (S1)": `trigger` sits ALONGSIDE `triggeredBy`, it does not supersede
  it); O1 located (§7: the hung-timeout mechanism is the Agents SDK's
  `cf_agents_jobs.hung_timeout_seconds`, SDK default 30s — the #2366
  seed claim stands, corrected to SDK 0.32.0); O2 enumerated + wired
  (§7: the four `schedule.goal.*` lifecycle audit events). O3 resolved
  in S3 (§7: per-tick budget accounting matches `onCron` exactly). The §4 ledger columns are implemented in S1 on the
  `job_run_records` shape (extended, not rewritten); `mas_async_jobs`
  gains no columns in S1 — follow-up minting stamps linkage into the
  job payload/result instead, and the workflow-run record's existing
  trigger evidence is untouched. `mas_opportunity_scans` likewise
  gains no columns in S1; joining its rows to the ledger is filed as
  sub-issue #3314 (B-L-03). Reconciliation to the owner "one of
  everything" mandate (#3121 comment 6660031391) is in §3 ("S1
  reconciliation"): one engine / one agent / one workflow mapped onto
  the §3 answers, hexagonal + AOP + standards checked — no genuine
  conflict found, so no open owner decision is recorded. Two
  correctness fixes found by the full-suite run ride in S1: the
  goal-audit orchestrator stub is built lazily inside the audit call
  (an eager stub 500d every `/api/schedule/*` route in envs without
  the SEARCH_AGENT binding); duplicate detection compares payloads
  with the top-level `provenance` key removed
  (`src/services/scheduleDedupe.ts`), so S1-created schedules stay
  idempotent under #2071 — provenance is creation metadata, not
  criteria.
- **S2 amendment (Slice S2, #3121):** the §8.3 home is implemented:
  `?tab=schedules` renders the consolidated home directly from the
  shell (`src/client/SchedulesHome.tsx` — list / runs / goals / queue
  views), de-hubbed (the `ETradeTradingHub` schedules branch is gone;
  the route is no longer `retain`). U-02 redirects to the home; U-04
  redirects to `view=goals`; U-05 redirects to `view=runs`; U-06
  redirects to `view=queue` (same platform-admin overview gate,
  `ScheduleQueueView`). U-03 is retired *as a schedules address* but
  NOT redirected: the OptionsHub schedules mode is options-research
  state (one-shot run form #2545, autonomous-runs record #223,
  activity log #1162), not a schedules listing, and in-hub tab clicks
  write the same `?view=` URL a redirect would match — see §8. The
  preview-trade candidate prefill is lost in the de-hub (hub-local
  order state); filed as sub-issue #3361. No file is deleted in S2;
  the two retired admin tabs and the IAAA Queue tab are removed from
  their panels (their mount sites move to the home), not renamed.
- **U-03 amendment (redirect slice, #3121):** the U-03 address now
  redirects to the home (owner decision, #3121 comment 6669207975,
  2026-11-05), reversing S2's keep-as-is. The OptionsHub schedules
  mode is gone (tab, mode, deep link, legacy `?research=schedules`
  surface all removed); its options-research content relocated to
  the Options Runs tab (`?tab=options&view=options-runs`,
  `ResearchRunsPanel`) — lossless + additive (#3121 comment
  6669238775). See §8 U-03.
- **S4 amendment (Slice S4, #3121):** follow-up chains are ledger-stamped onto
  the S1 primitives as the async-job kind (§3 Q(c)):
  `scheduleScreenerFollowups` stays the chain minter; every follow-up row
  and every run record the chain produces carries the §4 linkage. The
  planners already stamped it in S1 (`followupLedgerLinkage`: trigger
  `async-chain`, the run's schedule/workflow ids, the chain-parent main
  job id — S1-P13 still holds at plan time); S4 restamps `asyncJobId` to
  the row's OWN `job_id` at the minter (`submitAsyncJob` — the only place
  that knows the minted id; the parent link rides `parent_job_id`,
  unchanged), stamps the main job's payload linkage through
  `buildLedgerLinkage` (the run's own trigger, never `async-chain` — the
  main job is the chain root, not a chain step), and stamps each completed
  step's result flat (the same four fields as the bridged main job's
  result). Retry resubmits the recorded payload verbatim + `retryOf` and
  restamps only the id; recovery re-arms at the remaining delay and leaves
  the stored payload untouched. `mas_async_jobs` gains no columns (B-L-02
  holds — payload/result stamping). `recordJobOutcome` checked: the
  bridged-run path stamps `trigger`; the sink contract carries `trigger`
  only and no chain path in `executeAsyncJob` calls it, so the chain's
  linkage rides the async-job rows, not the outcome sink. `executeAsyncJob`
  writes no `job_run_records` rows — a chain step's run record IS its
  `mas_async_jobs` row (payload + result). S4 stamps from what the outcome
  ALREADY carries — threading originating ids into the outcome
  landed in #3313 (direct paths; the workflow path is a separate
  [Out-of-Scope] slice under #3313). No file is deleted in S4.
- **S3 amendment (Slice S3, #3121):** goal schedules are migrated onto
  the S1 primitives as the tick-evaluated kind (§3 Q(a)): `onCron`
  evaluates through the S1 re-exported `isDue` / `isValidCron` /
  `zonedDateParts` (one implementation, never reimplemented); the tick
  write site resolves its §4 linkage through `buildLedgerLinkage`
  (schedule id IS the goal id, trigger derives from `triggeredBy`,
  async job id rides the job-creating branches, workflow id null);
  materialized goals carry system provenance (`synthesized-
  materialization`); the lifecycle audit moves into the
  `ScheduledAgent` mutation methods — the one DO-side sink (#3312
  fixed: route, A2A, and mesh-door entry paths all emit through it,
  the route threads the session actor instead of posting); the goals
  view renders provenance per goal and its run history from the one
  consolidated ledger read (`listGoalRuns`, the runs view's read —
  no second read path). Tick semantics preserved verbatim (23h guard,
  `"0 */6 * * *"` never-due quirk, one budget check per goal per
  firing, in-flight claim, governed halt, materialization before
  firing, `pipeline:` in ONE firing, one tick entry per `onCron`
  call). O3 resolved in §7 (per-tick budget accounting matches
  `onCron` exactly — tenant scopes the halt read only, never the
  budget bucket). Lossless+additive (owner directive, #3121 comment
  6669238775): §9 seeds the running capability-coverage map from this
  inventory; two capabilities with no home were found in the S3 comb
  and filed, not dropped — #3393 (direct one-shot synthesized firing
  leaves no ledger row) and #3394 (B-T2-07 named gap: SDK firings of
  internal-only callbacks leave no per-run record). No file is deleted
  in S3; the store stays the DO `goals` key until #3123 unifies it
  (Phase 2).
- **#3393 amendment (Slice #3393, #3121):** the direct one-shot
  firing now records its ledger row — `fireSynthesizedSchedule`
  records a `job_run_records` row (system `scheduled-agent-goal`)
  at every terminal point (success + blocked / budget-rejected /
  failed legs), with the §4 linkage resolved through
  `buildLedgerLinkage` (trigger manual, scheduleId = record id,
  asyncJobId = created job, workflowId null). The §9 row for the
  B-T3-06 direct one-shot firing now reads landed. #3394 (B-T2-07)
  landed — see the #3394 amendment below.
- **#3394 amendment (Slice #3394, #3121):** the B-T2-07 named gap is
  closed as a joinability proof, not a behavior change — the recording
  itself landed in #3788 (`recordScheduleCallbackRun` wrappers on the
  four internal-only callback methods); #3394 proves each firing joins
  to its schedule (SDK firing: scheduleId = schedule id, explicit
  nulls for workflow/async job; no-schedule firing: explicit nulls;
  manual trigger: exactly one row, the wrapper's, never a second
  invocation-level record) with pins 3394-P01–P04. The §9 row for the
  B-T2-07 internal-callback firing records now reads landed. Out of
  scope, filed not dropped — now closed by #4186 (see the #4186
  amendment below): `sendScheduledReminder` had no recording
  wrapper — its SDK firings left no per-run record
  (Qunsultant/cfagent#4186).
- **#4186 amendment (Slice #4186, #3121):** the sixth internal-only
  callback, `sendScheduledReminder` (NLQ-armed, not REST-creatable),
  records the same way — a `recordScheduleCallbackRun` wrapper on
  its orchestrator method, membership in
  `INTERNAL_RECORDED_SCHEDULE_CALLBACKS` (so the trigger route
  treats it as self-recording and manual triggers record exactly
  once, and the watchdog now observes reminder schedules), and
  the 3394 pins extended to it (SDK firing joins schedule to row;
  no-schedule firing records explicit nulls; source pin on the
  wrapper). No change to firing times, cadences, reminder
  behavior, or the S1 ledger shape.
- **#4203 amendment (Slice #4203, #3121):** the direct
  `GET /api/schedule/runs` parallel ledger read is a redirect, not
  a retirement — it is now an alias of the merged read
  `GET /api/ledger/runs` (same handler, same 200 JSON envelope with
  the `partial` flag), so the merged read is literally the one
  ledger read path: exactly one `listJobRuns` call site remains in
  `src/server/routes/trading.ts`, inside the shared
  `readMergedLedgerRuns` helper both routes call. The response-shape
  change is named: before, the KV half only with no `partial` field
  and an unmapped throw on a half failure (this route's instance of
  the G6 gap, Qunsultant/cfagent#3645); after, both halves merged
  newest-first with dedup on jobId+started+operation, and a failed
  half degrades to `partial:true`. No change to the merged read
  itself (extraction only, guarded by the #3124 parity tests); the
  §9 row for the direct path now reads landed.
- **#3313 amendment (Slice #3313, #3121):** the originating
  scheduleId/workflowId are now stamped onto `ScreenerRunOutcome` at
  run producers — the bus events carry them from the service methods
  (`screenerOutcomeFromEvent`), run-result records carry them
  (`screenerOutcomeFromRunResult`), the goal bridge outcome and the
  discovery delivery outcome stamp them, and the auth-preflight
  blocked outcome stamps the trace's scheduleId — so the bridge
  record, the follow-up payloads, and the `job_run_records` row all
  join to the same schedule/workflow/async job through the S1
  linkage resolvers. A run with genuinely no originating schedule
  records explicit nulls (S1 null-handling unchanged). The §9 B-L-02
  row now reads landed. What #3313 does NOT do: the workflow path
  (ScreenerScreenWorkflow / manualOptionsScreen) cannot carry the
  ids — the workflow command carries no scheduleId and the instance
  id is returned only to the starter, unknowable inside the
  workflow — filed as an [Out-of-Scope] sub-issue under #3313
  (Qunsultant/cfagent#4198).
- **#3314 amendment (Slice #3314, #3121):** `mas_opportunity_scans`
  rows now carry the §4 linkage id columns (`schedule_id`,
  `async_job_id`, `workflow_id`, probed ADD COLUMN, the issue #103
  pattern) — the join decision is columns, mirroring
  `job_run_records`' own column names, so a scheduled options run's
  scan row joins its ledger row on `schedule_id` (plus the
  generated_at window) and its originating schedule. The linkage is
  stamped at save time where the caller knows it and backfilled
  after the workflow returns on the scheduled path
  (`updateLedgerLinkage`, the updatePdfKey pattern); a run with no
  schedule records explicit nulls (S1 null-handling unchanged).
  `trigger` still rides `summary_json` (the #3264 fix, unchanged).
  The workflow command is not threaded — that stays #4198's scope.
  The §9 B-L-03 row now reads landed.
- **S6 amendment (Slice S6, #3121 — final parity):** the §9 map is
  proved complete against §1 (§9.7 traces every §1 item plus the §2
  drift items and the §7 open items to a landed slice, a preserved
  capability, a filed open sub-issue, Phase 2/3, or an explicit
  out-of-scope owner). Two stale
  §9 rows are corrected against current main: U-07 (the Queues tab
  `?tab=queues` is the T4 surface with S4 linkage landed — S4 never
  moved the tab, the "until S4" phrasing is retired; the admin queue
  is `?tab=schedules&view=queue`, S2) and U-08 (the workflow-runs
  deep link `?run=` #2777/#3163 and the stamped `schedule_id`
  schedule column #3810 are landed; the #3264 read-path gap's
  remainder is mas_opportunity_scans joinability, #3314 — landed). One
  §9 row S2 filed but never mapped is added: #3361 (preview-trade
  candidate prefill lost in the de-hub). One new finding from the S6
  comb is filed, not built: #4110 (the retired Platform Admin
  scheduled-goals/jobs render blocks are unreachable but still
  present — S2 removed them from the tab list only). The S5 decision
  9 follow-up lands: `worker-cron` is admitted into the S1 ledger
  builder's `SYSTEMS` allowlist now that #3650 has landed
  (Qunsultant/cfagent#3723); the S5 restamp in
  `buildCronDispatchRecord` is retained as-is. **Retired-module
  determination: ZERO renames.** Every S0 old-home module still has
  a live production importer (consumer analysis on main `7c461e5`,
  pinned in `tests/schedule-3121-s6-parity.test.ts` S6-P07); S1–S5
  migrated behavior in place, so the consolidated path IS those
  modules plus the two new consolidated modules — no module's
  capability has fully moved off it, and no retirement is invented.
  The deprecation ledger therefore gains no #3121 entry in S6. No
  file is deleted in S6; no firing time, cron expression, or payload
  changes. #3121 itself stays open: deploy verification, live proof,
  and the §15 completion report are still owed after S6 merges.
- **#3310 amendment (Slice #3310, #3121):** one workflow stage can
  now be scheduled on its own — a fifth unified-store kind
  (`workflow-stage`, record id = alarm id, the #3123 screen
  precedent) whose firing is the internal-only callback
  `runWorkflowStage` (recorded via the #2964/#3788 wrapper, never
  agent-creatable): SDK alarm → OrchestratorAgent host method →
  ScheduledAgent door `runPipelineStage` → `runJob` scoped to the
  stage, with the dispatching schedule id threaded through the
  engine and stamped on the terminal record (`run_schedule_id`,
  probed ADD COLUMN — the DO migration framework cannot express a
  conditional ADD COLUMN, so the column rides `ensureSchema` in
  both modes; D1 keeps versioned v59) alongside `workflowId` (the
  pipeline run id) and explicit-null `asyncJobId`. Creation is one
  route (`POST /api/schedules/workflow-stages`) plus the #3122
  capability (`workflow-stage` kind, PDP + approval gate +
  provenance + ledger) plus the `schedule.*` A2A ops (optional
  `kind` arg, no new ops); pause/resume/trigger/delete/update flow
  through the existing `/:id/*` routes, and the Schedules home
  lists stage-schedules (workflow + stage named). The config-declared
  node schedules keep firing through the Think declarations
  (unchanged); their runs now stamp the Think task id as
  `scheduleId`. What #3310 does NOT do: no create form on the home
  (#2329 — creation is API + agent channels), no unification of
  Think declarations into the unified store, no whole-workflow
  schedules in the unified store, no stage-scheduling for a
  workflow with no stage registry, no NLQ planner support for
  stage-schedules — each filed as an [Out-of-Scope] sub-issue under
  #3310 (Qunsultant/cfagent#4229, #4230, #4231, #4232, #4233). The §9 rows (§9.2 surfaces, §9.4 firing, §9.5 ledger) now
  read landed; #3310 itself stays open until live proof.

- **#4237 amendment (Slice #4237, #3121):** the TickerAgent
  pushTicks live feed is now a record in the single schedule — a
  sixth unified-store kind (`ticker-push`, record id = the kind,
  the SDK alarm id riding as `alarmId`, the #3123 screen
  precedent) that is RECORD-ONLY: one record, updated in place
  with intervalSeconds + lastPushAt + armed, and NO per-push ledger
  rows (a 5s feed would flood `job_run_records`, cap 100/job, for
  a feed with no per-push outcome). The record lives in the
  TickerAgent's own store (ADR 0029 D-0) and the Schedules home
  list reads it by typed RPC (`actorGateway.stub`, the
  `budgetCheck`/`getPdfByKey` precedent), best-effort — an
  unreachable ticker omits the row, never breaks the list. The
  home shows interval + last push + health (Healthy / Idle /
  Missed push, derived server-side from lastPushAt vs interval x
  `TICKER_PUSH_STALE_AFTER_INTERVALS`, default 2); a stopped push
  is visible as a missed run, an idle feed (no listeners) as Idle,
  never as missed. Pause/resume/trigger/delete/update are refused
  with coded 400s — the feed is listener-driven and its alarm
  lives on the TickerAgent, not the OrchestratorAgent. #4237
  itself stays open until live proof.

## 1. Re-verified inventory (fresh main)

Counting rule (unchanged): a *type* is a distinct mechanism, not each
schedule instance.

### 1.1 Implementation types (4 — confirmed, no new type, none removed)

| # | Type | Home | Timing / dispatch |
|---|------|------|-------------------|
| T1 | Worker cron triggers (3) | `wrangler.jsonc` `triggers.crons`, dispatched by `src/server.ts` `scheduled()` | `0 3 * * *` token renewal; `*/30 * * * *` ScheduledAgent tick + piggyback dispatches; `0 4 * * *` retention |
| T2 | Agent SDK alarm schedules | `src/agents/routes/schedules.ts` (`/api/schedules`, DO alarm rows) | 4 timing forms: cron, interval (`scheduleEvery`), one-shot at a date, delay |
| T3 | Tick-polled goal schedules | `src/agents/scheduled-agent.ts` (`ScheduledAgent.onCron`, `isDue`) | `*/30` tick arrives via Worker cron as RPC `onCron()`; never via the SDK scheduler — the class registers no schedule callbacks |
| T4 | Async-job follow-up chains | `src/agents/orchestrator/asyncJobs.ts` `scheduleScreenerFollowups` → `mas_async_jobs` rows | Outcome-chained delivery work; no alarms involved |

Instances, not types (they ride the above): TickerAgent `pushTicks`
(`src/agents/ticker-agent.ts`, `TICKER_PUSH_CALLBACK = "pushTicks"`,
a T2 `scheduleEvery` instance) and the stale sweep
(`src/agents/orchestrator.ts`, `STALE_SWEEP_INTERVAL_SECONDS = 6h`,
`scheduleEvery(..., "sweepStaleLedgerTasks", ...)` — a T2 instance).
Cloudflare Workflows (`src/workflows/`) are the execution layer scheduled
work can run through, not a scheduler.

### 1.2 The `*/30` tick fan-out (T1 detail — see §2 drift item D1)

One tick dispatches, in order: the ScheduledAgent `onCron()` RPC, then six
piggyback dispatches — seven dispatches in total — all unconditional from `scheduled()` — fire/no-fire is
decided inside each route/job by its own durable guard:

| Dispatch | Route / job | Guard (decides fire/no-fire) |
|----------|-------------|------------------------------|
| ScheduledAgent tick | `SCHEDULED_AGENT` stub `onCron()` | `isDue` per goal + budget + in-flight claim (T3) |
| Research | `POST /research/scheduled-tick` (#354) | `src/services/researchScheduleGuard.ts`: weekday Mon–Fri, ≥ 21:00 UTC, not already fired today (`mas_settings` key `research_scheduled_last_run`) |
| Reflection | `POST /reflection/run` (#705) | Sunday + not already fired this week (durable guard in `mas_settings`) |
| Adaptation | `POST /adaptation/weights/run` (#754) | ISO-week guard + adaptation kill switch in `mas_settings` |
| Corpus sync | `POST /knowledge/corpus-sync` (#1169 S4-4) | Weekly guard + durable marker in `mas_settings` |
| Reports-index backfill | `POST /trading/reports/index-backfill-sweep` (#3527 S4) | Weekly guard + durable marker (`reports_index_backfill_last_run` in `mas_settings`) in its own route |
| Digest pass | `POST /payments/agentic/commercial/lifecycle/digest/run-due` (#2659) | Once per UTC day (durable marker in `agent_digest_pass_days`) |

Per-tick trace (#2037): one trace per tick; research/reflection/adaptation/
corpus-sync/reports-index-backfill dispatches each carry a child span and
a failure observer that records a `scheduled_job.outcome` row in
`mas_events` (`src/observability/scheduledJobOutcomes.ts`,
`SCHEDULED_JOB_OUTCOME_TYPE = "scheduled_job.outcome"`, outcomes
`ran | skipped | failed`) and alerts on streak threshold. CORRECTION
(S5, 2026-11-07): the pre-S5 text said corpus sync rode the tick with
no failure observer — it IS observed, as is the reports-index-backfill
sweep, which #3527 S4 added as its own dispatch and this table omitted
until S5. The digest pass rides the same tick with no failure observer
— its outcome is visible only in its own route.

Identity gate (#2331 slice 2, fail-closed): the `*/30` tick and the `0 4`
retention dispatch run only while a service user is configured
(`SERVICE_USER_LOGIN`) AND provisioned for the platform tier; otherwise
`scheduled()` logs and returns, and scheduled goals pause. The `0 3`
token-renewal pass asserts no identity (it enumerates every stored token)
and runs either way.

### 1.3 Surfaces (4 over 2 backends — confirmed)

| # | Surface | Backend | Capabilities (all verified on fresh main) |
|---|---------|---------|-------------------------------------------|
| S1 | `SchedulesPanel` (`src/client/SchedulesPanel.tsx`) | `GET /api/schedules`, `POST /api/schedules/:id/trigger`, `POST /api/schedules/:id/pause|resume`, `PUT /api/schedules/:id`, `GET /api/schedules/:id` (detail), `DELETE /api/schedules/:id` | List (incl. paused items merged back from the paused store), trigger, pause/resume, delete, detail, edit. Creation gated by the `creatableCallbacks` allow-list |
| S2 | `ScheduledOptionsManager` (`src/client/ScheduledOptionsManager.tsx` + `scheduledOptionsManager/`) | Same `/api/schedules` backend as S1 | Own form; `POST /api/schedules/create`; `POST /api/schedules/cancel`; pause/resume/detail as S1; system-job triggers `trigger-screen`, `trigger-options-analysis`, `trigger-discovery` (`TRIGGER_ROUTES` in `scheduledOptionsManager/systemJobs.ts`); audit read (`GET /api/audit?limit=40`) |
| S3 | `ScheduledGoalsPanel` (`src/client/ScheduledGoalsPanel.tsx` via `src/client/scheduleApi.ts`) | Separate API family: `GET /api/schedule/goals`, `POST /api/schedule/goals` (add), `POST /api/schedule/goals/:id/enabled`, `POST /api/schedule/goals/:id/trigger`, `DELETE /api/schedule/goals/:id`, `GET /api/schedule/ticks`, `GET /api/schedule/operations`, + the #1922 SessionStore resource-goals preset | List goals, tick history, add-goal form, enable toggle, manual trigger, remove, preset add |
| S4 | Admin Queue tab (`AdminQueueWipePanel`, `src/client/AdminQueueWipePanel.tsx`) | `GET /api/schedules` (dump), `POST /api/schedules/cancel-all`, `POST /api/maintenance/clear-table`, `POST /api/maintenance/kv-wipe`, `GET /api/maintenance/events-export`, `POST /api/clear`, `POST /api/schedules/create` (Track 1 recreation) | Management, not creation: dump, cancel-all, clear-table, KV wipe, events export, purge, Track 1 recreate. No behavior change in this program (#2489 owns wipe/recreation) |

Read-only run history (`JobsPanel`, Autopilot, `WorkflowRunsPanel`) shows
outcomes, not schedules, and is out of scope except that it must keep
reading the consolidated ledger. The unified Jobs surface
(`src/services/scheduleSystems.ts` `UNIFIED_JOBS_UI`, #2964) already merges
the *management surface* (goals + orchestrator schedules + worker crons
read-only) while the stores stay separate — S0 builds on that description,
it does not re-inventory it.

### 1.4 Behavior inventory (every behavior, traced to a parity test)

**T2 — SDK alarm schedules (`/api/schedules`).**

- B-T2-01 — Four timing forms resolve: cron → `ctx.schedule(cron, …,
  { idempotent: true })`; interval → `ctx.scheduleEvery(intervalSeconds,
  …)`; one-shot date → `ctx.schedule(new Date(…), …)`; delay →
  `ctx.schedule(delayInSeconds, …)`. List filters `?type=cron|interval|
  delayed|scheduled`. [S0-P02]
- B-T2-02 — Creatable callbacks are allow-listed: exactly
  `autonomousOptionsAnalysis`, `autonomousMarketScreen`,
  `autonomousStrategyDiscovery`, `autonomousGoalScreen`
  (`CREATABLE_SCHEDULE_CALLBACKS`, `src/agents/orchestrator/
  scheduleCallbacks.ts`); anything else is rejected by
  `POST /api/schedules/create`. [S0-P03]
- B-T2-03 — Idempotent creates: cron creates pass `{ idempotent: true }`;
  `POST /api/schedules/create` suppresses exact duplicates
  (`findDuplicateSchedule`: same callback + canonical payload + cadence)
  and audits `schedule.duplicate_suppressed` instead of minting a second
  row. [S0-P04]
- B-T2-04 — Pause/resume/trigger/delete/detail/update: pause is a
  record state in the unified store
  (`src/services/unifiedScheduleManagement.ts`,
  `src/data/unifiedSchedulePorts.ts` — issue #3121 Phase 2, #3123);
  resume re-arms the SAME record id (no copy-and-recreate identity
  churn); trigger manually dispatches the schedule's own callback;
  delete removes the record; update re-arms or updates in place.
  List merges paused records back, flagged `paused`. [S0-P05]
- B-T2-05 — System-job trigger routes (no schedule row needed):
  `trigger-screen`, `trigger-renew`, `trigger-options-analysis`,
  `trigger-retention` (#255), `trigger-iv-collection` (#15),
  `trigger-discovery` (#126). [S0-P06]
- B-T2-06 — Per-schedule audit events (via the `ctx.audit` funnel):
  `schedule.created`, `schedule.cancelled`, `schedules.cancelled.all`,
  `schedule.paused`, `schedule.resumed`, `schedule.triggered`,
  `schedule.updated`, `schedule.duplicate_suppressed`. [S0-P07]
- B-T2-07 — Per-run records (#2964): every firing of the four creatable
  callbacks (SDK or manual) is recorded by
  `src/agents/orchestrator/scheduleCallbackRunRecords.ts`
  (`recordScheduleCallbackRun`) into `job_run_records` with the outcome
  the callback itself reports (success/failure/skipped); a throwing
  delegate records failure and the throw still propagates; recording
  never breaks the callback. Since #3788 the four internal-only
  callbacks (`executeAsyncJob`, `expireStaleOrderDraft`,
  `collectIvHistory`, `autoRenewETradeTokens`) record the same way, via
  `recordScheduleCallbackRun` wrappers on the orchestrator methods
  (the trigger route treats them as self-recording and does not add a
  second invocation-level record); #3394 proves the joinability (an
  SDK firing joins its schedule to its row; a firing with no
  originating schedule records explicit nulls), and #4186 extends
  the same recording to the sixth internal-only callback,
  `sendScheduledReminder` (NLQ-armed). Manual triggers of
  other non-creatable callbacks via the generic trigger route are
  recorded invocation-level. [S0-P08]
- B-T2-08 — Baseline reconciliation on agent start:
  `removeUnownedBaselineSchedules` removes baselines not owned by the
  instance. [S0-P09]

**T3 — Tick-polled goal schedules.**

- B-T3-01 — Tick evaluation: each `*/30` tick iterates every stored goal;
  disabled goals are skipped unless forced; `isDue(goal.cron,
  goal.lastRun, now, goal.timeZone)` gates firing. Disabled or not-due
  goals leave no per-run record — no run happened. [S0-P10]
- B-T3-02 — `isDue` semantics (`src/schedule.ts`): UTC mode is the
  historical minimal parser (`"minute hour * * *"`, day fields ignored)
  with a 23-hour anti-double-fire guard; timezone mode matches wall-clock
  parts in the goal's IANA zone with lists/ranges/steps/weekdays;
  `isDue` never throws (unparseable cron or unknown zone → `false`).
  Preserved quirk (pin, do not fix): `"0 */6 * * *"` (opportunity-hunt)
  maps the hour through `Number()` to `NaN` and is therefore NEVER due
  in UTC mode. [S0-P11]
- B-T3-03 — Budget gate: every due goal passes a PaymentsAgent budget
  check (`budgetCents`, bucket `AGENTIC_SPEND_AGENT_ID`, #2327) exactly
  once per firing; a rejection records a `skipped` run with the reason
  and creates no job. [S0-P12]
- B-T3-04 — In-flight firing guard (#2840): a second submission while a
  firing runs is answered "already in flight" with the first run's id,
  never a duplicate firing; the claim goes stale after
  `GOAL_FIRING_STALE_MS` (30 min, `src/services/goalFiringClaims.ts`).
  [S0-P13]
- B-T3-05 — Pipeline goals (#1224): a goal whose operation names a
  `pipeline:` runs ordered stages back-to-back in ONE firing, under the
  single budget check; unknown pipeline ids fail closed (goal stays due,
  no job). Manual `triggerGoal` runs the same branch as a cron firing.
  [S0-P14]
- B-T3-06 — Synthesized schedules must materialize first and fire via
  `onCron` (`materializeSynthesizedSchedule`); direct firing is refused.
  [S0-P15]
- B-T3-07 — Goal store: the unified `unified_schedules` table
  (kind=goal) in the ScheduledAgent DO (issue #3121 Phase 2, #3123);
  seeded from `DEFAULT_SCHEDULES` (`src/schedule.ts`) only when the
  store is empty. The legacy `goals` KV key is read once for a
  one-way import (store wins on conflict) and never written again.
  The 8 shipped goal ids are `daily-qa-sweep`, `opportunity-hunt`,
  `daily-social-post`, `resource-daily-rollup`, `resource-cap-alert`,
  `resource-dashboard-comparison`, `index-refresh-wikipedia`,
  `index-refresh-holdings`. `daily-social-post` (#1077 Phase 5b) ships
  DISABLED (`enabled: false`, cron `0 9 * * 1-5`, `America/New_York`,
  `social.publish` via the social goal executor, not an Orchestrator
  job). [S0-P16]
- B-T3-08 — Per-run records (#2964): every goal firing that reaches a
  terminal point records a `job_run_records` row (system
  `scheduled-agent-goal`, `triggeredBy` `scheduled | manual`,
  three-valued outcome, skip reason in `detail`, error text on failure).
  [S0-P08]

**T1 — Worker cron duties.**

- B-T1-01 — Renewal (`0 3 * * *`): `renewAllStoredETradeTokens`
  enumerates every stored token; asserts no identity; runs either way.
  [S0-P17]
- B-T1-02 — Tick (`*/30 * * * *`): the fan-out in §1.2, including the
  #2331 provisioning gate and the #2037 per-tick trace. [S0-P17]
- B-T1-03 — Retention (`0 4 * * *`): dispatches
  `POST /api/schedules/trigger-retention` under the service identity;
  the retention pass enforces the window and records one `mas_events`
  row per run; the audit chain is verified before any prune and a failed
  verification skips the prune, preserving evidence
  (`src/agents/routes/schedules.ts` trigger-retention branch). [S0-P18]
- B-T1-04 — Piggyback research guard (#354): the daily options-research
  run rides the tick behind `shouldFireResearchTick` — fires exactly
  once per weekday at/after 21:00 UTC; `weekend | too-early |
  already-fired` otherwise; the durable marker is the `mas_settings`
  key `research_scheduled_last_run`. No fifth cron trigger exists: the
  account is at the Workers Free ceiling of 5 triggers per account
  (error 10072) and a fifth entry fails the deploy. [S0-P19]
- B-T1-05 — Retention constants: `MAS_EVENTS_RETENTION_DEFAULT_DAYS =
  365`, `MAS_MEMORY_RETENTION_DEFAULT_DAYS = 365`
  (`src/security/storageRetention.ts`); the UI-advertised memory default
  is 90 days (`STORAGE_RETENTION_DEFAULT_DAYS = 90`); the retention cron
  is pinned as `STORAGE_RETENTION_CRON = "0 4 * * *"`; batch 500, max
  5000 per run. [S0-P18]

**T4 — Async-job follow-up chains.**

- B-T4-01 — `scheduleScreenerFollowups` records the finished run as the
  main async job and bridges it end-to-end (record + notify + report
  chain); `chainReport=false` records + notifies without the report
  chain. [S0-P20]
- B-T4-02 — Chain graph: rows carry `parent_job_id`, `job_kind`,
  `channel`, `stage`, `chain_id`, `not_before` (additive probed columns
  in `mas_async_jobs`, `src/data/doSqliteAsyncJobAdapter.ts`);
  deferred stages re-arm at their remaining delay on recovery
  (`recoverQueuedAsyncJobs` re-schedules via `ctx.schedule` with
  `idempotent: true, retry: { maxAttempts: 1 }`, `LIMIT 100` queued rows
  per pass). [S0-P21]
- B-T4-03 — Retry (#1277 C3): a failed job is resubmitted from its
  recorded payload verbatim; the failed row stays failed; the retry
  carries `retryOf` plus the original stage/chain identity; a second
  retry while an earlier retry is queued/running/completed is refused;
  audited as `async_job.retried`. [S0-P22]
- B-T4-04 — Recovery bounds: 30-day cutoff for stale queued rows
  (`asyncJobs.ts`); 2-hour stale threshold for started rows; stuck
  detection on the read path with a configurable threshold (default
  30 min, `src/config/stuckRunAlert.ts`) and a one-time
  `stuck_alerted_at` stamp; `async_job.stuck_detected` audit. [S0-P21]
- B-T4-05 — Keyless options runs are recorded (#3264 fix, on main):
  a run whose formats all failed still gets a canonical row, history
  row, and job-outcome row via `recordKeylessOptionsServe` — never a
  silent absence. [S0-P23]

**Run-ledger state today (the gap this program closes — see §4).**

- B-L-01 — `job_run_records` (`src/data/jobRunRecordPorts.ts`,
  `JOB_RUN_RECORD_FIELDS` in `scheduleSystems.ts`) carries `system,
  jobId, operation, started, finished, outcome, triggeredBy, error,
  detail, descriptor, artifactRefs`. It carries NO `scheduleId`,
  `asyncJobId`, or `workflowId` column, and `triggeredBy` is only
  `scheduled | manual`. Worker cron triggers never run as jobs and have
  no records. [S0-P24]
- B-L-02 — `mas_async_jobs` carries NO `scheduleId`, `workflowId`, or
  `trigger` column (linkage is `parent_job_id` / `chain_id` /
  `job_kind` / `channel` / `stage` only). [S0-P24]
- B-L-03 — `mas_opportunity_scans` now carries the §4 linkage id
  columns (`schedule_id`, `async_job_id`, `workflow_id`; landed in
  #3314, probed ADD COLUMN) alongside `id, generated_at, mode,
  model_version, user_login, summary_json, result_json`; the
  `trigger` value still lives inside the JSON payloads (#3264 fix,
  unchanged). A scheduled options run's scan row joins its ledger
  row on `schedule_id` (+ the generated_at window) and its
  originating schedule — the #3264 run `5fd079ec` shape is joinable
  now. [S0-P24]
- B-L-04 — Provenance (#2366 item 3) is NOT implemented on any schedule
  path: zero `origin` / `provenance` (user | system, creator identity,
  reason, creation time) on schedule payloads, listings, or dumps.
  [S0-P25]

## 2. Drift vs the 2026-11-04 baseline (honest delta)

The 4 types / 4 surfaces / 2 backends are confirmed unchanged. The
following are additions or corrections to the baseline inventory — each is
a defect in the old inventory, not permission to drop the feature:

- **D1 — The `*/30` tick gained four piggyback dispatches since the
  baseline named only the research run.** Reflection (#705), adaptation
  (#754), corpus sync (#1169 S4-4), and the digest pass (#2659) all ride
  the same tick behind their own durable guards, plus the #2037 per-tick
  trace and `scheduled_job.outcome` rows for research/reflection/
  adaptation. S1–S6 must preserve all five dispatches and their guards.
- **D2 — The ScheduledAgent tick gained guards the baseline did not
  name:** the #2840 in-flight firing claim, synthesized-schedule
  materialization, `pipeline:` goals (#1224), the #1922 resource-goals
  preset, and the #2331 slice-2 provisioning gate (tick + retention
  dispatch skip entirely until the platform tier is provisioned).
- **D3 — The per-run ledger (#2964) landed since the baseline.**
  `job_run_records` + the unified Jobs surface now exist; the baseline
  predates them. Their shape is inventoried in B-L-01, including the
  named gap for internal-only callbacks.
- **D4 — The #3264 keyless-record fix landed** (`recordKeylessOptionsServe`,
  merged as `831bbcb3`): a keyless options run is now recorded instead of
  silently absent. The ledger gap itself (B-L-03) is NOT fixed by it —
  the row still carries no trigger/scheduleId/asyncJobId/workflowId
  at that point; #3314 later adds the three id columns.
- **D5 — `daily-social-post` is a shipped goal instance** (#1077 Phase 5b,
  disabled by default). It is an instance of T3, not a new type.
- **D6 — #2366 seed item LOCATED in S1 (was UNVERIFIED in S0):** the
  seed claimed "SDK default 30s, per-job `hungTimeoutSeconds` option
  (verified in SDK 0.24.0 bundle)". The mechanism is the Agents SDK
  job queue: `DEFAULT_HUNG_TIMEOUT_SECONDS = 30`, per-job
  `hungTimeoutSeconds` on the queue insert into
  `cf_agents_jobs.hung_timeout_seconds`, scheduler-level
  `hungScheduleTimeoutSeconds` default 30 — verified in the installed
  SDK 0.32.0 bundle (see §7 O1). The claim STANDS, corrected to SDK
  0.32.0; cfagent sets no per-job timeout, so all cfagent schedules
  ride the 30s default. Nothing was silently dropped.
- **D7 — Hardcoded defaults are still hardcoded (#2366 item 1, untouched
  by S0).** `STALE_SWEEP_INTERVAL_SECONDS = 6h`, `RESEARCH_SCHEDULED_FIRE_HOUR_UTC = 21`,
  retention 365-day defaults, recovery `LIMIT 100`, 30-day cutoff,
  2-hour stale threshold, stuck threshold default 30 min, and the
  `*/30` / `0 3` / `0 4` cron literals are all literals in code today.
  Externalizing them is #2366 S1 work, fed by this inventory — S0 does
  not move them.

## 3. Target design (answers to the 3 open design questions)

### Q(a) — Tick-polled goal schedules: the consolidated scheduler gains tick semantics

**Answer: tick semantics move INTO the consolidated scheduler; goals do NOT
merge into SDK alarms.**

Evidence (proven, not assumed):

1. Goals deliberately register no SDK callbacks today
   (`src/agents/scheduled-agent.ts` header; `scheduleSystems.ts` Q&A).
   Merging would invent a registration the system was designed without.
2. One tick evaluates ALL goals under shared machinery that has no
   per-alarm equivalent: the single budget check per goal per firing
   (B-T3-03), the in-flight firing claim shared by cron and manual
   firings (B-T3-04), the governed-halt predicate, and one tick entry
   recording the outcome of the whole `onCron` call.
3. `isDue` is tick-evaluation semantics, not alarm semantics: the 23-hour
   anti-double-fire guard and the preserved `"0 */6 * * *"` → never-due
   quirk only make sense when a poller re-checks; an SDK alarm fires
   once at its time and never re-checks.
4. Synthesized schedules must materialize before firing via `onCron`
   (B-T3-06) and `pipeline:` goals run ordered stages in ONE firing
   (B-T3-05) — both are tick-batch properties.
5. Failure isolation differs: a per-goal alarm failure is one callback's
   retry; a tick failure is the whole batch's. Converting would change
   ordering, retry, and audit semantics.

**Design:** the consolidated scheduler has two firing kinds — *alarm*
(SDK `schedule` / `scheduleEvery`, for T2 callbacks) and *tick-evaluated*
(for T3 goals, evaluated by the consolidated tick with `isDue` + budget +
claim + materialization rules preserved verbatim). S3 migrates goal
schedules onto the tick-evaluated kind; the `*/30` Worker tick remains
the tick's wake-up (see Q(b)). Parity: same goals due on the same ticks,
same jobs created, same skip reasons, same per-run records.

### Q(b) — Worker crons: stay as Worker triggers dispatching into the consolidated scheduler

**Answer: the three crons STAY in `wrangler.jsonc` as Worker triggers; each
dispatches into a named consolidated-scheduler entry point. The cron
expressions do not move and do not change.**

Evidence:

1. The Workers Free ceiling (5 triggers/account, error 10072) forbids
   adding cron entries — consolidation cannot proceed trigger-side.
   The `0 21 * * 1-5` research trigger was already refused on exactly
   this ground (#354).
2. The duties are Worker-level fan-out, not single-schedule callbacks:
   the `*/30` tick fans out to seven dispatches (§1.2); renewal
   enumerates tokens across ALL account DOs (a cross-DO sweep no
   single DO's alarm store can express); retention is a cross-DO POST
   into the orchestrator.
3. The crons are the platform wake-up layer: they exist before any DO
   is awake and are deployment configuration (`wrangler.jsonc`), not
   user schedules — creating one is an owner deployment action, not a
   user action (`scheduleSystems.ts`).
4. The #2331 provisioning gate and the #2037 per-tick trace both live in
   the `scheduled()` dispatch layer; moving the crons would have to
   re-home both.

**Design:** S5 gives each cron a named entry point on the consolidated
scheduler — `tick` (`*/30`), `renewTokens` (`0 3`), `retention`
(`0 4`) — and `scheduled()` becomes a thin dispatch (`event.cron` →
entry point) with the gate and trace preserved. Each dispatch writes a
ledger row (see §4; a cron run's `scheduleId` is its cron expression).
Parity: same cron strings, same dispatch order, same guards, same
skip-when-unprovisioned behavior.

**Decision CONFIRMED (Option A, decided 2026-11-07,
Qunsultant/cfagent#3592 comment 6708544001):** the three Worker crons
STAY as Worker triggers — Options B/C (moving crons to Workflow
Schedules) were not chosen, and the #3021 Workflow-Schedule
follow-up stays as-is. S5 builds the named entry points above;
`scheduled()` becomes a thin dispatch and each dispatch writes a
ledger row recording the dispatch (see §4). The S5 move also
CORRECTS §1.2: the tick fans out to SEVEN dispatches, not six —
the reports-index-backfill sweep (`POST
/trading/reports/index-backfill-sweep`, #3527 S4) is its own
dispatch, and corpus-sync AND reports-index-backfill ARE observed
via the #2037 failure observer; only the digest pass is unobserved.

### Q(c) — Follow-up chain: stays an async-job mechanism behind the same ledger

**Answer: the chain STAYS an async-job mechanism; it does NOT become a
scheduler kind. It becomes ledger-visible through the consolidated run
ledger.**

Evidence:

1. Follow-ups are outcome-chained delivery work, not time-based: they
   are minted by a finished run's outcome, with `parent_job_id` /
   `chain_id` graph linkage, `not_before` deferral, and per-stage retry
   (`retryOf`) — none of which are scheduler semantics.
2. Async jobs have a status lifecycle (`queued → running → completed |
   failed`), recovery re-arm at remaining delay, and stuck detection
   (B-T4-02–B-T4-04). SDK alarms have no lifecycle, no retry-of, no
   chain — converting would delete those behaviors.
3. The chain already has its own store (`mas_async_jobs`) with a probed
   additive-column migration pattern; the consolidation need is linkage
   and visibility, not a new execution mechanism.

**Design:** S4 keeps `scheduleScreenerFollowups` as the chain minter and
adds ledger stamping: every follow-up row and every run record it
produces carries `trigger`, `scheduleId` (the originating schedule, when
there is one), `asyncJobId` (its own `job_id`), and `workflowId` (when
the step runs through a workflow). Parity: same chain graph, same
delivery channels, same retry/refusal rules, same recovery behavior.

### S1 reconciliation — one of everything (owner mandate, #3121 comment 6660031391)

**Mandate (binding program law for S1 and every slice after it):** one UX
(the decided `?tab=schedules` home + sub-route scheme), one scheduling
engine (one firing contract for alarm + tick-evaluated kinds), one
scheduling agent (sub-agents only where a sub-task genuinely earns one),
one scheduling workflow (one durable execution path for scheduled work);
hexagonal architecture with no exceptions (the scheduler core must not
use Cloudflare directly — Worker crons, DO alarms, the Agents SDK
scheduler, Cloudflare Workflows, Queues, D1/DO storage sit behind ports,
reached only through adapters); full AOP (externalized config, coded
messages in the outcome catalog, exception handling through the AOP seam,
audit as a cross-cutting concern); standards with no exceptions (SOLID,
GoF, GRASP, 15-factor, TDD with pins in the same PR, no UX drift, no
architecture drift). Reconciliation duty: show how one-engine /
one-agent / one-workflow maps onto the §3 answers above; a genuine
conflict is recorded as an open owner decision and that piece stops — a
deviation without an owner decision is a review finding.

**Mapping — the §3 answers are mechanisms behind adapters; the mandate
is one core behind ports. No genuine conflict exists, so no open owner
decision is recorded and no piece is stopped:**

- **One engine / one firing contract — Q(a), Q(b), Q(c).** Q(a) already
  designs two firing *kinds* under one scheduler (alarm + tick-evaluated),
  not two engines; S1 supplies the contract's shared pieces in
  `src/services/consolidatedScheduling.ts`: one timing classifier
  (`resolveTimingForm` — the four timing forms resolve through it),
  one tick-evaluation semantics (`isDue` / `isValidCron` /
  `zonedDateParts` re-exported verbatim, never reimplemented), one
  ledger (the §4 four columns on every run row), one lifecycle/audit
  vocabulary. Q(b)'s Worker crons are trigger *ports* (adapters)
  dispatching into named scheduler entry points — a wake-up layer, not
  an engine. Q(c)'s follow-up chain is the one durable execution path's
  async-job mechanism, behind the same ledger. Alarm + tick are kinds
  of the one engine, distinguished by kind, never by separate engines.
- **One agent.** `ScheduledAgent` (T3) is the one scheduling agent. S1
  adds no agent and no sub-agent; the goal-audit poster is a function,
  not an agent. S3 migrates goal schedules onto the tick-evaluated kind
  within the same agent.
- **One workflow.** One durable execution path for scheduled work: the
  follow-up chain (async-job) + the ledger. Workflow submissions stamp
  `workflowId` linkage in S1 so a workflow's runs join to their
  schedule; S1 introduces no second workflow.
- **One UX.** Out of S1's scope by the program plan: the home URL is
  decided and the sub-route scheme is the S2 decision to implement
  (see §6 sequencing). S1 touches no UI.
- **Hexagonal.** The S1 core (`consolidatedScheduling.ts` + the ledger
  builder in `src/supra/supraflo/core/jobRunRecords.ts` + the ledger ports in
  `src/data/jobRunRecordPorts.ts`) uses Cloudflare nowhere: its imports
  are app-relative modules only, and the S1 diff adds zero new
  `agents` / Cloudflare imports anywhere under `src/` (pinned by
  S1-P17). Cloudflare surfaces sit behind the existing ports/adapters:
  `SqlJobRunRecordStore` over `SqlStorage`, the goal-audit POST through
  the orchestrator audit route (`POST /api/audit/event`, the same
  `mas_events` sink the T2 events use), SDK schedule objects passed in
  as data. This follows the ADR 0006 port-first spine
  (`docs/architecture/adr/platform/0006-cloudflare-feature-flags.md`: zero
  Cloudflare types in the core interface, no env lookups in business
  logic). S1 adds no feature flag and invents no second flag spine.
- **AOP.** Externalized config: S1 adds no decision-values.
  `WORKER_TICK_CRON` names the existing `wrangler.jsonc` tick
  expression as one named constant (the expression itself lives in
  `wrangler.jsonc` and in `WORKER_CRON_TRIGGERS_INVENTORY`);
  `SDK_HUNG_TIMEOUT_DEFAULT_SECONDS` pins the SDK's mechanism default,
  not a decision — S1 chooses no timeout. Coded messages: S1 adds no
  outcome-catalog entries because it changes no outcomes; the goal
  audit events are event types in the existing `mas_events` funnel,
  validated by `validateStrictAuditWrite`. Exception handling through
  the seam: the goal-audit poster never throws (mirrors the `this.audit`
  swallow rule — an audit failure must never fail the mutation it
  records); the record builder throws fail-closed on invalid input
  (the existing builder contract); recording never breaks the callback
  (the `storeRecord` swallow, pre-existing). Audit as a cross-cutting
  concern: the O2 events go through the shared audit primitive, and
  the lifecycle map is the single source S2 migrates the routes onto;
  the A2A-path DO-side sink gap is filed as sub-issue #3312.
- **Standards / no drift.** Checked against
  `docs/compliance/multiple-implementations.md`: S1 creates no new
  parallel implementation — it reuses `isDue` / `isValidCron` /
  `zonedDateParts` by re-export, one timing classifier, one linkage
  resolver set, one audit funnel. The goal-audit POST is the same
  `mas_events` sink reached through the only transport available at
  the server layer, not a second audit system. No UX drift (no UI
  touched). No architecture drift (no boundary bypass: no direct SQL
  outside the adapters, no fat routers, no PDP-seam bypass). TDD pins
  in this PR: S1-P01–S1-P17 plus the S0 pin updates.

## 4. Consolidated run ledger (acceptance item carried from #3264)

**Requirement (non-negotiable, from incident #3264): the consolidated run
ledger MUST carry `trigger`, `scheduleId`, `asyncJobId`, and `workflowId`
on every run row.** Run `5fd079ec-3ab2-4b69-96f8-ad08bd1767a3` was
unjoinable to any schedule, workflow, or async job precisely because no
run store carried all four — the gap is structural, and this program
closes it.

**Schema (target, to be implemented in S1 on the `job_run_records` shape,
extended — not in S0):**

| Column | Type / values | Null meaning (a recorded fact, not a missing column) |
|--------|---------------|------------------------------------------------------|
| `trigger` | `scheduled \| manual \| worker-cron \| async-chain \| unknown` | `unknown` = the producing path predates trigger stamping (legacy rows only). S1 stamps at write time, so no NEW row is ever `unknown` or null. |
| `scheduleId` | SDK schedule id, goal id, or Worker cron expression (for cron runs, the cron string IS the schedule identity) | `null` = no originating schedule exists (e.g. a pure async-chain step with no schedule parent). Recorded, not missing. |
| `asyncJobId` | `mas_async_jobs.job_id` | `null` = this run neither is nor links to an async job. Recorded. |
| `workflowId` | Cloudflare Workflow instance id | `null` = this run did not execute through a workflow. Recorded. |

**Null-handling rules (part of the design, not an afterthought):**

1. The four columns exist on EVERY ledger row, including legacy rows.
   A `null` is a value the ledger stores and the read path renders
   (`trigger: unknown`, others as "— / not applicable"), never a reason
   to drop the row from a listing. The #3264 failure mode — a run
   invisible because its linkage was absent — must be impossible by
   construction: absence of linkage is itself displayed.
2. No silent backfill: legacy rows keep their nulls. S1 must not invent
   a trigger, schedule, job, or workflow for a row that never recorded
   one. Provenance for a legacy row is "not recorded", stated as such.
3. Write-time stamping is the fix: S1–S6 stamp all four fields at every
   write site (SDK firings, manual triggers, tick evaluations, cron
   dispatches, follow-up minting, workflow submissions). A write site
   that cannot determine a field records the null explicitly with the
   reason in the audit event, so the gap stays visible until closed.
4. The ledger is the single query surface for "what ran, when, as whom,
   with what outcome" (#2366 acceptance) — the read-only history
   surfaces (`JobsPanel`, Autopilot, `WorkflowRunsPanel`) read it, and
   the per-schedule audit events (§1.4 B-T2-06) remain the lifecycle
   trail alongside it.

### O4 decision (S1): `trigger` sits ALONGSIDE `triggeredBy` — it does not supersede it

**Decision (pinned in S1, before any write-site change; widened by
#5028, Venus ruling 2026-11-17 — the five dispatch modes):** the §4
`trigger` column is ADDITIVE. `triggeredBy` (manual | scheduled |
triggered | copilot | autopilot — the five dispatch modes) is
retained — required, validated by `buildJobRunRecord`, rendered by
`JobsPanel` / `WorkflowRunsPanel`, and typed into the #2840
in-flight firing claim (`goalFiringClaims.ts`). `trigger` is the
eight-valued ledger vocabulary (`scheduled | manual | triggered |
copilot | autopilot | worker-cron | async-chain | unknown`) that
distinguishes firings `triggeredBy` cannot express on its own
(Worker cron dispatch, async-chain step, legacy `unknown`).

Why alongside, not supersede:

1. Superseding would be a migration, not a primitive: every stored
   row (DO SQLite `job_run_records` + ScheduledAgent KV
   `jobRunRecords` arrays) carries `triggeredBy` and no `trigger`;
   the claim guard, both panels, and the builder all type on the
   five-valued field (#5028 widened it from two-valued). Rewriting them in the primitives slice would
   risk behavior change in exactly the slice that must have none.
2. The two fields answer different questions. `triggeredBy` is the
   human-facing origin a reader already understands (did the cadence
   fire it, or did a person press trigger?). `trigger` is the
   joinable ledger vocabulary (which producing path — cadence,
   manual, Worker cron, async chain — made this row?).
3. Derivation is total, so no new row is ever `unknown` or null: a
   write site stamps `trigger` explicitly when it knows its path
   (worker-cron at cron dispatches, async-chain at chain minting);
   otherwise the builder derives it from `triggeredBy`
   (each of the five dispatch modes maps to itself). `unknown` is
   legacy-rows-only, produced only by the read normalizer for rows
   written before S1.
4. Retiring `triggeredBy` is S6 territory at the earliest: only
   after every reader (panels, claims, audit) has moved to `trigger`,
   and then by deprecation only — never by deletion in this program.

**Derivation rule (normative, implemented in
`src/services/consolidatedScheduling.ts` `resolveLedgerTrigger`):**
explicit valid `trigger` on the firing payload wins, except an
explicit `"unknown"` (a payload may never stamp legacy); an invalid
or absent explicit trigger falls back to the `triggeredBy`
derivation; a write site that cannot determine either records the
derivation and the reason in the audit event, so the gap stays
visible until closed.

**#2366 convergence:** the same S1 implements #2366 items 3–4 on the
consolidated path — provenance (`origin` user | system, creator identity,
reason, creation time) travels in the schedule payload (the SDK-owned
table schema is untouched; framework-internal rows such as recovery
re-arms carry `origin: system / recovery`), and the ledger above is the
one run ledger. #2366 item 1 (externalize hardcoded defaults, §2 D7)
and item 2 (default-daily classification: existing explicit-cadence jobs
— Track 1 hourly options + twice-daily stocks — keep their explicit
settings as their explicit setting; the once-daily default governs new
jobs and jobs without an explicit cadence) are fed by this inventory and
land as #2366 slices on the consolidated scheduler, not in S0.

## 5. Parity-test harness

`tests/schedule-3121-s0-parity.test.ts` pins the inventory against current
main. Conventions follow `tests/schedule-systems-488.test.ts` (source-text
pins for inventories whose live home is config or another module) and
`tests/research-schedule-guard.test.ts` (pure-function pins). Every test
name carries its inventory item (B-Tx-yy / D-n). The harness asserts
current behavior — including the preserved quirks (B-T3-02 NaN quirk,
B-L-02's missing workflow column) — so that a migration slice which changes
any of them fails loudly instead of silently.

S1–S6 extend this harness per slice (same firing times, same payloads,
same audit events, same pause/resume/trigger semantics); old paths stay
live until their slice's parity tests are green, then are deprecated by
rename only (gitops §22; ledger at
`docs/architecture/planning/transition/deprecations.md`).

## 6. Sequencing (unchanged from the program plan)

S0 (this slice) → S1 shared timing / pause-resume-trigger / audit /
ledger primitives (incl. the §4 columns + write-time stamping) → S2
`/api/schedules` surfaces → S3 goal schedules per Q(a) → S4 follow-up
chain per Q(c) → S5 Worker cron duties per Q(b) → S6 deprecate-by-rename
with ledger entries. Post-parity only: #3124 (single alarm scan + single
ledger read path, measured) and #3123 (one schedule store, one run ledger,
one management code path), then Phase 3 #3122 (agentic scheduling on the
unified store, PDP-authorized, approval-bound for consequential schedules,
audited in the consolidated ledger).

## 7. Open items (not settled by S0)

- **O1 (S1) — RESOLVED in S1 (located, not dropped):** the
  hung-timeout mechanism is the Agents SDK's job-queue hung check,
  not cfagent code. Verified in the installed SDK (agents@0.32.0,
  `node_modules/agents/dist/lifecycle-v1rKHV2C.js`):
  `DEFAULT_HUNG_TIMEOUT_SECONDS = 30`; a per-job `hungTimeoutSeconds`
  option on the job-queue insert lands in
  `cf_agents_jobs.hung_timeout_seconds`; the scheduler passes its own
  `hungScheduleTimeoutSeconds` option (default 30) as that per-job
  value on schedule inserts. The #2366 seed claim ("SDK default 30s,
  per-job `hungTimeoutSeconds` option") STANDS, corrected from SDK
  0.24.0 to 0.32.0 and from "verified in the bundle" to the located
  bundle symbols above. cfagent never sets `hungTimeoutSeconds`
  anywhere under `src/` — every cfagent schedule rides the SDK 30s
  default — and the mechanism is visible in-repo through
  `src/data/frameworkQueueIndexSchema.ts`, which indexes
  `cf_agents_jobs.hung_timeout_seconds` for the hung-recheck MIN.
  D6 below is closed by the same finding. S1 pins the default as
  `SDK_HUNG_TIMEOUT_DEFAULT_SECONDS` in
  `src/services/consolidatedScheduling.ts`; a slice that ever sets a
  per-job timeout must use that constant and pin the change.
- **O2 (S1) — RESOLVED in S1 (enumerated + wired):** the
  per-schedule audit events for the goal-schedule lifecycle are
  `schedule.goal.added`, `schedule.goal.enabled`,
  `schedule.goal.triggered`, `schedule.goal.removed` — the same
  `schedule.<verb>` funnel shape as B-T2-06, goal-qualified so they
  cannot collide with the T2 events (`schedule.triggered` etc.).
  Enumerated in `src/services/consolidatedScheduling.ts`
  (`GOAL_SCHEDULE_AUDIT_EVENTS`) with a shared event builder, and
  wired at the `/api/schedule/goals` route funnel in `src/server.ts`:
  each mutation best-effort POSTs its event to the orchestrator's
  `POST /api/audit/event` (the same mas_events funnel B-T2-06
  writes through `ctx.audit`), never failing the mutation when the
  audit write fails — the `this.audit` swallow rule. Tracked gap:
  the A2A dispatch path (`handleA2A` → DO methods directly) bypasses
  the server.ts funnel, so agent-driven goal mutations leave no
  lifecycle audit event — filed as sub-issue #3312 (DO-side sink;
  natural home S3).
- **O2 — RESOLVED in S3 (#3312 fixed, see the S3 amendment):** the
  sink moved INTO the `ScheduledAgent` mutation methods
  (`addGoal` / `removeGoal` / `setGoalEnabled` / `triggerGoal` in
  `src/agents/scheduled-agent.ts`) — the one funnel every entry
  path flows through. The route funnel is retired: the route
  threads the session actor into the methods instead of posting,
  so each mutation still emits exactly one event with the same
  shape S1 pins; the A2A path threads the edge-authenticated
  caller (`a2a-credential:<surface>`) as actor; the mesh door
  threads its identified chat user. Same `mas_events` funnel, same
  best-effort swallow rule — no second audit system. #3312 stays
  open until live proof (an A2A-path event visible via GET
  /api/audit alongside the route-path events).
- **O3 (S3) — RESOLVED in S3 (confirmed, not papered over):** the
  consolidated tick's per-tick budget accounting matches `onCron`
  exactly, because the consolidated tick IS `onCron` — there is no
  second budget pass to diverge. One tick over N due goals issues
  exactly N budget checks, one per goal per firing (operation +
  the goal's `budgetCents` + bucket `AGENTIC_SPEND_AGENT_ID`),
  including exactly one check for a whole `pipeline:` firing; a
  rejection skips only its own goal. Tenant never changes the
  accounting: the tick's `tenantId` scopes the governed-halt read
  and the chain-leg projection only — two ticks over identical
  goals with different tenants issue identical budget-check calls
  (pinned in `tests/schedule-3121-s3-parity.test.ts`, S3-P02).
  The premise's limit is recorded honestly: goals carry no tenant
  field and live in one DO instance's `goals` key, so a tick
  evaluates one instance's goals; cross-tenant management is
  #2457's scope (instances are per login, the tenant-to-login
  mapping is still undesigned there) — the consolidated surface
  enforces the same gates #2457 sets, it does not invent a
  mapping.
- **O4 (S1) — RESOLVED in S1 (decision pinned in §4 above):** `trigger`
  sits ALONGSIDE `triggeredBy`; it does not supersede it. Derivation
  rule and rationale are in §4 ("O4 decision (S1)"); the implementation
  is `resolveLedgerTrigger` in
  `src/services/consolidatedScheduling.ts`.

## 8. URL inventory: where schedules live today

Verified against fresh `main` at `90fb058b` (PR #3303 merged), 2026-11-05.
Every URL item below carries a test id (`U-Pxx`) in the same parity
harness (`tests/schedule-3121-s0-parity.test.ts`). A URL not on this
inventory is a defect in the inventory, not permission to drop the surface.

Two verified facts about the shell, which the table relies on:

- The URL is the source of truth for navigation (`src/client/Chat.tsx`
  comment, #1808): `?tab=<id>` selects the top-level tab, `?view=<id>`
  selects the inner view of a page (`src/client/router.ts`
  `parseViewFromSearch`, #1804 S2 / #2027). `handleSelectTab` routes
  through `navigateToTab`, which `pushState`s the new `?tab=`.
- Selecting a hub sub-tab navigates the top-level `?tab=` to that
  sub-tab's id (`ETradeTradingHub` `onSelectSubTab` → `handleSelectTab`).
  The hub ALSO keeps a local `subTab` state (`useState`, synced from the
  `activeSubTab` prop) — a mirror of the URL-driven value, not a
  separate address.

### 8.1 The table (U-01..U-10)

| # | URL | Renders | Backend | Addressability | Review note (the problem it has as a home) |
|---|-----|---------|---------|----------------|--------------------------------------------|
| U-01 | `https://agent.openaimp.com/?tab=schedules` | `SchedulesHome` — the consolidated home: list (`SchedulesPanel` + embedded `ScheduledOptionsManager`), runs/ledger (`ScheduleRunLedgerPanel`), goals (`ScheduledGoalsPanel`), queue (`ScheduleQueueView`), background-tasks (`AsyncJobsPanel`), dead-letter-queue (`DlqPanel`) | `/api/schedules` + `/api/schedule/goals` (goals on the S1 primitives since S3; the store unifies in #3123) | URL-driven (top-level tab + `?view=` sub-routes) | S2: de-hubbed — renders directly from the shell (`Chat.tsx` `TAB_CONTENT`), no longer through the retained `ETradeTradingHub` (route no longer `retain`; `mapTabToTradingSubTab` has no `schedules` case; the hub has no schedules branch). Sub-routes `view=list\|runs\|ledger\|goals\|queue\|background-tasks\|dead-letter-queue` + `schedule=<id>` / `run=<id>` deep links. S3: the goals view renders provenance per goal and its run history from the one consolidated ledger read. |
| U-02 | `https://agent.openaimp.com/?tab=screeners&view=schedules` | (retired) | `/api/schedules` | URL-driven (tab + view) | S2: RETIRED — redirects to `?tab=schedules` (`legacySchedulesRedirect`, replace not push). The nav active logic no longer activates the Schedules item for any screeners address. |
| U-03 | `https://agent.openaimp.com/?tab=options&view=scheduled-screening` | (retired) | `/api/schedules` (runs record reads) | URL-driven (deep link) | U-03 redirect slice: REDIRECTED to `?tab=schedules` (owner decision, #3121 comment 6669207975, 2026-11-05), reversing S2's keep-as-is — the address no longer renders anything. Lossless + additive (comment 6669238775): the options-research content relocated to `?tab=options&view=options-runs` (`ResearchRunsPanel`): one-shot run form (#2545), autonomous-runs record (#223), screening activity log (#1162). The OptionsHub schedules mode is gone (tab, mode, deep link, legacy `?research=schedules` surface all removed). What the address was: the `OptionsHub` schedules mode — options-research state, NOT a schedules listing; no schedule CRUD (the mode's own note pointed schedule management at the Schedules tab). |
| U-04 | `https://agent.openaimp.com/?tab=platform-admin&view=scheduled-goals` | (retired as an address) | `/api/schedule/goals` (separate family) | URL-driven (tab + view) | S2: RETIRED — redirects to `?tab=schedules&view=goals` (`legacySchedulesRedirect`, replace not push). The Platform Admin tab and panel are gone; the left-nav entry links straight to the home (nav-config.json deep-link override). |
| U-05 | `https://agent.openaimp.com/?tab=platform-admin&view=jobs` | (retired as an address) | Run-ledger reads (`job_run_records`) | URL-driven (tab + view) | S2: RETIRED — redirects to `?tab=schedules&view=runs` (`legacySchedulesRedirect`, replace not push). The Platform Admin tab and panel are gone; the left-nav entry links straight to the home (nav-config.json deep-link override). |
| U-06 | `https://agent.openaimp.com/?tab=platform-admin&view=iaaa-admin&iaaaTab=queue` | (retired as an address) | `/api/schedules` (dump, cancel-all) + `/api/maintenance/*` | URL-driven via a nested third-level param `?iaaaTab=` (deep links #2776) | S2: RETIRED — redirects to `?tab=schedules&view=queue` (`legacySchedulesRedirect`, replace not push), gated at the route by the same platform-admin overview probe (`ScheduleQueueView`). The IAAA Queue tab and its mount are gone; the queue's only mount site is the home. |
| U-07 | `https://agent.openaimp.com/?tab=queues` | (retired) | `mas_async_jobs` | URL-driven (top-level tab) | Issue #4574: RETIRED — redirects to `?tab=schedules&view=dead-letter-queue` (`legacySchedulesRedirect`, replace not push). The dead-letter queue is the home's sixth view (`DlqPanel`); the async-jobs copy is removed as covered by Background Tasks (`AsyncJobsPanel`); the trade-approvals link goes away with the page (Approvals is the one home, #4538). The Queues page file stays, deprecated in place, per the no-deletion rule. |
| U-08 | `https://agent.openaimp.com/?tab=workflow-runs&run=<id>` | `WorkflowRunsPanel`, one run's record (`?run=` deep link, #3163) | Workflow-runs ledger | URL-driven | Deep-links a run but carries no schedule linkage — the #3264 gap on the read path. |
| U-09 | `/api/schedules/runs?scheduleId=<id>` (API only — no page URL) | Per-run records for one schedule (`jobsApi.ts` `listScheduleRuns`) | `/api/schedules/runs` | API param only | S2: joined by page URLs at last — `?tab=schedules&schedule=<id>` deep-links one schedule (list detail) and `?tab=schedules&view=runs&schedule=<id>` filters the ledger to it; `?tab=schedules&view=runs&run=<id>` deep-links one job's run history. |
| U-10 | (no URL — does not exist) | Chat Scheduler sub-view (#3122, planned): conversational schedule management as a third `ChatSubView` | — | — | The agentic home is planned only; only General Copilot and Options Copilot exist in the chat shell. A second home must not be built by accident. |

### 8.2 Review (five findings)

1. **`?tab=schedules` is the only real top-level schedules address, but
   it renders through the retained `ETradeTradingHub`.** The shell keeps
   the hub mounted and maps the tab into it, so the schedules home is a
   broker-branded surface today. That is in tension with the
   broker-neutral program #3216: the home for all schedules should not
   be hosted inside one broker's hub.
2. **The name `"schedules"` is overloaded.** It is a top-level tab id
   (`nav-config.json` route), a hub sub-tab (`TradingSubTab`), and an
   options host-tab value (`OptionsHub` `TAB_TO_MODE`, `MODE_TO_TAB`).
   A bare `?tab=schedules` does not say which of these it means, and
   any sub-view added later has to fight those existing meanings for
   the same string.
3. **Two addresses exist for the same surface — three counting options.**
   `?tab=schedules` and `?tab=screeners&view=schedules` both land on
   the `SchedulesPanel` (the nav active logic accepts both), and
   `?tab=options&view=scheduled-screening` lands on the same schedules
   scoped to options. One surface, three addresses.
4. **Goal schedules and the admin queue sit under Platform Admin.**
   The goals panel and the Jobs view are `?view=` sections of the
   admin page, on a separate backend family; the queue is reachable
   only through a third-level nested param (`?iaaaTab=queue`) inside
   the IAAA admin panel. The outposts are addressable — they are
   simply not part of any schedules home.
5. **No page URL carries a schedule id.** Schedules and runs are not
   deep-linkable to each other: the only `scheduleId` in any URL is the
   API param on `/api/schedules/runs`, and the run deep link
   (`?tab=workflow-runs&run=<id>`) carries no schedule linkage. This
   is the #3264 gap as a URL fact.

### 8.3 Home (DECIDED — owner-approved 2026-11-05)

**Decision: `https://agent.openaimp.com/?tab=schedules` IS the home for
schedules**, with three conditions, also decided. The address itself is
sound — it is the only top-level schedules address, it is already the
nav item's address, and it follows the app's existing `?tab=` + `?view=`
deep-link pattern. What is wrong is not the address but what renders
behind it and what is missing around it.

- **(i) De-hub it.** The consolidated surface renders directly from
  the shell, not through the retained `ETradeTradingHub`. The home for
  all schedules must be broker-neutral (program #3216); hosting it
  inside the E*TRADE hub makes the hub the home by accident. Recorded
  as an S2 requirement.
- **(ii) Sub-route scheme
  `?tab=schedules&view=list|runs|ledger|queue&schedule=<id>&run=<id>`,
  following the app's existing tab+view deep-link pattern, and retire
  `?tab=screeners&view=schedules` as a duplicate address (redirect to
  `?tab=schedules`).** The sub-route scheme is what makes the home a
  home instead of a single panel: a list view, a per-schedule view
  deep-linkable by `schedule=<id>`, a runs/ledger view deep-linkable
  by `run=<id>`, and a role-gated queue view. `?view=` is already how
  the platform-admin page and the workflow-runs page do this; the
  schedules home uses the same mechanism, not a new one.
- **(iii) Fold the outposts in as views of the one home.** Goal
  schedules become `view=goals`, backed by `/api/schedule/goals`
  until S3 merges them onto the consolidated backend (S3 MERGED:
  the goals view now runs on the S1 primitives — tick evaluation
  through the re-exported `isDue`, linkage through
  `buildLedgerLinkage`, provenance, the DO-side audit sink, one
  ledger read; the store itself unifies in #3123, Phase 2); the run ledger
  becomes `view=runs` / `view=ledger`, backed by the consolidated
  ledger (§4); the admin queue becomes `view=queue`, role-gated at
  the route (it stays a privileged operation even when it gains a
  first-class address).

**One UX (owner mandate, 2026-11-05, #3121 comment 6660031391):** the
decided home is the ONE schedules surface. No second schedules surface,
no hub-hosted duplicate, no admin-area outpost acting as a home. The
duplicate addresses in §8.1 (U-02, U-03) are retired, not kept as
alternates; the outposts (U-04, U-05, U-06) become views of the one
home per condition (iii), never homes in their own right. (The
engine/agent/workflow and hexagonal/AOP parts of the same mandate are
S1 design law, not §8 content.)

**Fallback (recorded, not preferred):** if de-hubbing is too big for
S2, `?tab=schedules` stays E*TRADE-hub-hosted until the hub is retired
— record that as a known limitation, not a design choice. The address
does not change either way; only what renders behind it does.
**S2 outcome: the fallback was NOT needed — de-hubbing landed in S2**
(the home renders from the shell; see the S2 amendment at the top of
this document and the U-01 row above).

**U-03 outcome: the redirect landed after S2** (owner decision,
#3121 comment 6669207975): `?tab=options&view=scheduled-screening`
redirects to the home, and the mode's options-research content
relocated to `?tab=options&view=options-runs` (lossless + additive,
comment 6669238775) — see the U-03 row above and the U-03 amendment
at the top of this document.

**Scope note:** the home URL and the three conditions above are DECIDED
(owner-approved 2026-11-05). The sub-route scheme in (ii) is the S2
decision to implement; this section records the home-URL decision, it
does not implement the scheme. S2 owns the view ids, the redirect, and
the role gate; this inventory only records the current addresses so S2
can retire them without losing one. **S2 implemented the scheme**
(`src/client/SchedulesHome.tsx` + `src/client/schedulesHome.ts`):
view ids `list | runs (= ledger) | goals | queue`, the four redirects,
and the route-level queue gate — the U-rows above are the as-built
record.
## 9. Capability-coverage map (running, seeded in S3)

**Rule (owner directive, #3121 comment 6669238775 — program law from
S3 onward): the consolidation is LOSSLESS AND ADDITIVE.** The
consolidated engine carries the UNION of all existing capabilities —
every firing contract, schedule kind, and surface behavior,
front-end and back-end. Not a minimal subset, not an intersection.
Any existing capability with no home in the consolidated engine is
a defect, not a quiet drop: it is filed as its own sub-issue under
#3121 at identification time and stays open until it lands or the
owner explicitly retires it.

**How this map works:** one row per S0 inventory item (§1). The
"home" names where the capability lives in the consolidated engine
(module / route / view) or the slice that will home it; "status" is
the slice that landed it, the slice that owns it next, or the filed
sub-issue. Each slice extends this map for the capabilities it
touches and files what it finds homeless; S6 final parity proves
the map complete against §1 before the program closes. A row whose
home is a later slice is scheduled work, not a defect; a row with
no home and no filed issue is a defect in the map.

### 9.1 Implementation types (§1.1) and the tick fan-out (§1.2)

| Capability | S0 id | Consolidated home | Status |
|------------|-------|-------------------|--------|
| Worker cron triggers (3), dispatched into named scheduler entry points | T1, Q(b) | `wrangler.jsonc` crons → `scheduled()` dispatch → named entry points | S5 — landed |
| `*/30` tick fan-out: ScheduledAgent tick + 6 piggyback dispatches (7 total), guards preserved | §1.2, D1 | `src/server.ts` `scheduled()` + `src/agents/scheduled-agent.ts` `onCron` | S3 (tick kind landed); S5 — landed (named entry points) |
| Agent SDK alarm schedules (4 timing forms) | T2, B-T2-01 | `resolveTimingForm` (`src/services/consolidatedScheduling.ts`) + `/api/schedules` routes | S1 — landed (classifier); S2 — landed (surfaces) |
| Tick-polled goal schedules | T3, Q(a) | Tick-evaluated kind: `ScheduledAgent.onCron` via the S1 re-exports | S3 — landed |
| Async-job follow-up chains | T4, Q(c) | `scheduleScreenerFollowups` behind the same ledger | S4 — landed |
| Cloudflare Workflows as execution (not scheduling) | §1.1 | One durable execution path; `workflowId` linkage on ledger rows | S1 (linkage); S4 (chain stamping) — landed |

### 9.2 Surfaces (§1.3)

| Capability | S0 id | Consolidated home | Status |
|------------|-------|-------------------|--------|
| `SchedulesPanel` (list/trigger/pause/resume/delete/detail/edit) | S1 (§1.3) | `?tab=schedules&view=list` (`SchedulesHome`) | S2 — landed |
| `ScheduledOptionsManager` (own form, system-job triggers, audit read) | S2 (§1.3) | Embedded in `view=list` | S2 — landed |
| `ScheduledGoalsPanel` (list/ticks/add/toggle/trigger/remove/preset) | S3 (§1.3) | `?tab=schedules&view=goals` on the S1 primitives | S3 — landed |
| Admin Queue tab (dump/cancel-all/wipe/export/Track 1 recreate) | S4 (§1.3) | `?tab=schedules&view=queue` (`ScheduleQueueView`) | S2 — landed |
| Unified Jobs UI (goals + schedules + crons, read-only merge) | §1.3 | `JobsPanel` over `listGoals` + `listAllRuns` (the one merged ledger read) | S0 — preserved (reads the one merged ledger, GET `/api/ledger/runs`) |
| Read-only run history (`JobsPanel`, Autopilot, `WorkflowRunsPanel`) | §1.3 | The one merged read (`GET /api/ledger/runs`) | S1/S2 — landed; #3123 — landed |
| Preview-trade candidate prefill from the schedules home | S2 (§8.3) | Shell handoff — `candidateToTradeContext` + Chat `pendingOrderContext`, consumed by the hub's order handler | **#3361 — landed** |
| Stage-schedules listed on the Schedules home (workflow + stage named; pause/resume/trigger/delete/detail) | S1 (§1.3) | `?tab=schedules&view=list` (`SchedulesPanel` generic rows) | #3310 — landed |
| Ticker push listed on the Schedules home (interval + last push + health; no action buttons — the feed is listener-driven) | S1 (§1.3) | `?tab=schedules&view=list` (`SchedulesPanel` generic rows) | #4237 — landed |

### 9.3 Tick-polled goal behaviors (B-T3)

| Capability | S0 id | Consolidated home | Status |
|------------|-------|-------------------|--------|
| Tick evaluation: every stored goal, disabled skipped unless forced, `isDue` gates firing | B-T3-01 | `onCron` via S1 re-exported `isDue` | S3 — landed |
| `isDue` semantics + preserved `"0 */6 * * *"` never-due quirk + 23h guard | B-T3-02 | `src/schedule.ts` (source of truth), re-exported by `consolidatedScheduling.ts` | S1 — landed (re-export); S3 — landed (tick wired through it) |
| Budget gate: one PaymentsAgent check per due goal per firing, bucket `AGENTIC_SPEND_AGENT_ID` | B-T3-03 | `onCron` budget check (O3 pinned S3-P02) | S3 — landed |
| In-flight firing claim, shared by cron and manual firings | B-T3-04 | `src/services/goalFiringClaims.ts` + `onCron` claim/release | S3 — landed (preserved verbatim) |
| `pipeline:` goals run ordered stages in ONE firing, single budget check | B-T3-05 | `onCron` pipeline branch | S3 — landed (preserved verbatim) |
| Synthesized schedules materialize first, fire via `onCron`; direct firing refused for recurring | B-T3-06 | `materializeSynthesizedSchedule` + governed `onCron` branch | S3 — landed (+ system provenance on materialization) |
| Direct one-shot synthesized firing | B-T3-06 | `fireSynthesizedSchedule` records a `job_run_records` row (system `scheduled-agent-goal`) at every terminal point, via `buildLedgerLinkage` | #3393 — landed (success + blocked / budget-rejected / failed-legs rows; scheduleId = record id, asyncJobId = created job, workflowId null) |
| Goal store: unified `unified_schedules` (kind=goal) in the ScheduledAgent DO, seeded from `DEFAULT_SCHEDULES` only when empty; 8 shipped ids; legacy `goals` KV key imported once, never written | B-T3-07 | `ScheduledAgent` `getGoals`/`saveGoals` over the unified store | #3123 — landed |
| Per-run records for every goal firing terminal point | B-T3-08 | `recordGoalRun` → `buildJobRunRecord` via `buildLedgerLinkage` | S1 (columns); S3 (resolver) — landed |
| Goal lifecycle audit events (`schedule.goal.*`) on every entry path | O2 | DO-side sink in the mutation methods | S1 (enumerated + route funnel); S3 (DO sink, #3312 fixed) — landed |
| Goal creation provenance (user/system, creator, reason, time) | B-L-04 / S1-P09 | Route stamp (user) + `addGoal` validation + materialization stamp (system) | S1 (route/addGoal); S3 (materialization) — landed |
| A2A scheduled operations (list/ticks/add/remove/enable/trigger) | #2223 | `dispatchScheduledA2A` + `handleA2A` (actor threaded) | S3 — landed (audited) |
| Mesh-door goal list/trigger | #2331 door | `triggerScheduledGoalViaDoor` (actor threaded) | S3 — landed (audited) |
| Resource goals, index-refresh goals, social publish + pipeline, delivery pass | #1819/#1980/#1077/#1224 | `onCron` branches (unchanged) | S3 — landed (preserved verbatim) |
| SessionStore resource-goals preset + delegation-contract preview | #1922/#1773 | `ScheduledGoalsPanel` (unchanged) | S3 — landed (preserved) |

### 9.4 SDK alarm behaviors (B-T2) and Worker cron duties (B-T1)

| Capability | S0 id | Consolidated home | Status |
|------------|-------|-------------------|--------|
| Four timing forms resolve (cron/interval/date/delay) | B-T2-01 | `resolveTimingForm` | S1 — landed |
| Creatable-callback allow-list (4 callbacks) | B-T2-02 | `CREATABLE_SCHEDULE_CALLBACKS` + create route | S2 — landed |
| Idempotent creates + duplicate suppression + audit | B-T2-03 | `findDuplicateSchedule` + `schedule.duplicate_suppressed` | S1 (dedupe fix); S2 — landed |
| Pause/resume/trigger/delete/detail/update | B-T2-04 | `unifiedScheduleManagement.ts` + routes (one management path) | S2 — landed; #3123 — landed |
| System-job trigger routes (7) | B-T2-05 | Trigger routes | S2 — landed |
| Per-schedule audit events (8, B-T2-06 funnel) | B-T2-06 | `SCHEDULE_LIFECYCLE_AUDIT_EVENTS` + `ctx.audit` | S1 (map); S2 — landed |
| Per-run records for creatable callbacks + manual triggers | B-T2-07 | `recordScheduleCallbackRun` → `job_run_records` | S1 — landed |
| Per-run records for SDK firings of internal-only callbacks | B-T2-07 (named gap) | `recordScheduleCallbackRun` → `job_run_records` | #3394 — landed (recording via #3788 wrappers; joinability proven per callback, SDK + no-schedule explicit nulls + route exactly-once); #4186 — landed (reminder callback recorded the same way, 3394 pins extended) |
| Per-stage workflow firing: SDK alarm → `runWorkflowStage` → `runPipelineStage` → `runJob` scoped to the stage | B-T2-07 | `runWorkflowStage` (`INTERNAL_RECORDED_SCHEDULE_CALLBACKS`, recorded via #3788 wrapper) + `runPipelineStage` door | #3310 — landed |
| Ticker-push live feed as a unified record (kind ticker-push, record-only — NO per-push ledger rows; health from lastPushAt) | B-T2-07 | `tickerPushScheduleToRecord` + `tickerPushHealth` in the TickerAgent's own store; list read by typed RPC | #4237 — landed |
| Baseline reconciliation on agent start | B-T2-08 | `removeUnownedBaselineSchedules` | S2 — landed |
| Renewal (`0 3`), tick (`*/30`), retention (`0 4`) incl. #2331 gate + #2037 trace | B-T1-01..03 | `scheduled()` dispatch → named entry points (`src/services/consolidatedCronEntries.ts`) | S5 — landed |
| Piggyback research guard (#354) + retention constants | B-T1-04..05 | `researchScheduleGuard.ts` + `storageRetention.ts` | S5 — landed (preserved verbatim, guards unchanged) |

### 9.5 Follow-up chain (B-T4) and ledger state (B-L)

| Capability | S0 id | Consolidated home | Status |
|------------|-------|-------------------|--------|
| `scheduleScreenerFollowups` bridge (record + notify + report) | B-T4-01 | Async-job chain minter | S4 — landed |
| Chain graph (`parent_job_id`, `chain_id`, `not_before`, recovery re-arm) | B-T4-02 | `mas_async_jobs` + `recoverQueuedAsyncJobs` | S4 — landed |
| Retry (`retryOf`, refusal, `async_job.retried` audit) | B-T4-03 | Async-job retry | S4 — landed |
| Recovery bounds + stuck detection + audit | B-T4-04 | Recovery/stuck machinery | S4 — landed (preserved verbatim) |
| Keyless options runs recorded (never silently absent) | B-T4-05 | `recordKeylessOptionsServe` | S1 — landed |
| `job_run_records` carries the §4 columns on every new row | B-L-01 | `buildJobRunRecord` + `normalizeJobRunRecord` | S1 — landed |
| `mas_async_jobs` linkage (no §4 columns; payload stamping) | B-L-02 | Follow-up payload linkage | S4 — landed (payload/result stamping); #3313 — landed (outcome stamping) |
| `mas_opportunity_scans` joinability | B-L-03 | `SqlScanRunStore` + `updateLedgerLinkage` | #3314 — landed |
| Pipeline terminal records stamp the dispatching schedule id (`run_schedule_id`) + workflow id | B-L-01 | `runJob({scheduleId})` → `recordTerminal` (probed ADD COLUMN; D1 v59) | #3310 — landed |
| Provenance on schedule payloads | B-L-04 | `buildScheduleProvenance` et al. | S1/S3 — landed |

### 9.6 URL inventory (§8)

| Capability | S0 id | Consolidated home | Status |
|------------|-------|-------------------|--------|
| `?tab=schedules` home + sub-routes (`list/runs/goals/queue/background-tasks/dead-letter-queue`, `schedule=`/`run=` deep links) | U-01 | `SchedulesHome` | S2 (home); S3 (goals on primitives); #4574 (dead-letter-queue view) — landed |
| Retired duplicate addresses → home redirects | U-02/U-04/U-05/U-06 | `legacySchedulesRedirect` | S2 — landed |
| `?tab=options&view=scheduled-screening` (U-03) | U-03 | Redirect to the home (owner-decided 2026-11-05) | U-03 redirect slice — landed (parallel, not S3) |
| Queues tab (async jobs, DLQ, approvals) | U-07 | Retired in #4574 — `?tab=queues` redirects to `?tab=schedules&view=dead-letter-queue` (`DlqPanel`); the admin queue is `?tab=schedules&view=queue` (`ScheduleQueueView`, S2) | S4 — landed (chain linkage); #4574 — landed (retirement) |
| Workflow-runs deep link | U-08 | `WorkflowRunsPanel`: `?tab=workflow-runs&run=<id>` deep link (#2777/#3163) + schedule column/filter reading stamped `schedule_id` (#3810) | landed via #2777/#3163 + #3810 (outside #3121 slices; verified in S6 — the #3264 gap's remainder is mas_opportunity_scans joinability, #3314 — landed) |
| Per-run records API (the one merged read, `GET /api/ledger/runs?jobId=`; the orchestrator half stays at `/api/schedules/runs?scheduleId=`, the goal half at `/api/schedule/runs`) | U-09 | `GET /api/ledger/runs` (merged, newest-first, dedup) + home deep links in S2 | S2 — landed; #3123 — landed |
| Chat Scheduler sub-view (#3122, planned) | U-10 | Third `ChatSubView` | Phase 3 #3122 (planned) |

### 9.7 S6 final parity — trace closure

S6 proves the map complete. Every §1 item (§9.1–§9.6) now carries a
landed slice, a filed open sub-issue, or a Phase 2/3 home; the two
stale rows (U-07, U-08) are corrected above, and the one row S2
filed but never mapped (#3361) is added in §9.2. The rows below
close the trace for the items that live outside §1: the §2 drift
items, the §7 open items, and the S6 comb's own finding. A row is
complete when its Status names a landed slice, a preserved
capability, a filed open issue,
Phase 2/3, or an explicit out-of-scope owner (a named issue in
another program) — that rule is pinned in
`tests/schedule-3121-s6-parity.test.ts` (S6-P01), which parses every
§9 table row and fails on any other status.

| Capability | S0 id | Consolidated home | Status |
|------------|-------|-------------------|--------|
| Hung-timeout mechanism (SDK 30s default, per-job option) | §2 D6 / §7 O1 | `SDK_HUNG_TIMEOUT_DEFAULT_SECONDS` in `src/services/consolidatedScheduling.ts` | S1 — landed |
| Hardcoded schedule defaults externalized (sweep interval, research fire hour, retention defaults, recovery bounds) | §2 D7 | #2366 S1 work (externalization) | out of scope — Qunsultant/cfagent#2366 S1 (S0 does not move them) |
| Goal lifecycle audit events on every entry path (DO-side sink) | §7 O2 | DO-side sink in the mutation methods | S3 — landed (#3312 fixed; issue open until live proof) |
| Per-tick budget accounting matches `onCron` exactly | §7 O3 | The consolidated tick IS `onCron` | S3 — landed |
| `trigger` sits ALONGSIDE `triggeredBy` (O4 decision) | §7 O4 | `resolveLedgerTrigger` in `src/services/consolidatedScheduling.ts` | S1 — landed |
| Retired Platform Admin scheduled-goals/jobs mounts removed (S2 half-done: tab list clean, render blocks remain) | §8.1 U-04/U-05 | — blocks removed from `PlatformAdminPanel.tsx`; the schedules home is the only surface — | **#4110 — landed** |
| Ledger / jobs / workflows / stages gaps from the operations doc | §9 / jobs-workflows-stages-01.md | — | **Filed #3640 (open)** + #3641–#3645 (open, unbuilt per owner direction) |
| Seeded `opportunity-hunt` goal fails every firing (operation not registered) | §1.4 B-T3-07 | — no home — | **Filed #3652 (open)** |

### 9.8 Phase 2 #3123 reuse — one store, one ledger, one management path

#3123 lands the reuse slice: the six schedule stores become one
logical store, the split ledger becomes one physical ledger with
one merged read, and the ten management code paths become one
service behind both route families. Worker crons stay OFF
(wrangler.jsonc, #4112): the unified store is trigger-agnostic —
it stores records and evaluation is a pure function over the
store; the S5 named entry points stay the dispatch targets and
restoring firing is an uncomment, not a code change. Physical
placement follows ADR D-0 (a record lives in the same DO as its
mechanism): OrchestratorAgent instances host screen/followup/
worker-duty records, the ScheduledAgent hosts goal records — one
port, one schema, one adapter, placement by ownership. The Agents
SDK scheduler's `cf_agents_jobs` stays the alarm substrate
(framework-owned); the D1 chain tables stay a projection.

| Capability | S0 id | Consolidated home | Status |
|------------|-------|-------------------|--------|
| One schedule store: screens, goals, followups, worker duties as records behind one ScheduleStore port | #3123 | `src/data/unifiedSchedulePorts.ts` + DO SQLite adapter + in-memory double + factory | #3123 — landed |
| Goal store migrated: KV `goals` → unified store, one-way import, store wins on conflict, seed only when empty | B-T3-07 | `ScheduledAgent` `getGoals`/`saveGoals` | #3123 — landed |
| Pause is a record state, not a copy: resume re-arms the SAME record id | B-T2-04 | `pauseUnifiedSchedule` / `resumeUnifiedSchedule` (alarm id rides the record) | #3123 — landed |
| One run ledger: ScheduledAgent KV half → OrchestratorAgent DO SQLite; existing KV rows keep reading through the merged read | B-T3-08 | `recordLedgerRun` (one DO-SQLite write entry) + `GET /api/ledger/runs` | #3123 — landed |
| One management path: pause/resume/trigger/delete/detail/update for all kinds | B-T2-04 | `src/services/unifiedScheduleManagement.ts` + both route families | #3123 — landed |
| One client module: goal wrappers + run reads converge onto jobsApi; `listAllRuns` is the one merged read | #3123 | `src/client/jobsApi.ts` | #3123 — landed |
| Worker duties as records (kind worker-duty, state disabled) | #3123 | `workerDutiesFromInventory` + `GET /api/schedule/systems` `workerDuties` | #3123 — landed |
| Maintenance wipe clears paused records only | #3123 | `clearPaused()` over `unified_schedules` | #3123 — landed |
| Five duplicated modules retired by deprecation rename only (zero deletions) | #3123 | `*.deprecated.ts` + `docs/architecture/planning/transition/deprecations.md` | #3123 — landed |
| D1 pipeline run records stay in D1 (workflow residency has no DO sql handle) | #3123 | — no home — | **Filed #4124 (open)** |
| `mas_async_jobs` stays the async-job execution record; `mas_job_outcomes` stays the outcome sink (recorded scoping decision, not a merge) | #3123 | Scoping decision in the #3123 PR body + this row | #3123 — landed |

### 9.9 Phase 2 #3124 optimization — single scan, single ledger read, index coverage

#3124 removes the split-era cost that survived consolidation: every
goal evaluation re-listed the store (a tick cost two
`listByKind("goal")` scans, a manual trigger up to five), and the two
unfiltered reads — the management `list()` and the ledger
`listRecent` — walked their whole tables and sorted them on every
call, because no index served their ORDER BY. The fix threads the
loaded snapshot through each evaluation (load once, save from the
snapshot) and adds the two missing ordering indexes. No timing,
firing-time, cron-expression, or payload change; no surface change;
the merged ledger read's two halves stay two homes by design
(per-login orchestrator DO-SQLite + ScheduledAgent KV + shared
instance), and Autopilot / Workflow Runs keep their own row types
(outcomes; workflow jobs/transitions/reports) under the #3123 and
#3946-Option-B scoping decisions — they never were ledger rows.
Measured before/after in the #3124 PR body: rows scanned per
evaluation, evaluation latency, ledger read latency.

| Capability | S0 id | Consolidated home | Status |
|------------|-------|-------------------|--------|
| Single evaluation scan: one `listByKind("goal")` per tick, trigger, add, remove, setEnabled, materialize; the save step reuses the loaded snapshot (removal sync + createdAt preservation unchanged) | #3124 | `ScheduledAgent` `loadGoalRecords` / `saveGoals(goals, existing)` / `onCron` `preloadedGoals` | #3124 — landed |
| Single ledger read path: `listAllRuns` is the only client ledger read (JobsPanel, ScheduleRunLedgerPanel, ScheduledGoalsPanel); the merged read's halves each do one store read | #3124 | `GET /api/ledger/runs` + `src/client/jobsApi.ts` `listAllRuns` | #3124 — landed |
| Index coverage: unfiltered-list ordering index on `unified_schedules`; recent-read ordering index on `job_run_records` (ordering/seek, not covering — both queries are `SELECT *` over wide rows) | #3124 | `src/data/unifiedScheduleIndexSchema.ts` + `src/data/jobRunRecordIndexSchema.ts` (#2280 pattern) | #3124 — landed |
| Measured before/after (rows scanned, evaluation latency, ledger read latency) | #3124 | PR body measurement table | #3124 — landed |
| Direct `GET /api/schedule/runs` parallel ledger path redirected to the merged read (no client caller; response is now the merged payload + `partial` flag, same envelope) | #3124 | `GET /api/ledger/runs` via shared `readMergedLedgerRuns` in `src/server/routes/trading.ts` | #4203 — landed |
| D1 `job_run_records` recent-read index not added (needs a new migration, never an edit to 0047) | #3124 | — no home — | **Filed #4204 (open)** |
| Tick re-saves every goal on every tick (the dominant tick cost after the scan fix) not changed — writes, not scans; needs its own dirty-check slice | #3124 | — no home — | **Filed #4205 (open)** |

What stays open after S6 (the program does not close with this
slice): the filed sub-issues #3393, #3394, #3314, #3313, #3312 (live
proof only), #3310 (live proof only), #3640–#3645 (unbuilt per owner direction),
#3652 (#4110 landed after S6 — see §9.7), #4124 (open), #3361 (landed — see §9.2); the Phase 2 item
B-T3-07 (goal store → #3123) and the Phase 3 item U-10 (Chat Scheduler
sub-view → #3122). What S6
deliberately does NOT do: no deprecation rename (zero modules
proven retired — see the S6 amendment), no firing-time, cron, or
payload change, no Phase 2/3 build, no build of any filed
sub-issue. Deploy verification, live proof, and the §15 completion
report for #3121 are still owed after S6 merges.


## Feed-run residency and scheduled silence (consolidated verbatim)

# Feed-run residency and scheduled-silence decision (#3992 PR-5)

Issue #3992, PR-5 of 5 — the closing slice of the repair for the #3976
stuck-run incident. PR-1 shipped the timeout catalogue and the race
helper, PR-2 bounded the universe-refresh leg, PR-3 bounded the
provider-fetch legs and the run-record write, PR-4 bounded the run as a
whole. This document records the two questions those PRs deliberately
left open: where a production pipeline/feed run physically executes
(its residency), and why the scheduled firings in the incident window
left no records (the scheduled silence).

**Amended by #4171 (2026-11-27).** The follow-up issue "Workflow-residency activation for pipeline runs" activated workflow residency
for feed runs after the #3992 hang fix landed and its live
verification showed feed dispatches still wedging in the host. The
Decision, Evidence, Why not move, and Consequences sections below
record the activated state; the scheduled-silence mechanism section
stands as written, with its firing path updated to the workflow
dispatch. This document is pinned by
`tests/feed_residency_decision_3992.test.ts`. Change the code, change
this document in the same PR.

**Amended by #6715 (2026-11-27).** Residency selection is
configuration, not a one-way code guard: workflow/R2 remains the
preferred default, host/R1 and in-memory/R3 are selectable through
`FEED_JOB_RESIDENCY`, and the #4171 host refusal is superseded.
Queued HTTP delivery starts the dispatch in the configured
residency before the async wrapper is claimed, so executor death
after claim cannot silently lose the start.

**Amended by #6796 (2026-11-29, SupraFlo R2 parity slice A1).**
The control plane moved off the ScheduledAgent DO: dispatch
(panel, schedule, Copilot) now enters through the Worker-side
dispatcher (`getPipelineDispatcher`,
`src/agents/pipelineDispatcher.ts`), which calls the same
ctx-taking module verbs the DO methods delegate to — the DO
remains for agent work (goals, heartbeat, orphan settlement)
but dispatches nothing. Non-feed pipeline jobs and chains now
execute in workflow residency by default, selected by
`PIPELINE_JOB_RESIDENCY` (`workflow` R2 default, `host` R1,
`in-memory` R3); feed behaviour is unchanged. The scheduled
firing moved with it: the Worker `*/30` cron tick
(`fireDuePipelineSchedules`) fires due specs from the same
spec set the Think declarations used to carry, and the DO's
`getScheduledTasks` returns `{}` so nothing double-fires.
The residency management UX is a follow-up, not this slice.

## Decision

**ACTIVATE (feed jobs).** Feed jobs execute in workflow residency by default.
Dispatch (panel, schedule, Copilot) enters through the
Worker-side pipeline dispatcher (`getPipelineDispatcher`,
`src/agents/pipelineDispatcher.ts`), which calls the
ctx-taking module verbs in `src/agents/scheduledTasksPipeline.ts`
(the ScheduledAgent DO methods delegate to those same verbs).
The externalized
`FEED_JOB_RESIDENCY` switch selects the residency by configuration:
`workflow` (R2, the preferred default) starts a
`JobPipelineWorkflow` instance; `host` (R1) dispatches through the
Worker-side control plane over the same D1 stores; `in-memory`
(R3) runs only on an explicitly composed in-memory control and
refuses by name where no such control is composed. In every
residency the dispatcher awaits that specific dispatch's outcome, and a
dispatch creates its run durably or refuses by name.

Non-feed pipeline jobs and composed chains execute in workflow
residency by default since #6796, selected by the externalized
`PIPELINE_JOB_RESIDENCY` switch (`workflow` R2 default, `host` R1,
`in-memory` R3) — the same dispatch widening, the same D1 stores.
Feed jobs never read `PIPELINE_JOB_RESIDENCY`: their resolver reads
`FEED_` only. The legacy
`screener.feed` step retires separately with slice 7 (#5828); this
decision covers pipeline feed jobs only.

The `JOB_PIPELINE_WORKFLOW` binding's concurrency limit is sized
for simultaneous multi-user invocations (32: the 25 registered feed
jobs plus headroom for resume/retry/replay instances), superseding
the #4213 limit of 1 for this binding. Same-job duplicates stay
serialized by the engine's atomic dispatch claim
(`job_already_running`); instances beyond the limit queue.

## Evidence

Every claim below was re-verified against the tree this document
ships in; the greps are stated so the check is repeatable.

- **The trigger fired.** The #3992 hang fix merged (PR #6700) and
  deployed, but live verification on 2026-11-27 showed feed
  dispatches still wedging in the host (background feed-run jobs
  stuck `running`, the Data Providers panel never answering, no new
  run-ledger record). That is the revisit trigger this document
  named — production run losses attributable to the host residency —
  so #4171 activated the workflow residency for feed runs.
- **The feed-outcome boundary is closed.** The workflow deps builder
  (`createJobPipelineWorkflowDeps`,
  `src/workflows/jobPipelineWorkflow.ts`) now carries the feed
  run-settled observer through the ONE env wiring both residencies
  share (`src/services/feedRunSettledObserverWiring.ts`): a
  workflow-resident feed run reads its own feed record back through
  the same dataset adapter and writes its Job outcomes row through
  the same Orchestrator door as a host-resident run did. Parity is
  pinned by `tests/feed_workflow_residency_4171.test.ts` (dataset
  records, run records, surface views, and outcome rows match
  across residencies).
- **The dispatch facts ride the payload.** The workflow payload
  carries the acting user login, the firing schedule id, the
  operation (run / resume / retry / stage actions / replays), and
  the #6584 provenance carrier, so per-login providers resolve
  exactly as at the host door and the terminal record joins to its
  schedule. The door awaits the specific workflow instance it
  started (status read through `readManagedWorkflowStatus`), so
  simultaneous dispatches by the same user, other users, or other
  tenants never read one another's outcomes.
- **Host eviction losses are settled and named, not silent (#4002).**
  `ScheduledAgent.onStart` calls `settleOrphanedPipelineRuns`, which
  delegates to `JobPipelineControl.settleOrphanedRuns`: every
  host-resident instance still marked `running` when the host
  starts is settled as failed with a named orphan error, a terminal
  run record, and a published transition. Workflow-resident
  instances (stamped with a workflow instance id) are skipped —
  their executor is the workflow, which survives the host restart
  and settles or replays the run itself. Pinned by
  `tests/pipeline_orphan_settle_4002.test.ts`,
  `tests/pipeline_orphan_settle_host_4002.test.ts`, and
  `tests/feed_workflow_residency_4171.test.ts`.
- **The #3992 bounds are residency-independent.** PR-1's catalogue
  (`FEED_JOB_TIMEOUTS`, `src/services/feedJobTimeouts.ts`), PR-2/PR-3's
  leg races (the runners in `src/services/feedJobs.ts`), and PR-4's
  whole-execution race (settling failed with
  `FEED_DEADLINE_EXCEEDED` past `FEED_JOB_TIMEOUTS.executionMs` =
  240s) all live in the shared engine and the shared composed step
  registry that both residencies build. Both deps builders resolve
  the same env-knobbed execution deadline and stage timeout, so the
  bounds are identical in both residencies.
- **The executor backstop is unchanged.** The manual Run-now path
  rides the async-job executor, whose own defences sit behind the
  pipeline bounds: the max-runtime execution deadline
  (`createExecutionDeadline`, `src/agents/orchestrator/asyncJobs.ts`;
  `ASYNC_JOB_MAX_RUNTIME_MINUTES`, default 90 minutes) plus the
  heartbeat/stale reap (#3907, same file). Nothing in this decision
  touches them; they remain the designed backstop, two orders of
  magnitude above the 240s pipeline bound.

## Why not move

This section recorded why the residency stayed put before #4171;
each reason is answered by the activation, in order:

- **"What moving would buy is small" — no longer true.** The
  bounded-run argument held while host losses were named failures
  the operator could re-run. The 2026-11-27 live verification
  showed the failure mode is worse: dispatches wedge inside the
  host and the surfaces that would name the failure never answer.
  Durable workflow execution removes the run from the host whose
  liveness the surfaces depend on.
- **"The outcome surface is host-shaped" — closed first.** #4171
  wired the feed run-settled observer into the workflow deps
  through the shared env wiring before any feed dispatch moved, so
  no workflow-resident run settles invisible.
- **"Two residencies means two truths" — one store truth, several
  executors.** Feed jobs have one preferred execution residency
  (workflow/R2) and configuration-selectable alternatives.
  Definitions, instances, run records, and dataset records are
  D1-resident in the workflow and host residencies (#6609), so no
  merge rule is needed: the workflow reads and writes the same
  stores the host reads.
- **"Nothing is foreclosed" — the option was exercised.** The
  provisioned workflow, binding, and start path were activated
  under #4171, the follow-up issue this document named, after its
  prerequisite (the outcome observer) was met.

## Scheduled silence — mechanism

The incident window: after the Nov 9, 2026 09:35 ET run of
`yahoo-nasdaq100-quotes` failed with `FEED_UNIVERSE_MISSING`, the
job's hourly scheduled firings left **no run records at all** until
the Nov 10 deploy — not failures, not successes, nothing.

**The firing path, as it stands.** The Worker `*/30` cron tick
(`fireDuePipelineSchedules`, `src/services/pipelineTick.ts`)
collects the schedule specs (`collectPipelineScheduleSpecs`,
`src/agents/scheduledTasksPipeline.ts`): on a host without the D1
binding it collects nothing with a warn log
(`job_pipeline.schedule_declarations_skipped_no_d1`); otherwise
it builds one spec per registered (job, node) schedule from
`control.registerSchedules` over the ensured definitions, drops
the specs the owner paused or deleted (the D1 unified-schedules
filter), skips a job whose instance is already running/queued,
and dispatches each due spec through `dispatchScheduledPipelineJob`
— for a feed job, to the configured residency (workflow by
default: a `JobPipelineWorkflow` instance carrying the firing's
schedule id and the service login; host/in-memory by
configuration through the control dispatch), and for any other job
to the configured pipeline residency the same way (workflow/R2 by
default since #6796). `ScheduledAgent.getScheduledTasks` returns
`{}`: the Think declarations are gone, so the Worker tick is the
pipeline's only firer and nothing double-fires. The dispatch's
completion is deliberately voided (`.catch(() => undefined)`) at
the firing boundary — a throw there would invite a scheduler
retry double-fire — so **the run's own records are the firing's
only failure surface**. A firing that produces no record is
therefore indistinguishable, from the record surface alone, from
a firing that never happened.

**Candidate mechanisms for the historical window — not discriminable
from code.** Three mechanisms are each consistent with the code that
was live in the window, and the code cannot say which one (or which
combination) produced the silence:

1. **Declarations absent on the then-live host** — if the host that
   owned the schedule had no DO SQLite storage, or its declarations
   never reconciled, there was nothing to fire: no handler ran, so no
   dispatch, no run, no record.
2. **Firings reached the runner and failed before any record existed**
   — pre-#3976, universe hydration lived in the feed *step*, which
   swallowed refresh failures (`.catch(() => undefined)`); a
   cold-universe firing could therefore fail before the runner ever
   reached its `record()` — the failure existed only as a swallowed
   rejection on a voided completion. This is the mechanism #3979
   removed: hydration now lives in the runners
   (`resolveUniverseListWithHydration`, `src/services/feedJobs.ts`),
   which record every failure mode by name
   (`FEED_UNIVERSE_REFRESH_FAILED`, `FEED_REFRESH_TIMEOUT`,
   `FEED_UNIVERSE_MISSING`).
3. **The host was never woken, so no firing occurred** — declarations
   reconcile when the host starts; a host that never started in the
   window declared nothing and fired nothing, leaving the same empty
   record surface as both mechanisms above.

Stating this plainly is part of the decision: the historical window is
**not** retroactively diagnosable, and no claim below pretends
otherwise.

**The live discriminator, going forward.** Since #3979 and PR-1..PR-4,
every firing that reaches dispatch settles and records, or fails by
name: refresh, fetch, and capture legs are bounded and named
(`FEED_REFRESH_TIMEOUT`, `FEED_FETCH_TIMEOUT`, `FEED_CAPTURE_TIMEOUT`),
the whole execution is bounded (`FEED_DEADLINE_EXCEEDED`, 240s), a
host restart settles host-resident orphans by name (#4002), a
workflow-resident run survives the host restart in its workflow, and
a declarations skip is a named warn log rather than an absence. A
future silent window is therefore itself an observable, named event —
declarations skipped, orphan settles, deadline settles — and a
recurrence of *unexplained* silence is a **new incident**,
investigated on its own evidence, not a reopening of this thread.

## Consequences

- **What stays true.** Feed runs execute in workflow residency by
  default, bounded per leg and whole-run, with exactly one terminal outcome
  per run and a truthful busy guard (PR-4). Host restarts settle
  host-resident orphaned runs by name (#4002) and leave
  workflow-resident runs to their workflows. The async-job
  executor's 90-minute deadline and stale reap remain the backstop.
  Non-feed pipeline jobs and chains execute in workflow residency
  by default since #6796 (host by `PIPELINE_JOB_RESIDENCY`).
- **What changed.** The Worker-side dispatcher is the pipeline
  control plane, and the feed executor only when
  `FEED_JOB_RESIDENCY=host` selects R1; #6715 superseded the #4171
  one-way host refusal. #6796 widened the same activation to the
  non-feed families and moved dispatch, the completion intake, and
  the scheduled firing off the ScheduledAgent DO entirely. The
  workflow binding's concurrency is sized at 32 for simultaneous
  multi-user invocations. The activation and the
  configuration-driven selection are pinned by
  `tests/feed_residency_decision_3992.test.ts` and
  `tests/feed_workflow_residency_4171.test.ts` — a future change
  that hardcodes a residency again fails those suites until this
  document is amended in the same PR.
- **Revisit triggers.** Reopen the residency question — through a
  follow-up issue, not ad hoc — when any of these is observed:
  workflow-resident feed losses recurring despite the engine bounds;
  or a requirement for feed runs that must exceed the 240s whole-run
  bound by design. (The third trigger this section used to name —
  the remaining pipeline families needing the same activation —
  was exercised by #6796.)
- **The split.** The activation lives in #4171 ("Workflow-residency activation for pipeline runs", sub-issue of #3992): the observer
  prerequisite, the externalized dispatch switch, the parity pins,
  and the concurrency sizing; #6715 superseded its host-path
  retirement with configuration-driven residency selection. The legacy
  `screener.feed` retirement stays with slice 7 (#5828).

## SupraTik design record (consolidated verbatim)

# SupraTik scheduling design

Program: #7407 (SupraTik delivery programme; epic #6861). Capability:
SupraTik (TekHub-owned, `docs/supra/suprahub.md`). Capability document:
`docs/supra/supratik.md`. Ways: `docs/supra/supraways/supratik-supraway.md`.
This document is the living design record for the scheduling consolidation.
Every slice PR updates the status table below in the same PR that moves code;
a slice that changes the design updates this document first, in that PR.

## Problem

Scheduling lived inside agents. The tick, the callbacks, goal firing,
schedule CRUD, and the schedule stores sat in the OrchestratorAgent and then
the ScheduledAgent Durable Object, with state in DO storage. Schedules could
be created through several paths with unsourced ids, consumers could arm
their own timers, and the Worker schedules handler cannot reach DO storage —
Trigger Now, resume, and fire fail there today (#7594). One capability, a
scattered implementation, and a DO dependency under deterministic work.

## Design principles

1. One of everything: one scheduler, one schedule-creation path, one store,
   one tick engine, one barrel (`@supra/tik` + pin test).
2. A service, never an agent/DO: SupraTik owns when work starts and nothing
   else. Execution, journal, and run records are SupraFlo's; no deterministic
   scheduling code lives in an agent or a Durable Object.
3. D1 only, fail closed: schedule state lives in D1 behind the ScheduleStore
   port; no DO fallback, no KV fallback. A store move creates the D1 tables
   empty — existing rows are not copied.
4. Portable engine, thin host: the tick engine runs behind tick, schedule
   store, run ledger, and budget ports and never calls a DO, reads
   `ctx.storage`, touches an `*_AGENT` binding, or arms an alarm. The host is
   a replaceable adapter; Worker Cron, a Queues consumer, or croner can host
   the same engine with zero engine changes.
5. Move, never copy; deprecate in place, never delete: superseded scheduling
   code stays as `.deprecated.ts` / `@deprecated` pointing at its successor,
   with zero implementation left behind.
6. No behaviour change in move slices: same firings, same records, same
   provenance. Restructuring only; existing tests move with the code.
7. Externalized config: system schedule definitions and loop-settings
   defaults live in config files; chat/UX overrides are stored in D1. No
   hardcoded cadences or defaults in code.
8. Broker/provider neutral: the tenant's broker and data-provider selections
   are recorded on the schedule and used at firing. No broker or provider is
   assumed; there is no silent fallback.
9. Basic guidelines (owner, 2026-12-11): conformance, compliance, alignment;
   SupraHub homes with barrel/alias/registry, ports-only, structure flexible
   for renaming/reorg, all SupraHub folders created/used; libraries and
   frameworks over custom code; V2 API/MCP/services with field-level Zod, one
   schema → API + MCP; Drizzle schema the single source of truth,
   drizzle-kit generate only, never hand-written migrations, no row copies;
   no DO dependence, no deterministic code in agents or DOs; full-stack,
   platform-wide, permanent; deprecation in place (`.deprecated.ts`, zero
   implementation left behind); ADD.md compliance (AOP, OTEL); no hardcoded
   values — externalized/configurable + UX-managed; SupraTik is the only
   scheduling capability and it is a service — never SupraFlo, never an
   agent/DO; capabilities learned from `docs/supra/` and optimized as
   touched. Fleet first. Regression first.

## Structure

Built on main today (`src/supra/supratik/`, landed via #7572 and the
#7606 one-PR thin-agent extraction):

```
src/supra/supratik/
  index.ts                  barrel — only import surface (@supra/tik)
  config/                   host config, audit actor, loop types
  core/                     tick, callbacks, jobs, goals, retention,
                            research, copilot, autopilot, audit,
                            callback execution, goal execution,
                            synthesized, approvals, agentic loop,
                            async-jobs host context, settings,
                            stores, watchdog, onStart, contexts
  ports/                    tick, scheduleStore, runLedger, budget,
                            host (the ScheduledAgent host port)
  adapters/                 d1 (production), do (deprecated, the drain),
                            doHost (thin-agent delegate installer),
                            budget wiring,
                            orchestratorDelegation.deprecated
  doors/                    schedules routes, jobs dispatch, MCP,
                            pipeline, request, research, a2a, nlq,
                            screener
```

The agent file (`src/agents/scheduled-agent.ts`) is a thin Think
wrapper — a few dozen lines delegating every deterministic surface
to this tree through the host port (#7606); it owns no data, logic,
config, or doors. Synthesized records are D1-authoritative (#7617).
Alarm/RPC-invoked service code still executes in the DO isolate
until the firer cutover (#7604), the alarm plane (#7605), and host
retirement (#7607), which remain owner-gated; the dispatcher move
is filed as #7602 and its tick-engine slice merged (#7603).
The filed final state remains #7406: `config/` split by concern and
`core/` split by subdomain; the #7260 import migration is still
ahead. Wiring
outside the tree: the `@supra/tik` alias (tsconfig + vite), the SupraReg
module-binding entry, D1 tables in `src/data/drizzleSchema.ts`, externalized
config (`config/system-schedules.json`), and the Schedules panels.

## SupraWays (consumption contract)

Numbering is capability-scoped (`supratik-SW-<n>`, owner ruling 2026-12-11).
Full definitions: `docs/supra/supraways/supratik-supraway.md`.

### The one-scheduler way (supratik-SW-1)

SupraTik is the only scheduling capability — a service on Workers/D1, never
an agent, never a Durable Object. Every scheduler, trigger, and alarm site
in the platform is registered in the scheduler census; a new site outside
SupraTik fails the census gate until it is dispositioned in the register in
the same PR. Nothing schedules except through SupraTik: a consumer registers
a schedule or asks for a dispatch; it never arms its own timer. Grounded by
the census register and gate (slice 1, PR #7229).

**Intent:** one owner of "when work starts" so cadence, dedup, and evidence
never fork per caller. **Determinism:** deterministic census measurement
over the tree on every run. **Dispatch:** registration-time gate; firings
dispatch through the tick port. **Residency:** Workers/D1; the tick host
adapter is the one remaining DO residency, removed by the dispatcher-move
slice. **Exec mode:** fail closed on an unregistered site. **Attendance:**
unattended; disposition is a reviewed register entry. **Evidence:** the
census register + `tests/scheduler_census_6861.test.ts`.

### The sourced-creation way (supratik-SW-2)

A schedule is created through one path and only with a recorded source —
kind, job identity, arming origin. Generated row ids are minted by the one
helper (`sch_<uuid>`); the unified creators refuse a row with no source; the
heartbeat alarm carries its source at arming and in the display rule.
Legacy rows stored without a source are untouched: creation is refused,
history is never rewritten. Grounded by slice 1 (PR #7229).

**Intent:** every schedule answers "who armed this and why" from its own
record. **Determinism:** deterministic refusal; one id-minting helper.
**Dispatch:** creation doors (UX, API, MCP) converge on the one creator.
**Residency:** D1 schedule store. **Exec mode:** fail closed on a sourceless
create. **Attendance:** unattended; provenance is visible on the record.
**Evidence:** provenance on the schedule record +
`tests/schedule_creation_source_6861.test.ts`.

### The D1-store way (supratik-SW-3)

Schedule state lives in D1 only, behind the ScheduleStore port, and fails
closed when the binding is absent — no DO fallback, no KV fallback, ever.
The DO `unified_schedules` table and the `"goals"` KV key are never read or
written. A store move creates the D1 tables empty; existing rows are not
copied. Grounded by `src/supra/supratik/ports/scheduleStore.ts`; retention
(#7216), options-discovery stores (#7217), and loop settings (#7481) moved
the same way, each with its pin test.

**Intent:** one store of record the Worker can read without a DO hop.
**Determinism:** deterministic fail-closed refusal. **Dispatch:** reads and
writes through the port only. **Residency:** D1. **Exec mode:** throw named
when unbound; never silently degrade to a second store. **Attendance:**
unattended. **Evidence:** the port contract +
`tests/supratik_retention_d1_7216.test.ts`,
`tests/issue_7217_supratik_options_stores.test.ts`,
`tests/supratik_loop_settings_d1_7481.test.ts`.

### The portable-engine way (supratik-SW-4)

The tick engine runs behind ports — tick dispatch, schedule store, run
ledger, budget — and the engine itself never calls a Durable Object, never
reads `ctx.storage`, never touches an `*_AGENT` binding, never arms an
alarm. The host is a thin adapter that wires the ports; the tick port
carries no host identity, so Worker Cron, a Queues consumer, or croner can
host the same engine with zero engine changes. Today the host adapter is
still the ScheduledAgent DO; swapping it is the dispatcher-move slice. The
port discipline is built; the swap is not claimed here. Grounded by the
barrel and ports on main (#7215 via #7572).

**Intent:** the dispatcher is replaceable; scheduling semantics never fork
per host. **Determinism:** same engine, same dispatch list, pinned rider
order, whatever hosts it. **Dispatch:** tick port; a rider with a direct
door runs in process, the rest fall through to the deprecated stub fetch —
named, never silently dropped. **Residency:** engine portable, data in D1,
host residency is the adapter's. **Exec mode:** direct doors first, named
fallback. **Attendance:** unattended. **Evidence:** the port contracts in
`src/supra/supratik/ports/` + `tests/supratik_barrel_7215.test.ts`.

### The barrel way (supratik-SW-5)

Consumers address `@supra/tik`, never a file inside `src/supra/supratik/`.
One barrel, one alias map (tsconfig + vite), one SupraReg module-binding
entry, kept in agreement by pin test; everything inside the tree can be
reorganized behind the barrel without a consumer change. Grounded by
decision 12 (`docs/architecture/solution/single-registry-module-resolution.md`)
as landed in #7215.

**Intent:** one import surface so the capability's internals stay free to
move. **Determinism:** build-time agreement check. **Dispatch:** n/a (build
rule). **Residency:** n/a. **Exec mode:** the pin fails the build on
disagreement or a deep import. **Attendance:** unattended. **Evidence:** the
SupraReg module-binding entry + `tests/supratik_barrel_7215.test.ts`.

## Capabilities used / not used

Used: SupraFlo (execution residency — SupraTik dispatches, SupraFlo runs),
SupraRec (run ledger and firing evidence), SupraReg (barrel module binding),
SupraSet (externalized config), SupraVia (schedule doors), SupraQue
(dispatch signals), SupraWho (identity at the doors).
Not used: SupraTap (ingest — opposite direction), SupraRes (screening —
consumer only), SupraCap / SupraPre (allocation and risk decisions are
never SupraTik's).

## Dispatch parity (#7604/#7605, 2026-12-22)

The Worker firer skips due records Worker dispatch cannot execute (goal operations, retention, watchdogMissedSchedules, runPipelineJobSchedule) WITHOUT claiming them, counted as unhandled; executable set derived from existing callback lists. Cron re-enable remains owner cutover.

## #7734 slice: Worker-cron tick riders direct (2026-12-22)

The Worker tick wires `tickRiderFetch` to `createWorkerTickFetch` (SupraTik core/workerTick.ts) over the one existing `createDirectTickFetch`: reflection, reports-index-backfill, lifecycle digest, and the outcome recorder run in process; adaptation and corpus-sync alone fall through to the Orchestrator stub (named residue, DO data homes; corpus consumes CLO SupraKno doors when landed). Reflection ORM leg has no Worker home yet, resolves undefined counted. Retention entry not swapped (no clean Worker host). Behaviour proof: `tests/supratik_worker_riders_direct_7734.test.ts`. Crons off, no cutover claimed.

## Slice status (updated by every slice PR)

| Slice | State |
|---|---|
| Slice 1 — census gate, heartbeat source, one creation path (#6861) | merged (PR #7229) |
| #7215 — OrchestratorAgent removal, `src/supra/supratik/` tree, barrel | merged (PR #7572); Deploy check, §15, closure outstanding |
| #7216 — retention data to D1 | merged (PR #7516); cutover pending |
| #7217 — options-discovery stores to D1 | merged (PR #7568), issue closed; cutover pending |
| #7218 — D3 job definitions | merged (PR #7246); closure outstanding |
| #7420 — externalized system schedule definitions | merged (PR #7430); Deploy check, §15, closure outstanding |
| #7481 — loop-settings D1 home | merged (PR #7493); Deploy check, §15 outstanding |
| #7491 — coded message for the Worker host-unavailable error | merged (PR #7582); §15, closure outstanding |
| #7424 — watchdog markers to D1 | merged (PR #7599); §15, closure outstanding |
| #7425 — ScreenerAgent Worker door | open, not started |
| #7427 / #7428 / #7429 — externalization follow-ups | open |
| #7492 — routable URLs for Schedules action buttons | covered by #7494 (merged PR #7500); close pending |
| #7584 — feed host-residency leg removal | open; rides on #6796 |
| #7585 — one job catalogue with default schedules | open, filed |
| #7594 — schedules actions work from the Worker handler | open, filed; references #7421 |
| #7406 — full directory move | open; first slice landed, full move ahead |
| #7602 — dispatcher move, tick off the ScheduledAgent DO | filed; #7603 portable goal-tick engine merged (PR #7641); firer cutover (#7604) and host retirement (#7607) pending separate approval |
| #7606 — one-PR thin-agent extraction (#7614–#7622 surfaces, #7617 D1 synthesized records) | this slice: agent file 5,586 lines to a thin wrapper; surfaces extracted verbatim into the folders; isolate execution remains until #7604/#7605/#7607 |
| #7596 — this design record and the SupraWays | merged (PR #7597) |

Merges are sequenced one PR at a time through the Merge Queue, never over
red. A merge is not a deploy: live proof waits for the Deploy run and the
owner's browser instruction, and no live proof is claimed until then.


## #7865 slice: MCP Explorer v2 + folder conformance (2026-12-17)

- MCP Explorer/Search Tools reads GET /api/v2/mcp/catalog (was legacy /api/mcp/catalog); execution and Claude/Cursor config use /mcp/v2 (was /api/mcp). Legacy /mcp, /api/mcp, /api/mcp/catalog remain server-side only until zero-caller proof both ways, then .deprecated.ts superseded-by + archive/ path-mirrored removal. Legacy schedules callers are NOT zero yet (Schedules/Copilot/Autopilot, doors/schedulesHandler.ts, copilotSchedulesWorkerApi.ts, trading.ts) - wiring exceptions pending api_tik/mcp_tik migration.
- Folder audit src/supra/supratik: adapters/ config/ core/ doors/ ports/ index.ts supratikCatalogue.ts conformant (peer catalogue loose). Loose duplicates asyncJobAlarmRetirement.ts, scheduledAgentDoor.ts: zero importers, archived archive/src/supra/supratik/*.deprecated.ts superseded-by core/doors versions.
- Outside-folder census: host wiring/routes/handlers/panels/schema/config/tests remain outside by design; this slice moves none and claims none.


## #7865 slice: v2 MCP metadata from registry (2026-12-17)

SUPRATIK_MCP_TOOL_METADATA is generated directly from SUPRATIK_DOOR_OPERATIONS (name/capability/scope/description) and included in V2_MCP_TOOL_METADATA, so mcp_tik_* tools carry catalogue metadata and scope. No legacy/fallback/indirection added. Field-complete zod input+output, query/body transport, typed outputs, scope enforcement, SupraReg/SupraSet/SupraExp generated UI, legacy bridge/alias removal and schedules exit remain sequential #7865 slices.


## #7865 slice: shared v2 door input transport (2026-12-17)

Shared readDoorInput: body JSON for post/put/patch, query parameters (primitive/JSON coercion, repeated keys) for other methods, wired into supratik/suprapub/supradoc v2 route generators. Invalid JSON returns 400 invalid_json; empty-object masking fallback removed. Typed zod output already parsed per operation; field-complete outputs, scope enforcement, generated UI, legacy removal remain sequential.


## #7865 slice: SupraTik MCP scope declaration (2026-12-17)

registerSupraTikMcpTools declares each operation scope via SupraSec declareToolScope (mcp:read/mcp:write from registry), so scope enforcement resolves mcp_tik_* instead of no declared scope. Caller propagation, field-complete outputs, generated UI, legacy removal remain sequential.

## #7893 slice: Orchestrator onStart evacuation (2026-12-17)

Reconcile/prune are config-change triggered; legacy alarm retirement is gated default-OFF pending inventory proof, removal #7897. Agent onStart is an explicit no-op, pinned by `tests/agent_onstart_empty_7893.test.ts`.

## ScheduledAgent onStart evacuation (#7894)

ScheduledAgent has no onStart legs. The 11 wake legs converted to SupraTik service triggers: runServiceTriggers in src/supra/supratik/core/serviceTriggers.ts, invoked by the cron service schedule before onCron and callable as a config/operator trigger. Tables leg deleted: schedule settings move to D1 unified_schedule_settings (migration 20261217144600_schedule_settings_d1_7894, no-copy, starts empty), schedule tasks in unified_schedules. Async recover/stale/sweep run as one sweep in the service trigger, not duplicated per wake. Heartbeat alarm is interim residue until the SupraTik no-DO alarm plane (#7605); removal condition: alarm plane owns heartbeat, then delete ensureHeartbeatAlarm leg. Fleet pin: ScheduledAgent removed from onStart allowlist. Cutover report required before merge/switch: settings reset to defaults under no-copy, sync DO settings readers are the switch gate.

Sync-reader async refactor (#7899): readSettingRaw/writeSetting are async D1 service calls (unified_schedule_settings via host.bindings.agentDb); per-request ensureScheduleTables removed; no DO schema ensure remains in SupraTik.

Caller migration (#7865): jobsApi schedule/goal/approval callers consume api_tik doors direct; legacy schedules/MCP exit follows after caller migration, DO residue after that. Coordinate #7794 command-registry owners, no duplicate.

## #7865 legacy MCP endpoint exit (2026-12-18)

Legacy MCP endpoints /mcp, /api/mcp and /api/mcp/catalog are removed, including the platform-mcp-alias catalogue entry. The unified MCP surface is /mcp/v2 with catalogue GET /api/v2/mcp/catalog; /mcp/scanner* remains the paid scanner surface. The v2 catalogue/dispatch still use the legacy command-layer handler and buildMcpCatalog, coordinated with #7794 owners without duplication. Legacy schedules handler/routes/tools and DO residue remain sequential follow-on slices.

## #7865 legacy schedules jobsApi doors (2026-12-18)

New api_tik doors: schedule_tick_list, schedule_bulk_action, schedule_cancel, schedule_operation_list, goal_builtin_list, system_list, callback_list, workflow_stage_create, system_trigger. jobsApi consumes them direct; no legacy schedule paths remain in jobsApi. Legacy handler/routes/tools archive, bridge/command #7794, and DO residue remain sequential follow-ons.

## #7865 legacy schedules handler archive slice (2026-12-18)

New api_tik doors schedule_flags_get and schedule_flags_update; ScheduleChannelFlagsPanel, StockHub, WorkflowDefinitionFlow, and StrategyDiscoveryPanel consume api_tik direct. Remaining legacy schedules callers plainly: ScheduleControlsPanel controls (DO storage, DO-residue slice), legacy handler/routes/copilot bridge until controls and bridge exit. Handler archive follows zero-caller proof after those.

## #7865 schedule controls D1 doors (2026-12-18)

New api_tik doors schedule_controls_get and schedule_controls_update backed by D1 unified_schedule_settings via async controls variants; ScheduleControlsPanel consumes api_tik direct, no DO storage for controls. Remaining legacy schedules: handler/routes/copilot bridge archive after zero-caller proof, then bridge/command #7794, DO residue.

## #7865 legacy schedules routes archive (2026-12-18)

Legacy /api/schedules and /api/schedule route registrations removed: schedulesRunsRoutes archived path-mirrored as .deprecated.ts, trading schedule dispatch and copilot bridge /schedules branch removed. SupraTik api_tik_* doors are the only schedule surface. Handler helpers remain for orchestrator/workflow callers until extraction; then handler archive.

## #7979 autopilot service + close-out ratchet (2026-12-20)

Design: deterministic autopilot/trading policy is a Worker service consumed over existing doors (Worker autopilot handler, SupraTik monthly evaluation); agents hold no autopilot state, tables, or storage ports. Alarm plane stays SupraTik-only; shim deletion is gated on zero-inventory proof, not on code removal. Close-out pin ratchets remaining Orchestrator DO counts to zero as parallel extraction PRs merge.


Dispatch parity (#7604/#7605): the Worker firer skips due records Worker dispatch cannot execute (goal operations, retention, watchdogMissedSchedules, runPipelineJobSchedule) WITHOUT claiming them, counted as unhandled; executable set derived from existing callback lists. Cron re-enable remains owner cutover.
## DO-exit programme 2026-12-21 (#7585 slice)

One job catalogue: `config/job-catalogue.json` now states nightly-research at its seeded nightly interval `tests/supratik_one_job_catalogue_7585.test.ts` derives the invariant from the config files (SW-23, no hand-maintained counts) that every system duty and builtin goal resolves to exactly one catalogue entry with the same default. Residue: system-schedules/builtin-goals remain seed sources until derived readers land; tick riders and discrete jobs are not yet catalogue entries; DO binding/host/firer/alarm exit (#7604/#7605/#7607) not yet done.

## #7865 archive-the-rest slice (2026-12-22)

Zero-caller deprecated cluster archived path-mirrored, never deleted:
`archive/src/client/scheduleApi.deprecated.ts`,
`archive/src/services/scheduleManagement.deprecated.ts`,
`archive/src/data/pausedSchedulePorts.deprecated.ts`,
`archive/src/data/inMemoryPausedScheduleAdapter.deprecated.ts`,
`archive/src/data/doSqlitePausedScheduleAdapter.deprecated.ts`.
Superseded by api_tik_/mcp_tik_ doors, jobsApi, unified_schedules D1.
Residue: handler/workerHandler (CPO #7793 command layer, tests only in src),
orchestratorDelegation (live delegates), schedules handler helpers (live
orchestrator/workflow callers), DO host/binding (live callers) — archive
only on zero-caller proof, callers migrated same PR.

## Move slice D — meshDoors/handler home (#8306, 2026-12-23)

- `goalScheduleService` → `src/supra/supratik/core/goalScheduleService.ts`; `scheduledA2aDispatch` → `src/supra/supratik/doors/scheduledA2aDispatch.ts`; schedules handler + helpers → `src/supra/supratik/doors/schedulesHandler.ts`; scheduled-goal mesh door section extracted from `meshDoors.ts` → `src/supra/supratik/doors/scheduledGoalsDoor.ts`. Old paths archived path-mirrored as `.deprecated.ts`; external consumers use `@supra/tik`, client uses `api_tik_*` doors.
- Consumed: CPO #7793 (no command/interaction layer added; existing command file only repoints its import) and CBO #8193 (non-SupraTik meshDoors families stay for 6c-1+).
- Goal-store reconciliation gap (named, not swapped): `api_tik_goal_*` executor uses the tikGoal store while the goal service/handler/mesh goal door use `unified_schedules` kind='goal'; reconciling them (incl. legacy client schedule-create payloads) is its own build under #8306 follow-up, not a silent rewire in this move.

## Data-ports home move (2026-12-23, programme #7675)

The unified schedule store/ports/adapters, schedule settings
(unified_schedule_settings + agent loop settings), tick history,
pending schedule approvals, the tikGoal store, and the chain
schedule ports/projection/authority/status door moved from
`src/data/` (loop-settings definition from `src/services/`) into
`src/supra/supratik/{ports,adapters,config,core,doors}/`.
Production consumers outside the capability consume them only
through the `@supra/tik` barrel; capability-internal consumers use
relative imports. Old paths are archived path-mirrored as
`.deprecated.ts` with superseded-by headers, zero callers both
ways, never deleted. No behaviour, schema, table, door name or
scope change; D1 tables and the drizzle schema home are unchanged.
Proof: `tests/supratik_data_ports_home.test.ts`.

Client-reachable consumers address the `@supra/tik/data-ports` subpath door (same moved units, no DO-host/core-jobs barrel surface) so `cloudflare:workers` stays out of the browser bundle; server consumers keep `@supra/tik`.
## Move slice C — #8303 — orchestrator schedule* into the capability home (2026-12-23)

Moved into `src/supra/supratik/` (barrel-exported, import-path lines
only, no behaviour change): `core/scheduleCallbacks.ts` (callback
allow-lists), `core/scheduleCallbackRunRecords.ts` (per-run recording),
`core/scheduleWatchdog.ts` (missed-schedule sweep),
`core/schedulerCensus.ts` and `core/alarmInventory.ts` (the two
registers), `core/scheduleBindingGuard.ts` (fire-time binding guard),
`core/agentScheduleExecutor.ts` (executor deps); `doors/scheduledA2aDispatch.ts` (scheduled A2A dispatch) had already landed with slice D and is verified in the home. Split:
the callback outcome/broker/dispatch-stub contract types extracted
from the rider file into `core/scheduleCallbackTypes.ts`; the rider
callback bodies (`scheduledCallbacks.ts`), the Stock Copilot cycle
(`scheduledTasksCopilot.ts`), the strategy-scan observe declaration
(`scheduledTasksObserve.ts`), and schedule maintenance with the
screener execution context (`scheduleMaintenance.ts`) stay with
their owners — SupraTik owns when/record/dispatch, owners own what
fires. Host `src/agents/scheduled-agent.ts` unchanged at 49 lines;
capability home 79 files / 18,512 lines to 87 files / 21,258 lines on latest main (rebased over slices D and data-ports, which had already landed `doors/scheduledA2aDispatch.ts` and the data ports). Residue: maintenance arming arms and
the binding guard's screener-login resolver remain owner-side imports
until the maintenance split; DO binding/host retirement unchanged
(#7607).

DO batch extraction (#8143): budget guard allowlist now consumed from the Payments Worker executor; no PaymentsAgent DO stub in the SupraTik budget path.
Legacy batch #8142 (2026-12-23): canonical-home cutover of the final 20 deprecated-in-src files (import rewires only in this capability surfaces; bodies unchanged, deprecated copies archived path-mirrored, pin 20 -> 0).

Declared-task observe split (#7406): generic declared-task seeding/filtering and occurrence recording moved into `core/declaredTaskObserve.ts` behind the barrel; the strategy-scan product declaration (task, schedule, screener context gate, audit) stays in `src/agents/orchestrator/scheduledTasksObserve.ts` (180 to 131 lines), delegating to SupraTik. Host `src/agents/scheduled-agent.ts` unchanged at 49 lines. Behaviour unchanged: observe-only, stored row is source of truth, paused/deleted tasks stay undeclared.
## Schema home (#7895)

SupraTik tables live in the per-capability schema file
`src/data/schema/opshub/supratik.ts` behind the
`src/data/drizzleSchema.ts` barrel.

## Conformance completion (#8446) — import-path/consumption only, semantics unchanged.


Research DO exit (#8468): consumption/import-path only for this capability — SupraRes executor successor, semantics unchanged.

## ScheduledAgent DO exit — Worker host (#8473, 2026-12-24)

Goal trigger (mesh goal door, agent schedule executor), firer
`__goal` dispatch, A2A `scheduled`, and the Orchestrator
callback/schedule/maintenance/watchdog shims now execute on the
Worker SupraTik runtime (`adapters/workerHost.ts`: env + D1 +
D1 alarms behind the existing host port) over the one service
composition (`adapters/serviceRuntime.ts`, shared with the DO
adapter — no second implementation). Derived census: zero
`SCHEDULED_AGENT` binding reads in `src/` outside the Env type
(`tests/supratik_worker_host_8473.test.ts`). Think turn legs
(agentic-loop goals) and sync DO SQL fail closed by name on the
Worker host. Remaining residency, not claimed complete: the
`SCHEDULED_AGENT` binding + `ScheduledAgent` class export +
`adapters/doHost.ts` + `doors/scheduledAgentDoor.ts` still exist
for the unrewired surfaces (Think turn hosting, request/NLQ
host surfaces, test doubles constructing the class); binding
deletion (wrangler `deleted_classes`) follows zero-caller proof
under #8494. Deploy held, crons off — merged is not live-proven.

## ScheduledAgent binding deletion (#8494, 2026-12-25)

`SCHEDULED_AGENT` binding, `ScheduledAgent` class, `adapters/doHost.ts`, and `doors/scheduledAgentDoor.ts` are retired to path-mirrored archive; wrangler migration v24 `deleted_classes: ["ScheduledAgent"]`. Scheduling executes only on the Worker SupraTik runtime (#8473). Think agentic-loop turns fail closed by name on the Worker host. No data migration — DO rows abandoned. Deploy held — merged is not live-proven.

Schedule-maintenance split (#7406): the generic maintenance lifecycle — legacy migration sweep, unowned-baseline removal, unified-store adoption/record saving, IV record ensure, blank-broker repair sweep, and strategy-scan arm/adopt — moved into `core/scheduleMaintenance.ts` behind the barrel Facade. Gang of Four patterns named in code: Facade (barrel), Template Method (arm/adopt skeleton in `ensureStrategyScanSchedule`), Strategy (`BaselineRecordBuilderStrategy` per baseline kind; product `BaselineBindingStrategy` for broker binding/payload), Adapter (D1 unified-schedule ports adapted to `ScheduleStore`, unbound AGENT_DB adapts to null), Observer (`deps.audit` notification sink). Product screener execution context, storage keys, cron alias, and broker binding stay in `src/agents/orchestrator/scheduleMaintenance.ts` (954 to 207 lines), delegating to SupraTik. ScheduledAgent host retired on main (#8473); no host file touched. Behaviour unchanged: stored callback strings, storage keys, log events, audit types, and payload/record shapes identical. COO owns SupraTik; CFO optimizing. SOLID: single-responsibility core vs product binding, open/closed via Strategy, Liskov-substitutable ScheduleStore adapters, interface-segregated ports, dependency inversion on ports not D1. GRASP: Information Expert (maintenance owns lifecycle), Creator (baseline builders), Controller (Facade barrel), Low Coupling/High Cohesion (product stays orchestrator), Polymorphism (Strategy), Indirection (ports), Protected Variations (adapter null-store).
NLQ scheduling port split (#7406 slice B): `nlqSchedulingPort` (Adapter pattern: SDK scheduler surface adapted to the NLQ executor's `NLQSchedulingPort`) and `ScheduledAgentScheduleStub` (Proxy pattern: typed remote scheduler stub) moved from `src/agents/orchestrator/nlqPorts.ts` (1228 to 1180 lines) into `src/supra/supratik/ports/nlqScheduling.ts`, exported only through the `@supra/tik` Facade barrel; external callers consume the barrel, SupraTik-internal callers the relative port. Stock-screen and social-brief product ports stay in the orchestrator. No legacy re-export shim remains. Host retired on main (#8473). Behaviour unchanged. SOLID: SRP port vs product ports, OCP new adapters, LSP stub substitutable for port, ISP narrow NLQSchedulingPort, DIP executor depends on port. GRASP: Information Expert, Controller Facade, Low Coupling/High Cohesion, Polymorphism, Indirection, Protected Variations.
## Stub-caller exit: cron record, retention, adaptation (#8559)

Same slice as `docs/supra/supratik.md` (#8559): cron dispatch
record, retention, and watchdog audit execute in the Worker over
D1; adaptation rider in process; corpus-sync named blocker
(`CORPUS_SYNC_NO_WORKER_HOME`, DO blob KV record store, no D1
adapter). No second implementation — the same record writer,
schedules handler, and audit port the routes already called.
Deploy held — merged is not live-proven.

Residual Orchestrator derefs (#8628): SupraTik dispatch, copilot,
options, expiry, reminder, async-job and ledger sweep run direct
on the Worker runtime over D1; delegation adapter archived;
trigger-retention served by the schedules handler. Binding/class
deletion stays #8485. Deploy held — merged is not live-proven.

## OrchestratorAgent DO exit — final deletion (#8485)

Scheduling for the retired OrchestratorAgent is served by the
SupraTik Worker runtime over D1 (host schedule surface delegates to
`createWorkerScheduledRuntime`); the research door reads
`RESEARCH_TASK_HEARTBEAT_MS` from the Worker host. Wrangler v25
deletes the last DO class; zero DO bindings remain. Deploy held —
merged is not live-proven.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 5 file(s) under `src/supra/supratik/`
(adapters/serviceRuntime.ts, config/catalogue.ts, doors/research.ts, index.ts, seeds/index.ts). Seed definitions live in `src/supra/supratik/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

Gateway #8769: operations defined once with `defineOperation`, API+MCP through the one Hono middleware gateway (`registerApiOperations`/`registerMcpOperations`); baseline `docs/architecture/standards/suprahub-development-process.md`.
