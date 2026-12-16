# #7523 — decisions from the 2026-12-10 voice call (owner-directed)

Every decision below must be carried into the PR body (and the §15 completion
report). This is the record the owner asked for: all discussion, all
decisions, all items. Do not paraphrase away the substance.

## 1. Design: seed-plus-fallback, not the #7422 file-first switch
- The D1 cache is created by a pre-deployment seed job from the files.
- No runtime code loads definition data into the database.
- Runtime reads are DB-first with file fallback; an emptied DB never fails a run.
- #7422 (file-first switch) already landed on main — do not rebuild it; state
  this in the PR body.

## 2. Module pattern: SW-45 Consume (latest main is the authority)
- SupraWay SW-45: one barrel per capability (index.ts) + one alias map
  (tsconfig paths @supra/*) + one registry (SupraReg). Deep relative imports
  forbidden, lint-enforced.
- Verified on latest main tip c656f8bd7df6: @supra/via, @supra/tap,
  @supra/tap/commands, @supra/tap/registry, @supra/flo all exist and point at
  real barrels. SupraTap already exists with feed/index.ts as its barrel.
- The owner's "no one barrel" meant no SINGLE global barrel — one barrel PER
  capability is the pattern. Follow SW-45; reuse the existing alias map.
- Correction recorded on the call: the assistant first stated a barrel from a
  proposed design doc, then over-corrected to "no barrel" from a stale Dec 9
  clone. Both were wrong. Never report a pattern as non-existent from a stale
  clone — verify against latest main and the SupraWays first.

## 3. Capability folders: all eight touched
- Create src/supra/<capability>/ for every capability this change touches:
  SupraTap, SupraFlo, SupraTik, SupraRec, SupraReg, SupraSet, SupraWho,
  SupraSec — each per the suprahub.md §4 standard layout, holding that
  capability's part of this change.

## 4. Ownership: seeds are SupraTap
- Seed files live in src/supra/supratap/seeds/ — providers and feed
  definitions are what SupraTap owns.
- Registered in SupraReg (one logical name per seed area), config resolved
  via SupraSet, accessed via SupraVia (the @ alias indirection).
- SupraFlo runs the seeding job; SupraTik schedules it; SupraRec records one
  ledger row per run; SupraWho/SupraSec cover identity and auth on dispatch.

## 5. When seeds populate the database (three triggers only)
- At deploy, as a post-deploy pipeline step after "Deploy Worker", before the
  platform serves traffic.
- On schedule via SupraTik for drift repair (cadence proposed daily — open
  owner item).
- On demand from the UX (Feed Jobs config surface).
- The seed job runs on SupraFlo (R2 residency), one ledger row per run. Not a
  one-time job (SW-56), not a migration, not a runtime ensure.

## 6. No runtime writes to the database
- Seed constants in code (DEFAULT_PROVIDER_SEEDS etc.) become seed FILES —
  data in files, not constants in executable code.
- Every runtime path that writes seed data into D1 comes out and moves into
  the seed job: the ensure branch's defineJob writes and the agent/DO
  bootstrap callers (screener-agent.ts, shardExecutors.ts,
  unifiedOptionsService.ts, platformHistory.ts — re-verify on current main).
  List each one in the PR body. Anything that cannot be re-pointed gets its
  own sub-issue, not silent inclusion.
- Runtime file fallback stays as read-only in-memory composition for that run,
  never a DB write.
- Migration 0007 SQL stays the deploy-time DDL path for the same rows; the
  seeding job is the runtime/drift-repair path from the one file catalogue.

## 7. Parameterization: hardcoded feed entries come out
- FEED_PIPELINE_CATALOG hardcodes one entry per (source, universe, dataset)
  triple (yahoo-nasdaq100/sp100/sp500/dow/sp400/sector-energy-quotes, etc. —
  the 19 quotes entries #7414 names).
- The job becomes one parameterized job per source-dataset with
  source/universe/dataset as run inputs (reuse the #6682 run-input shape).
- The seed files list which feed jobs exist; the UI offers them from the
  seeded list.
- #7411 (parent programme) and #7414 linked as related; #7414 becomes
  close-out/verification of this work, not a second implementation. No
  parallel parameterized job alongside the hardcoded entries — one job, the
  hardcoded entries retire in this PR.

## 8. UX: one single page, dropdowns, no flat list
- No flat list of 28 feed jobs. One single page: data-provider dropdown,
  then job-type dropdown, run the chosen job from that same page, result
  shown on that same page.
- Dropdown options are data-driven from the seeded list. Use the standardized
  picker — no custom select, no second picker.
- #7417 (feed-job surfacing) linked as related; this UX lands here per owner
  direction.

## 9. Full-stack: typed client + field-level Zod
- Every API this change touches uses createPlatformApiClient (openapi-fetch),
  never hc or apiFetch. The feed/data-provider UI surfaces migrate in this
  change, not left to #7390.
- Field-level Zod schemas (the strictest form) on every route; no untyped
  JSON. Bridged legacy routes get descriptive schemas (Phase A, no new
  refusals); the new seeding-trigger route is strict from day one.

## 10. R2 only, no DO calls; DO deprecation in the path
- All code runs on R2; nothing wanders to DO; no DO call in the
  feed/data-provider path.
- Deprecate in place (.deprecated.ts, @deprecated marker, deprecations.md
  entry): doSqliteProviderConfigAdapter, doSqliteProviderCaptureAdapter (D1
  replacement exists), doSqliteFeedSnapshotAdapter.
- No D1 snapshot adapter exists — file that as a separate sub-issue in the
  PR's loose-ends register; do not build it here.

## 11. What this PR enables — and what it does not
- Enables: all 5 providers and all 28 jobs listed with honest state; every
  job runnable from UI / MCP run_feed_job / REST; empty-DB runs fall back to
  file; deploy seeds before serving traffic.
- Does NOT enable: provider fetch success (Alpaca 0/25 is #7316, separate);
  per-job live proof (#7415, one live run per job with non-null snapshot and
  one ledger row, still owed after this); catalogue collapse to ~10 jobs is
  #7411 follow-on work, not this PR.
- Live verification is blocked until the deploy pause lifts; the merge must
  never be described as Deploy-verified.

## 12. Delivery rules for this PR
- Branch issue-7523-one-seeding-place from the current main tip; one ready
  PR, never draft. Builder does not merge; merge clicks belong to the lane.
- PR body carries literal `Process documentation impact:`,
  `Out of scope:`, `Reuse class: enhancement`, `Dependencies:` lines, parent
  #7411, `Fixes #7523`, related #7422 + #7330 + #7272 + #7388 + #7390 +
  #7414 + #7417, hashtag #CAIO-quns, changelog fragment
  `changelog.d/7523-one-seeding-place.md`.
- Stale-copy check before writing code; TDD red→green; Tier 1 +
  pin suites on the rebased head.
- GitHub connector file writes returned 403 since 2026-12-09 ~01:48 UTC. If
  a snapshot push fails 403, do not loop retries — report the exact error and
  the local branch state for routing through the GitHub UI.

## 13. Owner decisions added 2026-12-10 18:46 EST (after the build stopped)
- **Monthly default schedule, platform-wide.** The default schedule for ANY
  job in the platform is monthly. No scheduled job may have a default schedule
  shorter than monthly. This supersedes the earlier "propose daily" for the
  seeding job's drift-repair cadence — the seeding job's schedule is monthly.
- **Run Now trigger.** Every job gets a trigger button to run it now,
  alongside its monthly default schedule.
- **Who can trigger the re-seed.** Platform admins and tenant admins.
- **Scope: all feed-job-related work is in this PR.** Anything related to the
  feed jobs folds into this PR, so we do not revisit it after. That covers
  #7413 (outcome-code convergence), #7416 (config externalization), #7316
  (Alpaca fetch fix), plus the adjacent in-list items from §11. #7415 live
  proof stays follow-on verification — it cannot run until Deploy resumes.

## 15. Owner direction 2026-12-10 18:48 EST — SupraTik is the ONE scheduler
- Do NOT create schedules anywhere else. All feed-job schedules live in
  SupraTik only — no schedule controls on the feed job itself or anywhere
  else in the platform.
- The SupraTik page gets the feed-scheduling surface: a feeds filter
  ("all feeds") and bulk buttons "pause all feeds" and "run all feeds".
- Feed jobs are schedulable from one and only one place: SupraTik.
- The per-job Run Now button is immediate execution, not a schedule — it
  stays on the single job page; every schedule control (create/edit/pause a
  schedule, bulk pause) lives only in SupraTik.

## 14. Build status at 2026-12-10 18:45 EST (builder report)
- BLOCKED on a fresh execution-risk flag after `git fetch origin main` in
  ~/workspace/cfagent-7422-file-first. Stopped before any code writes: no
  branch changes, no Tier 1, no PR, no sub-issues filed. Needs a NEW explicit
  owner "proceed despite the check" for this flag; the 18:33 go does not
  cover it.
- Verified before stopping: tip c656f8bd7df6 unchanged; survey-tip diff is
  only the 8 #6578 workflow-race files, no src/ changes, survey findings
  stand; stale-copy check OK on all 21 files checked (no regression);
  catalogue 28 entries, 19 quotes entries (16 Yahoo + alpaca/etrade/public
  nasdaq100); parameterization mechanism already exists
  (`resolveRunUniverse` + `parameterizedUniverse: true`, #3930/#5955) so the
  collapse is retiring the 15 fixed-universe quotes jobs and keeping 13
  parameterized ones (4 quotes + 3 gap-fillers + 3 options-chains + 3
  universe jobs).
- Branch `issue-7523-one-seeding-place` exists at c656f8bd7df6; no PR exists.
- Decisions record (§1–12) was read by the builder and will go into the PR
  body and §15 verbatim in substance when the build resumes.

## 16. 2026-12-11 discussion and decisions (owner, main chat)

### 16.1 D1 bound-parameter failure — root cause and settled fix
- Feed job fails before provider fetch when universe missing/stale: inline hydration inserts every index member in ONE D1 statement. Nasdaq-100 101 tickers (100 companies; GOOGL+GOOG) x 6 columns = 606 bound parameters; D1 limit 100 per statement (Cloudflare published). Caused by 3NF normalization (#7279/#6116): members_json (1 parameter) became mas_index_members with unbounded multi-row Drizzle insert, dmlEntries.ts ~283. No limit variable exists in code; `maxBoundParameters`/`insertRowsPerStatement` were invented proposal names, corrected in chat. Chunking at 16 rows rejected: zero margin, breaks when columns added.
- Settled: ONE ROW PER INSERT STATEMENT, all statements in same atomic db.batch() (batch = one query, one transaction; 102 rows Nasdaq-100, ~3,001 Russell 3000; D1 30s query duration is Cloudflare's). No config knob, no artificial limits (owner 2026-12-11).
- Other sites: identity attribute index bulk insert dmlEntries.ts ~725; run-record prune binds 101 parameters at cap 100 (d1JobRunRecordAdapter pruneToCap) — rewrite by subquery. Census pin forbidding unbounded .values(array)/inArray in data layer, catalogue + inline. Tests 101 and 3,000 members.
- Drizzle does not chunk D1 inserts; orm-d1 rejected for three call sites. Two D1 access paths exist (DML catalogue executeDml + inline Drizzle); bug was inside catalogue, so catalogue-only is not the fix. One data-access path = CDO programme (#7276/#7277).

### 16.2 Feed jobs shape (clarified, unchanged)
- Not one job pulling any data: 13 parameterized jobs, one per source x dataset, universe as run input (4 quotes, 3 gap-fillers, 3 chains, 3 universe refresh). Three main files: feedJobs.ts runners, indexListJob.ts (still src/services), feedPipelineJobs.ts catalogue.
- Index tables: mas_index_lists header + mas_index_members detail, all universes share. Refresh: weekly Wikipedia schedule on main (flagged vs monthly-default rule), freshness caps 10d/3d, inline hydration on stale.

### 16.3 SupraTap separation programme — FILE ONLY (#7553)
- Owner: "just file the issue for now and let's come back to it after the feed job issue is resolved." Filed #7553 2026-12-11. No build.
- All data files into SupraTap; neutral code neutral in name/shape (QuoteResult = ETradeQuote | ... is the defect); MCP machinery generic, not Public-specific; etrade.ts split (data reads stay, broker to SupraExe, screener out); marketDataResearch split per provider.
- Eight data types separated: listings, index membership, universe (our selection, today conflated in IndexId), quotes, bars, fundamentals, news/sentiment, options chains. Each its own SupraFlo job; dependencies declared, engine runs missing/stale upstream visibly; no discrete jobs, no inline hydration. Index refresh already SupraFlo feed.universe; discrete executor deprecated.
- Configuration in ONE place aligned with SupraHub (owner 2026-12-11): src/supra/supratap/config/, seed data to D1, UX-manageable, one resolution path, code logic only. Census: 7 places for feed path alone (feedJobTimeouts, FEED_JOB_DEFAULTS in pipeline file, feedJobConfig inline fallbacks, config ports, indexMembership, jobRunRecordPorts cap 100, d1FeedDatasetAdapter keep 10). Leg deadlines 30/60/30/240/120s are ours (#3992 hang detectors), sized by guess; no artificial limits.
- datasets/ folder added (owner correction): d1FeedDatasetAdapter kept under supratap/datasets/{ports,adapters,core}. Its defects: unnormalized artifact_json, unchecked D1 2MB string limit, two data paths in one file, swallowed errors, hardcoded 10 twice. Retention = config policy.
- SupraTap shape: contract/ config/ transports/ providers/ membership/ feed/ datasets/.

### 16.4 #7523 go and scope (owner 2026-12-11 11:36 EST)
- "Go — compose #7523 with the D1 parameter fix and open the PR." Fresh fetch, regression first, compose onto current main, parameter fix + pin, .dev.vars.example, spec regen, loose ends filed/linked, Tier 1, ready PR, CI/queue verified. #7553 out of scope.
- Collaborate with other lanes so PRs merge on time (owner 11:40): #agentic-org holds/in-flight check, overlap lanes named and asked (#7420, slice 6, #7505), landing order agreed, re-fetch before publish, merge window, queue membership verified.

### 16.5 Run path must work, not just the example (owner 11:42)
- Example: job_pipeline_instances insert failed 2026-12-11T02:44Z, manual screener. 33 parameters, NOT parameter limit. FK candidates (drizzleSchema.ts:3318): run_async_job_id='screener:manual:NASDAQ100:<ts>' references agent_async_jobs (row likely absent); composite FK (screener,1) -> job_pipeline_definition_versions (version row may be absent). Constraints added in 3NF; writers never audited.
- Scope expanded: reproduce cold DB with FKs enforced (check harness PRAGMA), audit EVERY D1 write on run path (definitions+versions, instances, artifacts, stage records, ledger, datasets, members, async jobs, schedules, captures) for FK targets, parameters by shape, NOT NULL/CHECK, JSON size, idempotency. Fix root causes, no FK relaxation. Cold-DB end-to-end proof required + CI suite. Audit table in run-path-audit.md.

### 16.6 DECIDED — one place to run all jobs (owner 11:44; decided 12:19-12:25, section 18)
- Owner: one place for running jobs, not multiple; UX/chat/schedule interfaces exist; what works first; jobs should run from the workflow place, not anywhere else.
- Tension to resolve: 2026-12-10 direction put Run Now on the Feeds dropdown page (section 8). Workflow Runs tab (?tab=workflow-runs) is READ-ONLY ledger today, no run action. Run Now also exists in JobsPanel, DataProvidersPanel, ScheduleRunLedgerPanel, options forms, chat/MCP run_feed_job, SupraTik schedules.
- Assistant proposal pending owner decision: one dispatch door (engine run-request), one UX run place (Workflows: catalogue + run + runs), Feeds page = catalogue/status only, chat/schedule/MCP = callers of same door, never separate implementations. First working surface to be decided.

### 16.7 Decisions home (owner 2026-12-11 12:17 EST)
- All discussions and decisions live under `docs/plans/CAIO/` on GitHub — single source of truth. Not workspace, not chat, not memory. One file per programme, dated entries, open decisions marked, updated in the same PR as the work it governs. This file lands there in the #7523 PR.

## 17. Run-path audit outcome and cold-DB proof (2026-12-11, this PR)

- Owner example (manual screener, 2026-12-11T02:44Z) root cause:
  NOT the parameter limit (33 bound). `run_async_job_id` FKs to the
  frozen `agent_async_jobs` projection, which has no writer
  (#7505's ledger is `mas_async_jobs`); any non-null value fails.
  Chain identity now rides the checkpoint and the ledger's plain
  column; the FK column is never stamped.
- Audit: 39 D1 write shapes on the feed/shared-engine run path
  against a cold DB (migrations incl. 0007, FK ON). Broken hard:
  seeding first run, scheduled pipeline firings (unseeded schedule
  row), chain/deliver definitions, version coincidence/emptied DB,
  deliver no-input empty-string FK. Broken silent: provider
  captures (unseeded `system` user), outcome-fold create leg,
  non-definition ledger identities, no stage rows in R2 residency.
- Fixes in this PR: migration 0007 seeds 52 definitions (every
  lineage family, chain `pipe:*`, `supraflo-seeding`, built-in
  goals) plus the `system` capture user; the pipeline tick seeds
  declared schedule rows through the existing seeder; the engine
  ensures the executed definition's version parent (pointer never
  moves backwards); deliver no-input records the coded failure
  without an artifact row; the outcome fold ensures its definition
  parent; workflow deps wire `stageEvents`; dataset
  `artifact_json` over D1's 2 MB value limit is refused by name.
- Cold-DB proof (`tests/cold_db_run_path_7523.test.ts`, CI): empty
  D1, real migrations, FK ON asserted, 100-parameter and 2 MB
  limits enforced by the double; seeding job through the engine
  (5 providers, 5 routes, 1 ledger row), feed job against a cold
  101-member universe (101 members, 1 dataset, 1 instance, stage
  rows, exactly 1 ledger row), chain to delivered dataset
  (1 ledger row), owner-example instance shape, deliver no-input.
  Provider is a fixture at the real provider port; stores, engine,
  and registry are production code.
- Section 16.6 (one run place) was DECIDED 2026-12-11 12:19-12:25 EST; see section 18.

## 18. One run place, one ledger, lossless (owner 2026-12-11 12:19-12:25 EST)

- 12:19-12:20: "One run place: Workflows... We don't want feed page as a
  status. Where do we look for when any job runs, whether it's a feed job
  or something else... we don't want another page for this if workflow
  runs is the one that is going to keep track of it, just keep it there.
  Add a button and the filter on the run ledger page for feeds so that we
  can filter all the feed jobs there. We don't need another page.
  Eventually we need to get rid of that feeds page anyway."
- 12:23: one of everything; the Workflows page runs all workflows and
  provides status; the same workflows are scheduled from SupraTik; no
  separate feeds/data-lifecycle pages; consolidation is LOSSLESS AND
  ADDITIVE, streamlined, consistent, uniform for all jobs.
- 12:25: "This PR: Workflows + Feeds lossless, one ledger. Rest filed as
  consolidation programme."
- This supersedes section 8 (2026-12-10 single Feeds dropdown page with
  Run Now there) and any status-only reading of the Feeds page. The
  dropdown machinery (seeded list, standardized picker, typed client,
  field-level Zod) relocates into the Workflows Jobs view; it is not
  thrown away.
- Verified before building: `?tab=workflow-runs` (the Workflows nav item)
  was REDIRECTED to the Schedules run ledger by #4262
  (`legacySchedulesRedirect`), so `WorkflowRunsPanel` was unreachable as
  a page and the Schedules home carried a second ledger
  (`ScheduleRunLedgerPanel`). This PR reverses that: Workflows is the
  page, the Schedules ledger view redirects to it.
- One dispatch door, already existing: `runPipelineJob`
  (src/agents/scheduledTasksPipeline.ts) through the Worker pipeline
  dispatcher, run inputs bound by the one #6682 carrier. Callers
  verified on it: MCP/chat `run_feed_job` (mesh door), per-family API
  action routes, SupraTik tick (dispatchScheduledPipelineJob ->
  dispatchPipelineJob/dispatchFeedJob, the door's own dispatch core),
  schedule callback `runPipelineJobSchedule`. Converged in this PR: the
  deploy seed trigger (was a direct sync-host `control.runJob`), chains
  (the door now refreshes a chain definition first, as
  `runPipelineChain` did), the seeding job ensured with every family so
  the catalogue and door carry it like any other job.
- One ledger read: `GET /api/workflow-runs` is the canonical superset
  (D1 `job_run_records`, async-job trees, outcomes, canonical reports,
  scans, sagas, schedule rows, engine stages; twin absorption = one run,
  one row). `GET /api/ledger/runs` reads the same D1 `job_run_records`
  table twice (orchestrator + goal halves, post-cutover) — no DO/KV half
  remains — and the Schedules panel then attached workflow-runs, reports,
  autopilot, and options reads client-side and deduped to the LATEST row
  per job. The Workflows ledger shows every run; the options
  symbols/setups join and the ledger linkage fields are carried over
  (table below). `/api/ledger/runs` stays as an API read for JobsPanel
  history and other API callers; it is no longer a second ledger surface.

### 18.1 Lossless mapping (written before any page was removed)

| Was | Item | Lives after |
|---|---|---|
| Feeds page | provider dropdown, job-type dropdown (seeded list) | Workflows Jobs view: family filter (feeds first-class) + provider filter + standardized picker in the Run dialog, all from `GET /api/workflow-runs/catalogue` |
| Feeds page | Run now | Workflows Jobs row Run + Run dialog, one door |
| Feeds page | pause/resume/cancel/retry (state-gated) | Workflows Jobs row controls, same gating, dispatcher verbs |
| Feeds page | state incl. Stuck + age | Jobs State column for ALL jobs (stuck = running past the one stuck-alert threshold; state stays running) |
| Feeds page | last run status/time, received/requested, coded error | Jobs Last run column (dataset block where a family records one, else the ledger row) |
| Feeds page | snapshot rows persisted, age, STALE | Jobs Output column, generalized to every dataset family (feed/enrich/analyze/generate/deliver) |
| Feeds page | universe label, dataset, source/provider, consumers | Jobs columns (provider/dataset/universe/consumers where applicable) |
| Feeds page | next scheduled run | Jobs Schedule column, read-only (SupraTik owns schedules) |
| Feeds page | per-job schedule line / enable | NOT deleted: SupraTik Schedules page (feeds filter, pause/resume); Jobs shows it read-only. Grounds: owner 12-10 + 12:23, one scheduler |
| Feeds page | output preview + download JSON | Jobs Output action for feed jobs (same artifact read + exporter); every run's artifacts/downloads in the ledger run detail |
| Feeds page | Definition button | Jobs row Definition (workflow catalog define view) |
| Feeds page | definitions-source toggle | Already in Platform Admin -> Engine Tuning (`FeedJobConfigSection`, same config rows); the Feeds copy was a duplicate control. Grounds: configuration lives with configuration |
| Feeds page | Re-seed now button + result | The seeding job is a catalogue row like any other (admin-only policy travels with the job); result is its ledger row. Deploy trigger route stays for CI |
| Feeds page | replay/consumer-graph notices, schedules notice | Jobs view notices (same text, issues named) |
| Feeds page | never-run / empty states | Jobs rows show never-run explicitly; catalogue empty/error states named |
| Data Providers | feed/enrich/analyze/generate/deliver/chain job columns (status, Run, controls, schedule line) | Workflows Jobs view, uniform for all families. Data Providers = provider configuration/credentials/health/routes only |
| Schedules ledger | rows (job_run_records latest-per-job + attached workflow/report/autopilot) | Workflows Runs ledger: every run, canonical read (superset; latest-per-job was a dedup, not data) |
| Schedules ledger | Job, Operation, System columns | Runs Linkage column + detail (operation/system carried on the run) |
| Schedules ledger | Kind filter (stock/strategy/options/goal/reports/workflow/pipeline/ops/autopilot/copilot/other) | Family filter (feed/stock/options/goal/discovery/delivery/tool/nlq/research/other) + Reports filter + Trigger filter (autopilot/copilot are triggers). Grounds: kinds were a derived classification of the same rows; every row remains reachable, feeds become filterable |
| Schedules ledger | Started, Outcome, Triggered by, Trigger | Runs Started/Status/Trigger columns (trigger detail + triggered-by in detail) |
| Schedules ledger | Schedule / Async job / Workflow linkage ids, null as dash | Runs Linkage column, same null rule; async id opens the same AsyncJobResultViewer |
| Schedules ledger | Broker, Account | Runs Linkage/detail (broker, mode, masked account where recorded) |
| Schedules ledger | Summary (descriptor/error/detail) | Runs Result column |
| Schedules ledger | Symbols, Actionable setups (options join by start) | Same additive options read, same join, Runs columns |
| Schedules ledger | Documents PDF/XLSX/CSV | Runs PDF/XLSX/CSV columns (already canonical) |
| Schedules ledger | job click -> workflow detail / docs detail / run history | Runs Details (RunDetail incl. Docs sections); job id in Linkage filters the ledger to that job |
| Schedules ledger | OODA + Opportunity Hunt run-now buttons | Workflows Runs toolbar, same trigger seams and messages (product doors, named in the programme inventory) |
| Schedules ledger | `schedule=<id>`, `run=<jobId>`, `kind=` deep links | Redirected to Workflows with scheduleId/jobId server filters and family/reports/trigger mapping; semantics preserved (old `run=` named a job, so it maps to the job filter, not the run-id search) |
| Schedules ledger | refresh, empty/error states | Runs refresh/retry/empty states (already there) |
| Workflow Runs | trigger/status/lifecycle/schedule/reports/search filters, sort, paging, traces toggle, beacons, prune, stage detail, replay/stage control, deep links `run=`/`q=` | Unchanged, plus family (feeds) filter, Jobs view, Run |
| Docs address | `?tab=docs` redirect to schedules reports | Redirects to Workflows Runs with the reports filter |
| Platform Admin jobs | `view=jobs` redirect to schedules runs | Redirects to Workflows |

- Data Lifecycle is destructive admin reset/bootstrap, not jobs: it does
  NOT fold into Workflows in this PR; it is named in the consolidation
  programme inventory with those grounds.
- Product-specific run forms (options/stock screens, research runs,
  social posting goal, JobsPanel schedule/goal triggers, schedule
  trigger-now for non-feed schedules) are inventoried for the programme;
  hard rule held here: no feed job is runnable from UX except Workflows
  (feed schedules are excluded from trigger-now and JobsPanel run-now).

Mapping addendum (#7523 implementation): `ScheduleAuditTrailPanel` sat below the Schedules ledger; it is schedule audit, not runs, so it moved to the Schedules list view below `SchedulesPanel` — not deleted. The chat Scheduler copilot surface embeds the same `WorkflowRunsPanel` ledger component. `GET /api/ledger/runs` remains an API read of the same D1 `job_run_records` (no UX consumer in the ledger; programme item). Catalogue stuck state is threshold-derived (running + runStartedAt age); the sweep `stuck_alerted_at` claim remains on ledger rows. Deploy seed trigger returns `descriptor: null` (door outcome; counts on the ledger row).

Mapping addendum 2 (#7523 pin-failure RCA, 2026-12-11): the
`chain_short_ids_4774` P06 pin caught a real loss behind the 18.1
Data Providers row. The `pipe:*` feedsrc chains WERE catalogue rows
(ensured with every family, named `feedsrc — ...`, family feed; Run
with chain-definition refresh, pause/resume/cancel/retry, state,
last run, next run), and per-run stage detail/control exists in the
Runs ledger detail — but the catalogue folded the top-level chain
surface view (#3540) through the dataset-block collector under a
`"chain"` key that view does not carry, so provider/dataset, the
per-stage states, the frontier (including a never-run chain's,
which no run detail can show), frontier/chain errors, last-run
trigger/kind, and the frontier-stage controls were dropped.
Restored losslessly in Workflows, uniform: the catalogue carries a
nullable `chain` block (the `output` block's shape) read from the
existing `listPipelineChainSurfaceStatuses`; Jobs gains a Stages
column for every job (chain roll-up, else "per run, in Runs
detail"); the one control door gains `stage_pause` / `stage_resume`
/ `stage_cancel` over the existing dispatcher stage operations (no
second door, no per-family route); uniform resume/retry refresh a
chain definition first, as run already did. Migration 0007 counts
corrected the same commit: 52 definitions + 52 versions + 2 system
users (106 inserts), not 37 — 15 retired out, 15 in (4 `pipe:*`
chains, 4 deliver, seeding, 6 ops). Consolidation programme:
#7563.

## 19. Compose onto main 192d2ae85 + SupraTap structure (owner 2026-12-11 13:20-13:26 EST)

- Rebased 14 commits onto main 192d2ae85 (PR #7496 merged: S3
  broker-neutrality, strategy profiles to SupraRes ports,
  migration 0009). Conflicts only: alias maps in tsconfig.json /
  vite.config.ts (union: main's @supra/res plus this PR's
  tik/rec/reg/set/who/sec and tap/seeds) and one deprecated-set
  test title (both renames kept; the list auto-merged both sides).
  Migration sequence: our 0007 (52 definitions + 52 versions + 2
  system users) then 0008 async-jobs ledger, 0009 strategy
  profiles — no renumbering of ours needed.
- SupraTap gets the DECIDED standard capability layout
  (suprahub.md section 4, SW-45), not a sibling's partial state:
  root barrel index.ts (@supra/tap repointed from feed/index.ts,
  cycle-safe re-export; commands/registry/seeds subpaths keep
  their proven build/cycle evidence), config/,
  core/{contract,membership/{listings,index,universe},datasets,feed}/,
  ports/, adapters/{transports/{http,mcp},providers/<seven
  provider folders>,datasets}/, doors/, seeds/ (existing).
  README per folder: purpose, verified post-#7496 files moving
  in, its #7553 slice, what must not live there. No empty
  barrels. Mapping only in this PR — merge first; code moves are
  #7553 slice by slice behind the same barrel. Neutrality census:
  6 new INTEGRATION rows (provider/listings READMEs naming their
  own integration), no PLATFORM growth, nothing weakened.
- Alignment (full table in src/supra/supratap/README.md): SupraReg
  names->bindings (providers/jobs/seed areas, single composition
  root), SupraSet config values/resolution, SupraRec one ledger
  (run+stage), SupraFlo R2 execution, SupraTik schedules,
  SupraVia doors/routes, SupraWho/SupraSec identity/credentials,
  SupraQue ingest/change events, SupraPub delivery, SupraLin
  lineage over SupraRec. Tap owns ingestion, normalization, and
  stored copies only (suprahub.md WisHub, verified).
- Pin repair found by the layout check: feed_registry_move_7412
  still expected 28 catalogue jobs and flagged 5 deep imports
  this branch added — catalogue is 13 (#7523 collapse) and the
  imports now go through @supra/tap.

## 20. Rebase onto f53f9c8 + capability-scoped ways (2026-12-11 evening)

- Owner go 21:35 EST: pins, commit, push, re-check CI. Cycle fix
  committed (`isSeededFeedJobId` in SupraTap seeds; SupraTik
  delegates; `scheduleKinds` imports `@supra/tap/seeds`).
- Rebased 19 commits onto main `f53f9c836` (#7589 SupraWay
  per-capability split, #7543 options catalog, #7534 SupraExp,
  #7583). Conflicts resolved as unions: deprecations ledger,
  census arithmetic (651+1+4=656), typed-client ceilings (main
  slices 5+6+#7543), alias maps (@supra/exp + capability aliases,
  one @supra/tik), eslint boundary (feed + SupraExp).
- SupraWay ruling applied: seeding way SW-59 -> supratap-SW-1 in
  `docs/supra/supraways/supratap-supraway.md`; permanent-job way
  SW-60 -> supraflo-SW-8 in `docs/supra/supraways/supraflo-supraway.md`;
  citations renamed; no global numbers claimed.
- Tier 1: typecheck clean, pins 31 files/527 tests, affected
  suites green after three rebase-induced pin repairs (nav-config
  moved by #7534, deprecated-set sort order, jobsApi wrapper
  sites 2->1 after ledger-runs typed migration).
- Snapshot-push limits: `.github/workflows/ci.yml` (main-side
  Playwright gate) and 17 e2e PNG snapshots cannot ride the
  connector push; PR tree differs from local by exactly those.
- 2026-12-12 00:25 EST owner: do it yourself, automated process.
  CI dispatched manually (run #12642), Merge when ready enabled
  via PR page; conflicts vs moved main blocked queue. Rebased
  21 commits onto main `467c77719` (#7595 SupraPub slice 1,
  #7596, #7424 watchdog D1). Unions: outcome catalog 303
  (279 main + 24 FAILURE_FEED_*), deprecations both sections,
  alias maps (@supra/pub + capability aliases, one @supra/tik),
  suprahub SW-59/60 delivery/channel (#7579) plus
  capability-scoped seeding ways. Tier 1: typecheck clean,
  pins 31/527, affected 8 files/97 tests. #CAIO-quns

## 2026-12-12 — #7654 stored definitions mandatory
Owner: FK/3NF integrity stays; file-only definitions do not work; seeding writes pristine D1 rows from files; switch OFF retired. Feed data persists in mas_feed_datasets (artifact_json), not mas_feed_snapshots. Stage detail must read checkpoint records.

## 2026-12-12 — #7654 one seeding place, full scope (PR #7655)

- Migration DDL-only (SupraPod `suprapod-migration` job): 0001/0002/
  0004/0007 comment-only, 0006 DML stripped, recreate_seeds retired,
  pin forbids DML statements in migrations. Nothing migrated, no
  data copying; pristine = empty DB.
- Seeding one mechanism: SupraReg owns (`seedMechanism.ts`,
  `seedRows.ts` spine 38 rows, capability routes moved to SupraReg),
  SupraFlo executes on R2 (`supraflo-seeding`): empty table ->
  insert -> verified persisted count, never upsert. Areas: spine 38,
  providers 5, routes 5, definitions 53 (52 catalogue + migration).
- Startup gate every target: migration -> seeding -> serve; health/
  catalogue refuse by name (503 STARTUP_GATE_FAILED) until gate
  passes; Docker entrypoint polls health and fails the container
  on gate failure. No deploy.yml reliance.
- Stored definitions mandatory; file-first switch retired; FK/3NF
  intact. Dataset write verified success only (persisted count =
  received) via verification aspect (AOP/OTel span
  `verify:<operation>`) in feed + enrich persist paths.
- Enrich partial names its cause (`join_dataset_missing: ...`);
  ledger dedupes duplicate Unknown rows; stage detail falls back
  to `job_stage_events` when checkpoint views are empty.
- Jobs logical sequence migrate -> seed -> feed -> enrich ->
  analyze -> generate -> evaluate -> deliver -> store -> serve;
  universes ONE list, 22 IndexId incl. sectors with source
  metadata, picker complete. Provider x dataset job ids
  (yahoo-quotes), retired universe-baked aliases resolve with
  universe. SupraFlo §4 layout config/core/ports/adapters/doors,
  barrel only at root.
- Agent thin wrapper: no logic/data/schema added to agents; doors
  and services own execution. #CAIO-quns
