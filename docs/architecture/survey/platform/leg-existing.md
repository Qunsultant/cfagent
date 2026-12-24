---
type: survey
status: snapshot
domains: [platform]
capabilities: [SupraFlo]
issue: null
adr: []
---

# J-Stack Improvement — existing-coverage verification (Leg: existing)

- Date: 2026-11-23 (Mon). Read-only — nothing filed, edited, or closed.
- Task: verify existing GitHub issues in Qunsultant/cfagent before filing the new
  [J-Stack Improvement] program, so no duplicate is filed.
- Sources: direct `issue_read` (get / get_sub_issues / get_parent) + `search_issues`
  via `/opt/hatch/bin/github call-read-tool`, all 2026-11-23. Survey gaps G1–G11 from
  `~/workspace/ooda-end-to-end/leg-d-report.md` §4 and `~/workspace/ooda-end-to-end/status.md` §5 Fix 10.
- User guidance applied (2026-11-23 16:43 EST): ensure code reuse AND UX reuse.
  Most of OODA is already built; these are improvements, so the expectation is MINIMAL
  changes unless the survey findings say different. Every REUSE row below therefore names
  the existing runtime / pattern / UX surface it reuses. Where no existing issue or
  surface covers a theme, that is stated plainly — that is the case for filing new.

## Search caveat (read first)

`search_issues` is semantic (paraphrase) matching, NOT keyword matching. It returns
false-empty results: "breaker" returned 0 hits although #3956 is titled
"Pacing/breaker/quota/adaptive demotion in the engine"; "durability", "stage queue",
"queue backpressure", "job already running", "rollback", "engine improvement" all
returned 0 despite directly relevant issues existing (#3956, #2870, #3958, #3964,
#5282). One call also hit GitHub's 403 rate limit (reset 15 s) and was retried after a
wait. **An empty search result is therefore NOT evidence of absence in this record.**
Coverage below is grounded in direct reads: the full sub-issue lists of #3549 (30),
#3550 (18) and #5272 (30), plus direct reads of every named issue. Searches were used
only as a cross-check, never as the sole basis for a NONE verdict.

## 0. Headline findings

1. **A J-stack improvement programme already exists: #5272** — "[Programme] J-stack
   superiority — control parity + durability gaps, reusing existing issues", OPEN,
   top-level (no parent), 30 sub-issues, CAIO lane, created 2026-11-18. Its stated rule
   is exactly this leg's rule: "covered work is reused, uncovered work is filed once."
   No issue literally titled "[J-Stack Improvement]" exists (see §2), but filing a
   second programme parent with the same scope would duplicate #5272 in function.
2. **Parent placement recommendation: do NOT file a new top-level programme parent,
   and do NOT file it under #2764 (stock programme — out of scope by design).**
   File the genuinely uncovered gaps as sub-issues of #5272; if the "[J-Stack
   Improvement]" name must be visible, file ONE coordination container as a sub-issue
   of #5272 (see §1 for the full evidence, the #3549 alternative, and the lane caveat).
3. **Most candidate themes REUSE an existing open issue.** Only 8 narrow items are
   genuinely uncovered (plus 2 optional decision/evaluation items) — see §6. Of those,
   five are decision / verification / small-slice items (G1, G4 are the only engine-build
   items; G5 is a research step-side change, not an engine change).
4. **Closed ≠ shipped — three cases matter here** (§5). Most importantly #5109 is
   CLOSED as completed 2026-11-18 with all 8 sub-issues closed, yet the OODA run still
   fails live and fixes kept landing under it on 2026-11-23 (PRs #6297, #6312). Do NOT
   file new engine issues under closed #5109. #5516 (defaults externalized) is also
   closed while the 2026-11-23 survey found the default still not holding at schedule
   fire time (#6301 in flight).

## 1. Parent placement

### 1a. Issue #3549 — the one-engine epic

- State: **OPEN**. Title: "[Pipeline J1] One engine: re-base on the stage runner +
  uniform stage control (absorbs #3069 — run/re-run/stop/resume/cancel/schedule/
  re-schedule any stage of any workflow)".
- Parent: #3533 "[Epic] Copilot job pipeline — feed → enrich → analyze → generate →
  deliver: every stage schedulable, configurable, manageable, in every execution mode
  (aligns #3530)", OPEN, top-level, 34 sub-issues.
- Lane: #CAIO-quns (body: "## Agent #CAIO-quns").
- Sub-issues: **30 total, 5 completed** (per `sub_issues_summary`; direct read of the
  full list confirms 30). 25 open, 5 closed (#3551, #3700, #3960, #4789, #5837).
- The 30 (number, state): #3550 open (stock family), #3551 closed (options family),
  #3552 open (goal+strategy), #3553 open (trading), #3554 open (payment), #3555 open
  (saga), #3700 closed (generic workflow capability as platform product), #3954 open
  (stuck detection), #3955 open (durable event-wait / approval-wait), #3956 open
  (pacing/breaker/quota/adaptive demotion), #3957 open (shard fan-out homes),
  #3958 open (job-pipeline-events consumer routed), #3959 open (J registries),
  #3960 closed (provider/broker selection as stage input), #3961 open (tenant scoping),
  #3962 open (stage vocabulary mapping), #3963 open (mas_async_jobs checkpoint
  projection for J job stages), #3964 open (compensation step primitive, forward-only),
  #3965 open (cross-workflow addressing), #3966 open (mixed-family plans),
  #3967 open (DLQ / manual-intervention), #3968 open (conditional branching),
  #3970 open (webhook → stage-event bridge), #3971 open (uncertain-outcome
  reconciliation), #3972 open (money-step idempotency / exactly-once), #3973 open
  (durable leg observation), #4174 open (retire orchestrate.ts), #4177 open
  ([Program] Workflow units), #4789 closed (one-engine out-of-scope tracker),
  #5837 closed (per-stage cancel UX).
- Scope fit: #3549's governing principle is "anything this programme needs that the
  engine lacks is added TO the engine, in its conventions" — an engine-improvement
  programme fits topically, and its §"Scope" item 1–2 is the engine itself. The
  #3954–#3973 engine-gap children (filed 2026-11-10 from the J-stack fit/gap inventory,
  ref 817a5218) are the direct precedent: engine gaps already live here as sub-issues.

### 1b. Issue #3550 — stock family adoption

- State: **OPEN**. Title: "[One engine] Stock screens — stages onto the one engine +
  uniform stage control (evolution of ScreenerScreenWorkflow)".
- Parent: #3549 (verified via `get` — parent #3549). Lane: lane:cto-mbshr in labels
  (body names #CAIO-quns; the live work on its open children S3–S5 is CTO lane
  #CTO-mbshr — see §3, direct-callers theme).
- Sub-issues: **18 total, 13 completed**. Open: #4278 (S3 stock entry routing),
  #4279 (S4 goal stock screen), #4280 (S5 scheduled sharded chain), #4437 (generic
  five-stage J pipeline), #6273 (Onboard the Opportunity Hunt). Closed: #3940, #3941,
  #3943 (delivery suppression re-homed onto the J deliver stage), #3944, #3945, #3946
  (run recorder decision), #4046, #4190, #4192, #4433, #4438 (durable
  delivery-suppression claims door), #4780, #5109.
- #3550 is a **family-adoption** epic, not a programme container for engine gaps. The
  new engine programme does NOT belong under #3550. (Also note: #5109 sits under #3550
  and is CLOSED — see §5.)

### 1c. Issue #5272 — the pre-existing J-stack programme (the placement that matters)

- State: **OPEN**. Title: "[Programme] J-stack superiority — control parity +
  durability gaps, reusing existing issues". Parent: **none — top-level**.
  Lane: #CAIO-quns. Created 2026-11-18, updated 2026-11-19.
- Sub-issues: **30 total** (direct read of the full list; `sub_issues_summary` total
  30). The 30: #5277 open (portability), #5278 open (workflow versioning for
  in-flight runs), #5279 open (signals + queries for running jobs), #5280 open
  (determinism enforcement), #5282 closed (in-memory execution option per stage),
  #5488 open (run-context seam: one trace per run), #5489 open (engine observability
  on every host), #5490 open (PipelinePolicy from env+settings at every host),
  #5491 open (stamp definition version + run inputs + providers on run records),
  #5492 open (audit-ledger coverage for control-plane actions), #5493 closed
  (feed-family definition spec), #5494 closed (feed providers via capability
  registry), #5495 open (declare the run's full consumed source set), #5496 closed
  (declarative parameter schema + one generic binder), #5497 open (journaled
  run-scoped inputs), #5499 closed (universe step serves every index), #5515 closed
  (whole-set vocabulary), #5516 closed (defaults alpaca/paper + nasdaq100,
  externalized), #5517 open (retire broker-for-broker substitution), #5520 closed
  (agentic IROS architecture doc), #5563 open ([Programme] per-family spec adoption),
  #5753 closed (consolidated j-stack product reference), #5757 open (LangGraph
  evaluation), #5769 open (async-job executor vs j-stack engine — converge or name the
  boundary), #5780 open ([Programme] Cloudflare Workflows surface adoption, 17 subs),
  #5810 open (options-chain fetch: one implementation per broker), #5811 open
  (Code Mode: MCP tools as TS API), #5812 open (Basin SQL pipeline assessment),
  #6057 closed (J-stack hosts inventory), #6176 open (audit: no symbol-less runs).
- Programme rule (body, verbatim substance): "this programme builds nothing itself.
  It composes existing issues (listed below, open and closed) into one programme, plus
  four sub-issues filed 2026-11-18 for the gaps §5 searches proved uncovered
  (#5277–#5280). Nothing is duplicated: covered work is reused, uncovered work is
  filed once." Related issues listed include #3549, #3958, #5269, #5270, #4467.
- Scope overlap with the new programme: control parity (UX + chat + API + MCP for
  every engine capability), durability gaps (journal reuse #5269, start-or-attach
  #5270, replay #4467), Temporal/DBOS comparison (body §"Why not DBOS"), Cloudflare
  Workflows surface adoption (#5780 + 17 subs), FOSS engine evaluations (#5757
  LangGraph, #5769 async-job convergence), in-memory/durability axis (#5282, closed),
  externalized defaults (#5516, closed), per-family spec adoption (#5563).
- This is the same programme shape the user directed on 2026-11-23 16:37 EST, filed
  five days earlier by another lane.

### 1d. Recommendation

**Do NOT file a new top-level "[J-Stack Improvement]" programme parent. File the
genuinely uncovered gaps (§6) as sub-issues of #5272**, following #5272's own rule
(covered = reused, uncovered = filed once). Rationale:

- A second top-level programme with the same scope duplicates #5272 in function,
  even though no issue carries the literal "[J-Stack Improvement]" title (§2). Two
  programme parents tracking the same engine gaps will drift (the #3549/#5272 pair
  already splits "one engine" from "j-stack superiority"; a third container adds a
  third home for the same gaps).
- #5272 is the live parent for exactly the cross-cutting engine-hardening work the new
  programme wants: its sub-issues already include the durability axis (#5282), the
  async-job convergence evaluation (#5769), the Cloudflare surface programme (#5780),
  the FOSS evaluations (#5757, #5760 via #5755), and the externalized-config gaps
  (#5490, #5497, #5516).
- If the "[J-Stack Improvement]" name must be visible (e.g. for the OODA-survey
  framing), file **one** coordination container as a **sub-issue of #5272**, e.g.
  "[J-Stack Improvement] Exec-mode + resilience hardening (OODA survey G1–G11)",
  with a body that (a) inventories the reused issues per theme (§3), (b) lists only
  the §6 uncovered items as its own sub-issues, and (c) states its boundary vs #5272
  (exec-mode/resilience hardening driven by the 2026-11-23 OODA survey, vs #5272's
  control-parity / durability / Temporal-DBOS comparison). Do not re-list #5272's
  reused issues as if they were new scope.
- **Alternative, only if the owner wants a distinct parent:** file it as a sub-issue
  of **#3549** (fits "anything the engine lacks is added TO the engine"; the
  #3954–#3973 precedent), never top-level, never under #2764. Top-level would orphan
  it from both the one-engine epic and the superiority programme; #2764 is the stock
  programme and is out of scope by design (the task states this explicitly, and the
  engine tree already sits under #3533 → #3549 → #3550, not #2764).
- **Lane / approval caveat:** #3549 and #5272 are both CAIO lane (#CAIO-quns). The
  new programme's slices touch CAIO-owned open issues (#3956, #3957, #3963, #3964,
  #5277–#5280, #5780 et al.). Attaching a new container under #5272 (or #3549) is a
  cross-lane coordination step, not a unilateral act — bring the placement to the
  owner / CAIO lane before attaching, the same way #3550's close-out is never done
  unilaterally. Likewise #4278–#4280 are CTO lane (#CTO-mbshr): CLO-arsi coordinates
  only, never takes that work.

### 1e. #5109 / #5123 / #5257–#5262 (as tasked)

- #5109 "[One engine] Nightly research run (OODA) — stages onto the one engine":
  **CLOSED as completed 2026-11-18T12:34:14Z**, parent #3550 (verified via `get`;
  `get_parent` equivalent — parent field #3550), 14 sub-issues total, 7 comments.
  Its 8 full-stack sub-issues #5116–#5123 are **ALL CLOSED** (verified individually):
  #5116 UX (closed 2026-11-17T19:15:04Z), #5117 MCP (closed 2026-11-17T19:15:20Z),
  #5118 Services (closed 2026-11-17T20:51:31Z), #5119 AOP compliance (closed
  2026-11-17T21:12:22Z), #5120 API triggers (closed 2026-11-17T19:15:39Z), #5121 Data
  layer (closed 2026-11-16T16:34:59Z — timestamp as returned), #5122 Release & ops
  (closed 2026-11-17T19:14:44Z), #5123 Agentic capabilities (closed
  2026-11-17T23:42:43Z). **Closed ≠ shipped here** — see §5.1. Do NOT file new engine
  issues under closed #5109.
- #5123 "[Full-stack] Agentic capabilities": CLOSED as completed 2026-11-17T23:42:43Z,
  parent #5109. Its outcome (Copilot executes the OODA loop both ways; HITL hold as
  deliver gate; 21:00/21:30 guard as job schedule) is NOT live per the 2026-11-23
  survey (nightly never fired; OODA button fails). Same closed-≠-shipped caveat.
- #5257–#5262 (all OPEN, all parent #4773 — "[Sub-issue]" family job-definition
  declarations; #4773 itself is CLOSED per memory, its children remain open):
  - #5257 open — declare the options-screener job definition with its default
    execution mode.
  - #5258 open — declare the strategy-discovery job definition with its default
    execution mode.
  - #5259 open — declare the goal-screen job definition with its default execution
    mode (blocked until durable goal-leg dispatch exists).
  - #5260 open — declare the options-chain job definition with its default execution
    mode.
  - #5261 open — declare the feed-chain job definition with its default execution
    mode (feed chain currently has NO execution mode at all).
  - #5262 open — trading, payment and saga families carry no execution mode — decide
    how the mode applies to ThinkWorkflow-hosted families (decision-first).
  - Related, same parent #4773: #5263 open — UX control to change a family's default
    execution mode (mode is DISPLAYED but not changeable; only MCP
    `set_job_execution_mode` changes it).

## 2. Does a "[J-Stack Improvement]" (or similar) program issue already exist?

- **No issue with the literal title "[J-Stack Improvement]" exists.** Search
  "J-Stack Improvement" returned 8 semantic neighbours (see below), none with that
  title; "engine improvement" returned 0 (semantic-search quirk — see the caveat).
- **But a functionally equivalent programme DOES exist: #5272** (see §1c). It is the
  programme that would be duplicated by filing a new parent. Its own body states:
  "No existing programme covers j-stack superiority as a whole (#3549 is the
  one-engine consolidation; #2494 is the agent mesh)" — that was true on 2026-11-18
  for *superiority*; the new programme's exec-mode/resilience scope is a subset of
  what #5272 + #3549 already track, not a new whole.
- "J-Stack Improvement" search hits (semantic neighbours, all verified by direct
  read where cited): #5272 open ([Programme] J-stack superiority…), #5277 open
  (portability), #6081 open (FS-3 Services — J-stack graph execution and handoff
  policies, parent #6078), #5281 open (j-stack on workerd+celld), #5769 open
  (async-job executor vs j-stack engine), #5753 closed (consolidated j-stack
  workflow-engine product reference), #6057 closed (J-stack hosts inventory), #5282
  closed (in-memory execution option per stage).
- "workflow engine improvement" search hits included #5958 open (retire
  engine-duplicated step primitives in favor of PortThinkWorkflow step primitives),
  #5030 open (#3214 HTTP API surfacing for engine stage ops), #5204 open, #4954 open,
  #4114 open, #4171 open, #3554/#3553/#3555 open (payment/trading/saga family
  adoptions under #3549), #3074 open (workflow catalog + stage catalog UI, with a Run
  action).
- **Verdict: do NOT plan a duplicate programme parent. Plan the §6 uncovered items
  only, under #5272 (or one #5272 sub-issue container).**

## 3. Reuse map — candidate theme → REUSE #NNN or FILE NEW

Each row names the existing issue(s) AND the existing runtime / pattern / UX surface
reused (code reuse + UX reuse, per the 2026-11-23 16:43 EST guidance). "REUSE" means:
do the work (if any) in/through that issue; do not file a parallel issue for the same
scope. "FILE NEW" means: no covering issue or surface — that is the case for filing.

### T1. Concurrent engine jobs (multiple OODA jobs simultaneously; second dispatch refused `job_already_running`)
- **Verdict: FILE NEW — decision issue first (small), build only if the decision approves it.**
- Existing coverage: NONE for concurrent research/OODA jobs. The refusal is
  **deliberate** (Leg D §4, "Not gaps": "`job_already_running` refusal (deliberate)").
  Related, not covering:
  - #5270 CLOSED 2026-11-18 (idempotent start-or-attach at the options host seam;
    parent #4860) — the pattern for safe re-dispatch, not concurrency.
  - #5408 OPEN, parent #5270 — idempotent start at the scheduled pipeline seam
    (direct `workflow.create`); same defect class, different seam.
  - #5788 OPEN, sub of #5780 — per-workflow concurrency tuning (above the blanket
    limit 1) + queued surfacing, at the PortThinkWorkflow layer.
  - #5279 OPEN, sub of #5272 — signals + queries for running jobs.
- Existing surfaces reused if the decision approves concurrency: the `dispatchResolved`
  guard + `job_already_running` refusal (`jobPipelineEngine.ts:1092-1130`), the #5270
  start-or-attach pattern, #5788's per-workflow concurrency tuning, Workflow Runs
  run-detail (shows the running job; no concurrency control today).
- New issue shape: decision — allow N concurrent research jobs (start-or-attach /
  queue) vs keep refusal + client-side retry; record the decision (Leg D G7: "record
  the decision" is an accepted outcome). Suggested parent: #5272 (or the §1d
  container). Related: #5270, #5408, #5788, #5279.

### T2. Reuse of the current async-job execution capability (`mas_async_jobs`) to enhance the engine
- **Verdict: REUSE #5769 + #3963. FILE NEW build slices only AFTER #5769 decides.**
- #5769 OPEN, parent #5272 — "[Evaluation] Async-job executor vs j-stack engine —
  converge, or name the boundary?" (owner-directed 2026-11-19). The two models:
  async-job executor (`src/agents/orchestrator/asyncJobs.ts`, #992 — submit →
  guarded-UPDATE claim → capability dispatch → settle, with heartbeat, max-runtime
  deadlines, stale-running recovery, orphaned reaping) vs the j-stack engine
  (`JobPipelineControl`). The evaluation decides converge vs boundary. Do not file
  convergence build work before this evaluation lands.
- #3963 OPEN, parent #3549 — "mas_async_jobs checkpoint projection for J job stages"
  (Minor; blocks baseline G-09). The projection is live for screener vocabulary stages
  only; the read-only adapter exists (`stageRunnerCheckpointAdapter.ts:73-95`) with its
  only non-test caller in `screenerWorkflowFlow.ts`. Scope: extend it to J job stages.
- Also relevant: #3946 CLOSED 2026-11-11 (run recorder decision — one ledger or two;
  parent #3550; 1 sub-issue); #5584 OPEN, parent #4438 (asyncJobs executor fallback
  builds no silent in-memory suppressor — fails closed with a named error instead).
- Existing surfaces reused: `mas_async_jobs` rows + checkpoint projection, the
  `stageRunnerCheckpointAdapter`, the asyncJobs executor (heartbeat / claim /
  stale-running recovery), Workflow Runs ledger reads (checkpoint + stage-event
  journal).

### T3. Sharding fix (vs batching)
- **Verdict: REUSE #3957 + #3682 for the engine half; FILE NEW narrow slice for G5
  (research steps consume `ctx.shardKey`) — research step-side, no engine change.**
- #3957 OPEN, parent #3549 — "Fan-out homes pinned — shard fan-out, completion
  detection, stuck backstop" (Blocker for retiring any screener fan-out). The screener
  fan-out is three mechanisms with no pinned engine home; the engine has no
  heartbeat/sweep/reap. Related: #3682, #3681/#3683/#3686 (states unverified in #3957's
  body).
- #3682 OPEN, parent #3540 — "In-chain sharding: prove or refuse sharded UPSTREAM
  stages in a pipeline chain". The deliver-stage proof exists (pair-key partitioning);
  sharded upstream stages (feed/enrich/analyze/generate) persist partial artifacts and
  their chain hand-off semantics are UNPROVEN — pin them or refuse sharded upstream
  stages by name.
- #4280 OPEN, parent #3550 (CTO lane) — scheduled sharded chain onto the engine.
- G5 itself (Leg D): the engine already hands steps `ctx.shardKey`
  (`jobPipelineSteps.ts:38,132`); research feed/enrich steps never read it. "No engine
  change needed for the mechanism — only the step side." That step-side work has no
  issue → FILE NEW (small; `researchPipelineJobs.ts` step registrations; keep
  `shape: monolith` until it lands).
- Existing surfaces reused: `ctx.shardKey`, `processing.shards`, the options-chain
  sharded stages (per-stage `shape: "sharded"` literals in `optionsChainJobDefinition.ts`),
  the deliver-stage pair-key proof.

### T4. Exec-mode combinations (parallel-and-sharded, sync/async, any combination)
- **Verdict: REUSE #2859 (+ #5787 for the fan-out half; #5257–#5262 + #5916 for the
  per-family half). Optional FILE NEW: a combination-matrix verification/pin issue.**
- #2859 OPEN, parent #2528 — "[Enhancement] - Execution modes: one pipeline,
  sequential/parallel, batch/online, single-stream/sharded, async/sync, on
  workflows/schedules/queues" (CFO lane). The requirement itself: "ONE pipeline, many
  execution modes. Mode is a per-job / per-run / per-tenant / per-provider
  configuration recorded in the run record, NOT a second implementation… Jobs MUST be
  runnable as sharded." Sharding by symbol, strategy group, expiry band; each unit
  checkpointed, idempotent, retry-budgeted.
- #5787 OPEN, sub of #5780 — PortThinkWorkflow: TS DAG / concurrent steps
  (`Promise.all` step.do fan-out, the TS equivalent of the Python DAG doc) — the
  parallel-fan-out half at the host layer.
- Per-family half: #5257–#5262 (declare each family's spec + default mode; all OPEN,
  parent #4773) and #5916 CLOSED 2026-11-21 (per-stage execution modes for the OODA
  job, all six stages — shipped; the per-stage mode map in config + definition
  builder + pins). #3220 OPEN, top-level (clo-arsi) — agent-composed workflow
  solutions: shard plans, parameter control (parallelism/timeouts/batch/retirement
  window), old-run report retrieval.
- What is NOT covered: an explicit pin/verification matrix that every combination
  (incl. parallel-and-sharded, sync/async × each) is accepted or refused by name.
  The refusals that exist are deliberate and named (`online+sync` →
  `job_execution_mode_unsupported`; sharded-with-no-keys refused). → Optional FILE NEW
  (verification/pins only, no behaviour change): combination matrix pins. Suggested
  parent: #5272.
- Existing surfaces reused: `JobExecutionMode` four axes + `durability`
  (`jobPipelinePorts.ts:66-101`), `resolveExecutionMode` / `defineJobFromSpec`
  overrides, the catalog spec (`jobDefinitionCatalog.ts`), `RESEARCH_STAGE_MODES` /
  `ResearchConfig.stageModes` per-stage carriers.

### T5. Retry capability (including timeouts)
- **Verdict: REUSE for the retry machinery + policy externalization; FILE NEW for G4
  (timeout retry) — no covering issue.**
- Retry machinery (exists, reused): `executeUnit` retries failed units with
  exponential backoff + jitter; poison dead-lettered; per-node `retryBucket`
  (`acquisition` 3/250/4000, `delivery` 3/500/8000, `report` 2/500/4000, jitter 0.25;
  `fetchTimeoutMs` 15,000 ms) via `pipelinePolicy` (`pipelinePolicy.ts:33-103`).
- #5490 OPEN, parent #5272 — "Resolve PipelinePolicy from env+settings at every
  engine host": today no production host passes `policy`, so operator tuning of
  `PIPELINE_*` env / `pipeline.*` settings has no effect on engine retry budgets.
  (The externalized half of retry configuration.)
- #5782 OPEN, sub of #5780 — PortThinkWorkflow sleep / retry / rollback step
  primitives (`sleepUntil`, per-step config, `NonRetryableError`, rollback handlers)
  — the host-layer retry half.
- **G4 — FILE NEW.** `timed_out` is never retried: `executeUnit` rethrows immediately
  (`jobPipelineEngine.ts:3626-3653`). Search "retry timeout" found only #4930 CLOSED
  ("D1 retry/timeout policy in the data layer: bounded retries with backoff at the
  adapter boundary") — data-layer only, not the engine. #3954 (stuck detection,
  OPEN, parent #3549) is detection (heartbeat/sweep/reap), not retry. New issue:
  make `timed_out` retryable within the stage's budget (or a distinct
  retryable-deadline mode) in `executeUnit`. Suggested parent: #3549 (engine gap,
  alongside #3954–#3973) or #5272.
- Existing surfaces reused: `pipelinePolicy` + retryBuckets, `executeUnit`, the
  Workflow Runs retry/re-run stage control.

### T6. Resumable partial jobs (incl. G1 partial-run outcome)
- **Verdict: REUSE the resume machinery; FILE NEW for G1 (partial-run outcome) — no
  covering issue.**
- Resume machinery (exists, reused): `resumeJob` (same run, from checkpoint),
  `retryJob` (new run, kind `re-run`), `replayRun` (new run, kind `replay`, pinned
  definition version); #5269 CLOSED 2026-11-18 (journal reuse across pause+resume);
  #2904 OPEN, parent #2528 (stage registry, stage visibility, manual resume/retry,
  autonomous resumption/retrying for all workflow stages); #5878 OPEN (pause, resume,
  run — in bulk and per category); #4467 CLOSED 2026-11-20 via PR #5902 (replay a past
  run — re-execute a historical run from its recorded inputs).
- **G1 — FILE NEW.** Run outcomes are `completed | failed | cancelled` only — no
  partial-run outcome; a failed shard fails the whole run
  (`JobRunSettledInfo.state`, `jobPipelineEngine.ts:397-427`; `executeRun` catch
  settles `failed`, lines 2722-2775). Search "partial run resume" found #4467
  (replay), #5878 (bulk pause/resume), #2610 closed, #3946 closed — none is a
  partial outcome. Adjacent, not covering: #3973 OPEN, parent #3549 (durable leg
  observation — per-leg deadline resolving as an outcome, not a stage failure).
  New issue: per-stage/per-job partial-tolerance mode (e.g. node-level
  `tolerateFailedUnits` / partial-settle rule in `execNode` + a `partial` terminal
  state in `JobRunSettledInfo` and the recorder). Suggested parent: #3549 or #5272.
- Existing surfaces reused: checkpoints + `resumeJob`, the stage-event journal,
  Workflow Runs per-stage re-run/stop/resume controls.

### T7. Pacing (enabled + combined with sharding / other modes)
- **Verdict: REUSE #3956 (engine half: G2 + G3). Pacing-UX knob: fold into the §6
  consolidated config issue (T9) — do not file a separate pacing-UX issue.**
- #3956 OPEN, parent #3549 — "Pacing/breaker/quota/adaptive demotion in the engine"
  (Major; required by execution-modes amendment #2859). Body, verified 2026-11-10:
  "pacing tiers are label-only (`stageRunnerPorts.ts:56-60,287-289`, no consumers);
  the engine has zero breaker/quota/429/demotion/backpressure/subrequest.
  Screener-side equivalents exist in `shardExecutors.ts`, `stageConfig.ts`,
  `screenRunFinalize.ts`." Scope: "add pacing tiers with adaptive demotion, breaker,
  quota…" — this is the G2 (inter-call delay / rate knob: the pacing-tier/quota half)
  and G3 (tiers dead: wire-or-remove) home. G2's proposed delay field and G3's
  wire-or-remove decision both belong in #3956; filing a second pacing issue would
  duplicate it.
- Pacing combined with sharding/other modes: no separate issue needed — combinations
  are #2859's scope (T4); #3956's adaptive demotion is the mechanism that makes a
  combination meaningful under provider pressure. Note Leg D's "Not gaps": `shardPacing`
  was removed by design (#5833) — do not reintroduce it as a per-family knob.
- Existing surfaces reused: `stageRunnerPorts.ts` pacing-tier declarations,
  `pipelinePolicy`, the screener-side equivalents (`shardExecutors.ts`,
  `stageConfig.ts`, `screenRunFinalize.ts`), `RESEARCH_STAGE_MODES` carriers.

### T8. Externalized UX-manageable config for ALL exec vars
- **Verdict: REUSE the per-piece carriers; FILE NEW one consolidated umbrella issue
  (config, incl. G8) — no single issue covers ALL vars in one UX surface.**
- Covered pieces (reuse, do not re-file):
  - #5490 OPEN, parent #5272 — PipelinePolicy from env+settings at every host
    (retry budgets; the "settings change takes effect" half).
  - #5497 OPEN, parent #5272 — journaled run-scoped inputs: define-time defaults +
    per-run overrides (the per-run variation half; `runJob` takes no inputs today).
  - #5263 OPEN, parent #4773 — UX control to change a family's default execution
    mode (MCP `set_job_execution_mode` exists; no client calls it; display-only in
    `WorkflowDefinitionFlow.tsx` + `WorkflowRunsPanel.tsx`).
  - #3202 OPEN, top-level (clo-arsi) — per-stage execution-mode configuration via UX
    (timing / concurrency / volume / partitioning). Lists what the UX can already
    configure (provider, universe, filters, delivery, schedule cadence, maxItems,
    TEST/PROD) vs cannot (per-stage/per-run sync-vs-async et al.).
  - #5916 CLOSED 2026-11-21 (top-level) — per-stage execution modes for the OODA job
    (shipped: per-stage mode map in config + definition builder + pins; the
    `RESEARCH_STAGE_MODES` env-JSON + `ResearchConfig.stageModes` carriers).
  - #5516 CLOSED 2026-11-21, parent #5272 — defaults alpaca/paper + nasdaq100
    externalized (settings/env, not code constants). Caveat: see §5.2 — the default
    still did not hold at schedule fire time on 2026-11-23.
  - #5491 OPEN, parent #5272 — stamp definition version + run inputs + effective
    providers on run records (provenance half; #4766 OPEN, parent #3533 — pipeline
    runs must record the resolved execution mode per stage).
  - #5495 OPEN, parent #5272 — declare the run's full consumed source set in
    `inputs.sources`; #5496 CLOSED — declarative parameter schema + one generic binder.
- Uncovered: no issue owns the consolidated surface — ALL vars (four axes +
  durability + timeouts + retryBuckets + maxParallel + pacing delay + breaker policy)
  externalized and changeable from ONE UX surface, with the resolved values recorded
  per run (#4766/#5491). Timeouts/retryBuckets are node fields, not axes, so they
  cannot ride the existing `stageModes` carriers (OODA Fix 2 adds a
  `researchJobConfig.ts` per-stage table — that is OODA-scoped, not the consolidated
  surface). → FILE NEW umbrella (config + UX), reusing the carriers above.
- Existing surfaces reused (code + UX): the settings editor in ResearchRunsPanel,
  the WorkflowDefinitionFlow catalog panel (displays the four axes per family),
  Workflow Runs run detail (displays Execution mode), `set_job_execution_mode` MCP
  tool, `RESEARCH_STAGE_MODES` / `ResearchConfig.stageModes`, `DEFAULT_RESEARCH_JOB_CONFIG`
  + `parseBoundedInt` env-override pattern, `pipeline.*` settings.
- G8 (durability as a per-stage axis) folds into this umbrella: add `durability` to
  `EXECUTION_MODE_AXES` (`researchJobConfig.ts`) — one-line axes change; the durability
  mechanism itself is shipped (#5282 CLOSED — per-stage in-memory option, named,
  opt-in, ephemeral guarantees; reuses `InMemoryJobPipelineStores`,
  `inMemoryWorkflowAdapter`, `createInMemoryStageCheckpointStore`). Research should
  never opt into `in-memory` (resume/replay depend on durable checkpoints).

### T9. Breaker + other patterns wired + UX-manageable
- **Verdict: REUSE #3956 for the engine breaker; FILE NEW narrow slice for G6
  (research-feed breaker wiring). Breaker-policy UX folds into the T8 umbrella.**
- #3956 OPEN, parent #3549 — engine breaker/quota/adaptive demotion (see T7). The
  engine half is covered.
- **G6 — FILE NEW (narrow slice).** The breaker is not a job-spec mode and is not
  verified wired for research: no `withBreaker` in `research-agent.ts`,
  `researchFeedHandoff.ts`, `researchPipeline.ts`, `researchProviders.ts`; wired
  sites are `etrade.ts`, `nasdaqListings.ts`, `publicData.ts`,
  `marketDataBreakerWrapper.ts`. New issue: (a) verify/read the research feed's
  provider construction (`ResearchAgent.buildProvider`, `runFeedStagePipeline`) and
  wire it through `withBreaker`/`marketDataBreakerWrapper` (alpaca breaker) if absent;
  (b) optionally add a breaker-policy reference to the engine job config. Suggested
  parent: the §1d container (research-scoped, not engine-general).
- "Other patterns": retry/timeout (T5), idempotency/exactly-once (#3972 OPEN, parent
  #3549 — money-step claim-before-call), DLQ (#3967 OPEN, parent #3549), stuck
  detection (#3954). No separate "patterns" issue is needed; a breaker-policy UX
  knob is part of the T8 umbrella.
- Existing surfaces reused: `withBreaker`, `marketDataBreakerWrapper`,
  `src/breakers/*`, the wired provider call sites, `pipelinePolicy`.

### T10. Stage queues (consumer/producer + publish/subscribe, UX-manageable)
- **Verdict: REUSE the engine/queue half (#2870 + #3958 + #5784 + #5788); the
  UX-manageable half folds into the T8 umbrella — do not file a separate queue-UX issue.**
- #2870 OPEN, parent #2528 — "[Enhancement] - Stage producer/consumer + queue
  pub/sub model for options reports and all workflow stages, throttled and batched to
  full completion" (CFO lane). "EVERY stage is a producer and a consumer: (1) consume
  ONLY its input message + persisted input data… (2) do its work; (3) STORE its output."
  This is the queue model itself.
- #3958 OPEN, parent #3549 — "job-pipeline-events consumer routed (queue events reach
  a handler)" (Major; blocks #2870's pub/sub shape). Today `wrangler.jsonc:76` declares
  the consumer + DLQ and `createJobPipelineEventsHandler` exists
  (`messaging/jobPipelineEventsConsumer.ts:55,128`), but `server/routes/queue.ts` has
  no `job-pipeline-events` branch and the handler has no non-test caller — published
  events are acked without a consumer.
- #5784 OPEN, sub of #5780 — queue-consumer trigger (binding cron schedules,
  queue-consumer trigger, webhook → new instance). #5788 OPEN, sub of #5780 —
  per-workflow concurrency tuning + queued surfacing. #5279 OPEN, sub of #5272 —
  signals + queries (live-state half). #3955 OPEN, parent #3549 — durable event-wait /
  approval-wait stage (incl. `sendEvent`) — the wait primitive queues need.
- What is NOT covered: a UX surface to manage queue depth / consumer concurrency /
  backpressure per stage. That is the T8 umbrella's scope (one UX surface for all exec
  vars incl. queue vars), not a new queue issue.
- Existing surfaces reused: `job-pipeline-events` queue + DLQ (declared), the
  consumer handler, `wrangler.jsonc` queue bindings, the deliver-job family queue,
  Workflow Runs (stage visibility).

### T11. Durability setting externalized + UX-manageable
- **Verdict: REUSE #5282 + #5269 + #2904; G8 folds into the T8 umbrella (no separate
  durability issue).**
- #5282 CLOSED 2026-11-19, parent #5272 — in-memory execution option for any j-stack
  stage (named, opt-in, ephemeral guarantees). Shipped: per-stage selection mechanism
  + ephemeral-guarantee contract, reusing `InMemoryJobPipelineStores`,
  `inMemoryWorkflowAdapter`, `createInMemoryStageCheckpointStore`. (Note its own
  caveat: "an in-memory run has no journal to reuse; the contract must state resume is
  unavailable" — ties to #5269.)
- #5269 CLOSED 2026-11-18, parent #4860 — journal reuse across pause+resume (goal-shard
  result loss). #2904 OPEN, parent #2528 — stage registry, stage visibility, manual
  resume/retry, autonomous resumption/retrying. #5272 programme body: durability gaps
  are its second pillar.
- Durability UX (control of durability from UX): no dedicated issue — covered by the
  T8 umbrella (durability is one of the ALL vars; G8 adds it to the axes).
- Existing surfaces reused: `JobExecutionMode` durability axis (`durable` default |
  `in-memory` explicit opt-in), durable checkpoints, Workflow Runs resume/re-run
  controls.

### T12. Transactional workflow + capability parity with Cloudflare / Inngest / Restate / Temporal
- **Verdict: REUSE the parity evaluations + the compensation design; FILE NEW one
  decision issue for "transactional" semantics (no build issue).**
- Parity — Cloudflare: REUSE #5780 OPEN, parent #5272 — "[Programme] Cloudflare
  Workflows surface adoption into PortThinkWorkflow — steps, triggers, events,
  concurrency, rules" (17 sub-issues, all OPEN): #5781 consume `WorkflowStepContext`,
  #5782 sleep/retry/rollback step primitives, #5783 instance control (pause/resume/
  terminate/restart), #5784 triggers (cron, queue-consumer, webhook), #5785
  instance-event subscriptions, #5786 Rules-of-Workflows conformance pins
  (idempotency, granularity, no outside state), #5787 TS DAG / concurrent steps,
  #5788 per-workflow concurrency tuning + queued surfacing, #5792 durable AI agent
  pattern, #5793 local dev, #5794 Vitest integration APIs, #5795 dashboard
  visualizer, #5796 metrics/analytics, #5797 data location, #5798 account-level
  event subscriptions, #5799 D1 backup workflow, #5958 retire engine-duplicated step
  primitives in favor of PortThinkWorkflow step primitives. Cloudflare parity is
  comprehensively filed; nothing new to file.
- Parity — FOSS: REUSE #5272 body (Temporal/DBOS comparison + "Why not DBOS" —
  DBOS cannot run WITH j-stack inside the Worker; it would replace the engine, not
  enhance it) + #5760 OPEN, parent #5755 — "[Workflow Alternatives]" (Temporal:
  maturity/determinism/exactly-once/UI/replay; DBOS: better fit if Postgres lands;
  Inngest: better DX/step memoization, SSPL, managed-service dependency; Restate:
  low-latency journaled runtime, middleware over frameworks incl. LangGraph, BSL,
  needs its server, platform would still need its own control plane; Cloudflare
  Workflows: not a competitor) + #5757 OPEN, parent #5272 (LangGraph evaluation —
  owner-directed 2026-11-19) + #5769 OPEN, parent #5272 (async-job convergence
  evaluation). Inngest/Restate have NO dedicated evaluation issue in the
  #5757/#5769 shape — but #5760 already compares all four; a dedicated per-engine
  eval is OPTIONAL, not required. If the owner wants it, file one eval issue per
  engine under #5272 (same shape as #5757); do not file build work against Inngest /
  Restate / Temporal.
- Transactional: NO issue is titled "transactional workflow" (search returned #5262,
  #3553, #3554, #3021 closed — none is transactional semantics). The repo's designed
  answer is NOT rollback: #3964 OPEN, parent #3549 — compensation step primitive
  (forward-only, no rollback): "No rollback exists anywhere in either system —
  compensation is forward-only by design (`sagaCompensation.ts:1-223`, single call
  site, rail-aware, deduped, fail-loud)." Supporting pieces: #3972 OPEN (money-step
  idempotency / exactly-once, claim-before-call), #3967 OPEN (DLQ / manual
  intervention), #5280 OPEN (determinism enforcement — replay only sound if handlers
  are deterministic), #5278 OPEN (workflow versioning for in-flight runs).
  → FILE NEW decision issue: "transactional semantics for the engine — define what
  transactional means here (compensation + idempotency + DLQ + determinism) vs
  Temporal/DBOS transactions; record the decision; build only the decided pieces."
  Suggested parent: #5272. Explicitly NOT a build issue, and NOT a rollback build.
- Existing surfaces reused: `sagaCompensation.ts`, the compensation ledger/dedupe
  pattern, idempotency-key carriage (where it exists), the DLQ declaration, the
  journal/replay machinery.

### T13. Direct callers (callers that should route through the engine)
- **Verdict: REUSE #4278–#4280 for stock; NO new issue for research (no bypass);
  OPTIONAL FILE NEW cross-family direct-caller survey.**
- #4278 OPEN, parent #3550 (CTO lane #CTO-mbshr) — S3 stock entry routing: every
  direct `runScreen` call site through the engine (`ScreenerAgent.runScreen` /
  `runGoalScreen` contain ZERO workflow/engine references; entries bypass the
  engine even though #4192 put the workflow on it). #4279 OPEN, parent #3550 (CTO
  lane) — S4 goal stock screen fully on the engine. #4280 OPEN, parent #3550 (CTO
  lane) — S5 scheduled sharded chain onto the engine (broker-owned chain, not the
  engine). These three ARE the direct-callers programme for stock. **CLO-arsi must
  not take CTO-lane work — coordinate only.**
- Research: NO bypass to file. Survey correction (2026-11-23, coordinator, fresh
  main): the direct `runResearchPipeline` call lives INSIDE the `analyze.ooda` step,
  not as a bypass; both entry points already POST to `POST /api/research/run` → one
  handler → one dispatch → the same spec. The research direct-caller question is
  answered by the survey, not by a new issue. (The remaining research problem is the
  analyze feed_stage break — OODA Fix 1, under #5109, not an engine-routing issue.)
- Optional FILE NEW (survey-only, small): a cross-family direct-caller survey
  ("survey every run path for direct callers; route or record a decision per caller")
  — no such issue exists; #6176 OPEN, parent #5272 (audit: no symbol-less runs) is
  the closest precedent in shape (a survey issue under #5272). Suggested parent:
  #5272. Only if the owner wants a survey; the stock legs stay CTO-owned.

### T14. (Cross-cutting) Externalized config — settings/UX surfaces already built (reuse inventory)
- Settings editor in ResearchRunsPanel (research settings; `RESEARCH_STAGE_MODES`
  env JSON + `ResearchConfig.stageModes` per-stage carriers) — reused by T4/T8.
- WorkflowDefinitionFlow catalog panel (displays the four axes per family) +
  Workflow Runs run detail (displays Execution mode) — display surfaces reused by
  T8; the missing half is the *change* control (#5263, #3202).
- `set_job_execution_mode` MCP tool (`jobExecutionModeCommands.ts`) — the only
  writer of a family's default mode today; reused by T8.
- `pipeline.*` settings + `PIPELINE_*` env + `resolvePipelinePolicy` — reused by T5/T8
  (#5490 wires them into every host).
- `mas_async_jobs` + checkpoint projection + `stageRunnerCheckpointAdapter` — reused
  by T2/T6.
- Deliver-job suppressor (`(runId, destination)` claim, `deliverJobs.ts:554-575,
  600-625`) + durable claims door (#4438 CLOSED) — reused by G10 verification.

## 4. G1–G11 → theme mapping

| Gap (Leg D §4) | Theme | Verdict |
|---|---|---|
| G1 No partial-run outcome | T6 Resumable partial jobs | **FILE NEW** (engine: partial-tolerance mode + `partial` terminal state). Related: #3973, #4467, #2904. |
| G2 No inter-call delay / rate knob | T7 Pacing | **REUSE #3956** (pacing tiers + quota scope covers the delay knob). |
| G3 Pacing tiers dead | T7 Pacing | **REUSE #3956** (body: tiers are label-only, no consumers — its scope is to wire or remove them). |
| G4 Timeouts never retried | T5 Retry | **FILE NEW** (engine `executeUnit`: retry `timed_out` within budget). Related: #3954, #4930 (D1-only, closed). |
| G5 Sharding unusable for research (steps ignore `ctx.shardKey`) | T3 Sharding | **FILE NEW, narrow step-side slice** (research steps consume `ctx.shardKey`; no engine change). Related: #3682, #3957. |
| G6 Breaker not verified wired for research | T9 Breaker | **FILE NEW, narrow slice** (verify + wire alpaca breaker via `withBreaker`/`marketDataBreakerWrapper`) + **REUSE #3956** (engine breaker). |
| G7 No queue/backpressure mode | T1 Concurrent jobs + T10 Stage queues | **REUSE #2870 + #3958 + #5784/#5788** (queue half); decision half folds into the T1 FILE NEW (queue vs keep-refusal + client retry). |
| G8 Durability not a per-stage overridable axis | T11 Durability / T8 Config | **Fold into T8 FILE NEW umbrella** (add `durability` to `EXECUTION_MODE_AXES`); mechanism shipped via #5282 CLOSED. |
| G9 Analyze inner budgets uncoordinated | T8 Config (research-scoped) | **FILE NEW, narrow** (align `oodaBudgetMs` / loop retries with the stage's effective timeout; decide which layer retries what). OODA-scoped; suggested parent: the §1d container. Related: #5490. |
| G10 Research delivery suppression unverified | T2 Async-job reuse / T14 | **FILE NEW, verification-only** (read the research publication path; confirm it claims `(runId, destination)` or route it through the same suppressor). Suppressor itself shipped: REUSE #3943 CLOSED + #4438 CLOSED. |
| G11 `direct_rollback` bypass exists | T12 Transactional (rollback half) | **FILE NEW, decision/small** (record explicitly that rollback runs are non-resilient, or remove the flag + branch: `researchScreenEngine.ts:66-79, 223-247`, flag `research_engine_direct_rollback`). Related: #5122 CLOSED (the cutover rollback was its outcome), #3964 (forward-only compensation is the designed alternative — not rollback). |

## 5. Closed but capability still missing (closed ≠ shipped)

1. **#5109 CLOSED as completed 2026-11-18T12:34:14Z (parent #3550), all 8 subs
   #5116–#5123 CLOSED 2026-11-17.** Yet on 2026-11-23 the OODA run had never worked
   live: the button failed deterministically (`research_agent_turn_incomplete:
   Invalid model id "researchAgent"`), the nightly schedule had never produced a run
   ("Last research: never"), the only ledger record was a 486 ms outcome-only record
   with 0 stages. Fixes kept landing under the closed issue on 2026-11-23 (PR #6297
   merged 17:14 UTC, main 41ba2abf; PR #6312 merged 21:18:20Z, merge commit c8c908b1).
   The closure predates the live proof. **Consequence: never file new engine work
   under #5109; never cite #5109's closure as proof OODA works.**
2. **#5516 CLOSED as completed 2026-11-21T14:05:24Z (parent #5272)** — "Defaults:
   alpaca/paper broker + nasdaq100 universe everywhere, externalized". Yet the
   2026-11-23 survey found the system baseline schedule TTvDxrpaP (created 11/20
   13:27 UTC) storing blank broker/mode and resolving to Public.com, and the #6301
   fire-time guard fix still in flight (replacement PR from fresh main, authorized
   15:49 EST 2026-11-23). The user directive 2026-11-23 16:39 EST extends the default
   to ALL jobs (platform + tenant). The closed issue's scope (run-level defaults
   externalized) did not hold at schedule fire time. **Consequence: the platform-wide
   default is still open work — track it under #6301 / the new programme, not as
   "done via #5516".**
3. **#5123 CLOSED 2026-11-17** (agentic capabilities; outcome: Copilot executes OODA
   both ways, HITL hold as deliver gate, 21:00/21:30 guard as job schedule). Same
   caveat as #5109 — the guard/schedule half is the live Fix 6 item (nightly never
   firing), still open.
4. **#5269 CLOSED 2026-11-18 + #5270 CLOSED 2026-11-18** (journal reuse; idempotent
   start-or-attach). Closed as completed; #5272's completion sequence treats them as
   landed. No contrary live evidence was found in this task — but note #5408 OPEN
   (parent #5270): the same defect class (direct `workflow.create`, no id) persists
   at the scheduled-pipeline seam. Treat as shipped at their seams, not seam-wide.
5. **Shipped-and-verified closures (for contrast — these CAN be cited as done):**
   #5282 CLOSED 2026-11-19 (per-stage in-memory option — the durability axis exists
   in `JobExecutionMode`, confirmed by Leg D 2026-11-23); #5916 CLOSED 2026-11-21
   (per-stage OODA modes — `stageModes` carriers exist, confirmed by Leg D);
   #3943 CLOSED (delivery suppression re-homed onto the J deliver stage) + #4438
   CLOSED (durable suppression claims door); #4467 CLOSED 2026-11-20 via PR #5902
   (replay a past run); #5837 CLOSED 2026-11-20 (per-stage cancel delivered on the
   `controlJobStage` seam); #4789 CLOSED 2026-11-21 (out-of-scope tracker; follow-ups
   #5833/#5834 attached to #4780).
6. **Closed parent, open children:** #4773 is CLOSED (per memory) while its children
   #5257–#5263 are all OPEN — the children are the live work items; do not treat the
   parent's closure as covering them.

## 6. Filing list — what is genuinely new (FILE NEW)

Suggested parent for all: **#5272** (or the single §1d container sub-issue of #5272).
Sequence note: decision/evaluation issues before build issues (#5769 before any
async-convergence build; T1 decision before any concurrency build; T12 decision
before any transactional build). All are small/minimal-change items except G1/G4,
which are the only engine-build items — consistent with the 2026-11-23 16:43 EST
minimal-change expectation.

| # | New issue (suggested title shape) | Size / kind | Gap / theme |
|---|---|---|---|
| N1 | Engine: partial-run outcome (partial-tolerance mode + `partial` terminal state) | Engine build | G1 / T6 |
| N2 | Engine: retry `timed_out` units within the stage budget (`executeUnit`) | Engine build | G4 / T5 |
| N3 | Research steps consume `ctx.shardKey` (feed/enrich partition) | Small step-side slice; no engine change | G5 / T3 |
| N4 | Wire the research feed through the alpaca breaker (`withBreaker` / `marketDataBreakerWrapper`) | Small slice (verify first) | G6 / T9 |
| N5 | Verify research deliver stage claims `(runId, destination)` suppression | Verification-only | G10 / T2 |
| N6 | `research_engine_direct_rollback` flag: record as emergency-only non-resilient, or remove flag + branch | Decision / small | G11 / T12 |
| N7 | Concurrent OODA jobs: allow N concurrent runs vs keep `job_already_running` refusal + client retry (decision; build only if approved) | Decision first | G7 (decision half) / T1 |
| N8 | Consolidated: ALL exec vars externalized + UX-manageable in one surface (axes + durability + timeouts + retryBuckets + maxParallel + pacing delay + breaker policy; incl. G8 axes change) | Config + UX umbrella | T8 / T11, G8 |
| N9 | Align analyze inner budgets with the stage's effective timeout; decide which layer retries what | Small, research-scoped | G9 / T8 |
| N10 | Transactional semantics for the engine: define what transactional means here (compensation + idempotency + DLQ + determinism) vs Temporal/DBOS | Decision only; no build | T12 |
| N11 | Combination-matrix pins: every exec-mode combination accepted or refused by name (incl. parallel-and-sharded) | Verification / pins only | T4 (optional) |
| N12 | (Optional) Cross-family direct-caller survey: route or record a decision per caller | Survey-only | T13 (optional; stock legs stay CTO-owned) |
| N13 | (Optional) Dedicated Inngest / Restate evaluation issues (same shape as #5757) | Evaluation only | T12 parity (optional; #5760 already compares all four) |

NOT to file: a second programme parent (duplicates #5272); a pacing issue (duplicates
#3956); a sharding-engine issue (duplicates #3957/#3682); a queue-model issue
(duplicates #2870); a Cloudflare-parity issue (duplicates #5780 + 17 subs); a
durability-mechanism issue (duplicates shipped #5282); a delivery-suppressor build
(duplicates shipped #3943/#4438); a stock direct-caller issue (duplicates #4278–#4280,
CTO lane); any Inngest/Restate/Temporal BUILD work (explicitly out — evaluations only,
and #5272 already records why DBOS cannot run with j-stack).

## 7. Reuse framing (per the 2026-11-23 16:43 EST guidance)

- Code reuse: 10 of 13 candidate themes reuse an existing open issue; the engine
  mechanisms (retry buckets, `ctx.shardKey`, `withBreaker`, `mas_async_jobs`
  projection, checkpoint/resume, suppressor, compensation) already exist and are
  extended, not rebuilt. The only engine-build filings are N1 (partial outcome) and
  N2 (timeout retry).
- UX reuse: the settings editor in ResearchRunsPanel, the WorkflowDefinitionFlow
  catalog panel, Workflow Runs run detail + stage controls, and the
  `set_job_execution_mode` MCP tool are the surfaces the new work extends. The missing
  UX is a *change* control (not a new surface) plus the one consolidated surface (N8).
- Minimal changes: N3–N6, N9 are small slices; N5/N11 are verification/pins;
  N7/N10 are decisions. Nothing in the reuse map justifies a from-scratch engine,
  a second queue, a second suppressor, or a second programme parent.

## Appendix A. Issues read directly (get)

#3549, #3550 (+ full sub-lists), #3533, #5109, #5116–#5123, #5123, #5257–#5263,
#5272 (+ full sub-list + full body), #5277–#5280, #5281, #5282, #5769, #5757, #5760,
#5755, #5780 (+ full sub-list), #2859, #2870, #2904, #3202, #3220, #3682, #3743,
#3748, #3946, #3954–#3973 (all except #3969 — no such issue in the #3549 list),
#4177, #4278–#4280, #4438 (via #3550 list), #4766, #4789, #4930 (via search),
#5269, #5270, #5408, #5490, #5491, #5497, #5516, #5584, #5878 (via search), #5916,
#5958 (via search), #6024, #6081, #6176 (via #5272 list). States/titles/parents as
recorded in §§1–3 are from the 2026-11-23 reads; where memory disagreed with the
read (notably #5109 OPEN in memory vs CLOSED as completed 2026-11-18 on GitHub),
the GitHub read governs.

## Appendix B. Searches run (search_issues; see the caveat at the top)

"J-Stack Improvement" (8 hits), "workflow engine improvement" (20), "engine
improvement" (0), "concurrent jobs" (5), "job_already_running" (403 rate-limit, then
0 on retry), "queue backpressure" (0), "sharding" (1: #3682), "retry timeout" (1:
#4930), "pacing" (1: #3956), "durability" (0), "breaker" (0), "stage queue" (0),
"transactional workflow" (4), "async job executor" (3), "execution mode" (11),
"partial run resume" (4), "rollback" (0), "Temporal workflow engine" (19),
"Inngest Restate" (0), "delivery suppression" (1: #3943), "One engine" (19),
"Pacing breaker quota adaptive demotion in the engine" (0 — false empty; #3956
exists). Empty results are semantic-search artifacts, not absence proofs.
