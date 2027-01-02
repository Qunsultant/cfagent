# SupraFlo plan

Programme and status tracking for the SupraFlo capability. The capability
account is [`../supra/supraflo.md`](../supra/supraflo.md); the design is
[`../architecture/solution/supraflo-solution.md`](../architecture/solution/supraflo-solution.md);
decisions are recorded in
[`../architecture/adr/application/0040-supraflo-execution-residency-and-identity-decisions.md`](../architecture/adr/application/0040-supraflo-execution-residency-and-identity-decisions.md);
the governed way document is
[`../supra/supraways/supraflo-supraway.md`](../supra/supraways/supraflo-supraway.md).

Sections 3–8 were moved losslessly from the capability document on
2026-12-30, where programme tracking had earlier been folded;
headings were renumbered only.

## Contents

| § | Section |
|---|---|
| 1 | [1. Purpose](#1-purpose) |
| 2 | [2. Scope](#2-scope) |
| 3 | [3. Competitor-parity priorities](#3-competitor-parity-priorities-w1w10-workflow-runtime-first) |
| 4 | [4. R2 parity programme](#4-r2-parity-programme) |
| 5 | [5. Open rulings and unsurfaced-work gaps](#5-open-rulings-and-unsurfaced-work-gaps) |
| 6 | [6. Remaining MOVE census and seeds/config shape](#6-remaining-move-census--seedsconfig-shape-2026-12-23) |
| 7 | [7. Seeding conformance delta](#7-seeding-conformance-delta) |
| 8 | [8. Status tracking carried from the capability document](#8-status-tracking-carried-from-the-capability-document) |
| 9 | [9. Risks](#9-risks) |
| 10 | [10. Document history](#10-document-history) |
| 11 | [11. Changelog](#11-changelog) |

**Index:** this table of contents indexes the plan; the generated folder index is [`index.md`](index.md).

## 1. Purpose

This plan exists to get SupraFlo finished and proven: every job
family executing on the workflow residency (R2) under one engine,
one stage contract and one run ledger, with the capability resident
in its one home and its operations generated from one declaration.
It is the programme and status record for that outcome — priorities
(§3), the R2 parity programme (§4), open rulings and unsurfaced-work
gaps (§5), the remaining move census (§6), the seeding conformance
delta (§7) and carried status tracking (§8). The capability account
states what SupraFlo is; this plan states what remains, in what
order, and what counts as done (§4.5). Merged is not done: a family
counts only when definition, dispatch, execution, journal and
checkpoints, lifecycle controls, records and ledger, observability,
operator surfaces and live proof all hold on R2.

## 2. Scope

In scope: competitor-parity priorities W1–W10 (§3); R2 parity for
every scheduled and on-demand family, including scheduled goals
(§4); surfacing developed-but-unsurfaced capabilities (§5.2);
moving the remaining SupraFlo code into its capability home in the
directed shape, with seeds and configuration conformance (§§6–7);
and the carried status items — configuration externalization,
catalogue seeding with operator stage editing, combinatorial
conformance, the human-in-the-loop stage, per-stage delivery
notifications, bespoke screener step retirement, legacy async-job
ledger retirement and the standalone codebase-boundary proof (§8).

Out of scope: scheduling decisions (SupraTik), data adapters and
research logic (their owning capabilities), report generation
(SupraDoc) and channel outcomes (SupraPub) — SupraFlo executes what
those capabilities define, schedule and publish. Product-owned job
families stay with their owning capabilities and consume SupraFlo
through its ports and operations. Decisions are recorded in the
decision record, design in the design document, and the capability
account in the capability document; this plan links to each and
restates none of them.

## 3. Competitor-parity priorities (W1–W10, workflow-runtime first)

1. W1 determinism enforcement
2. W2 version pinning
3. W3 exactly-once edge
4. W4 signals/queries
5. W5 platform sleep/retry/rollback adoption
6. W6 observability on every host
7. W7 journal-as-spec
8. W8 portability
9. W9 UX control parity
10. W10 async-job convergence

Each item's done test is end-to-end on R2 under the §4.5 done test.

## 4. R2 parity programme

Moved 2026-12-30 from the capability document `docs/supra/supraflo.md`, where it had earlier been folded; programme tracking lives in this plan, not in the capability document. The former `docs/supra/supraflo-r2-parity.md` pointer stub was archived path-mirrored 2026-12-30; this section is its successor.

### 4.1 SupraFlo R2 parity

The programme record for SupraFlo R2 parity. The tracked programme
item is the working record; this doc is the durable read of it. Where
the two disagree, the tracked item wins and this doc is corrected.

**Verified against main `1f596673e` (2026-11-29).** The state below was
verified on main `b8f91d4c7`; the commits since
touch stage-record counts only and leave the residency picture unchanged.
Every load-bearing claim cites a file:line. Where the code has no answer,
this doc says so instead of inventing one.

**Related docs — read, not repeated here.** The job inventory is
[`jobs-list.md`](../operations/jobs-list.md); the component and dispatch-mode reference
is
[`jobs-workflow-pipelines-stages-dispatch-modes.md`](../operations/jobs-workflow-pipelines-stages-dispatch-modes.md);
ids, tracking and auditing live in
[`jobs-workflows-stages-01.md`](../operations/jobs-workflows-stages-01.md); the
architecture directive lives in
[`supralab.md`](../supra/supralab.md)
§5.

### 4.2 What this is

Program tracking the owner directive (2026-11-27, `supralab.md` §5): build
residency for one host first — the workflow runtime (R2) — fully end-to-end
to parity. R1/DO is low priority; no capability counts as done on R1
evidence.

Scope includes enabling all SupraTik jobs on SupraFlo R2.

One of everything: the pipeline is one job definition per stage,
parameterized by feed — not one job per feed. The program moves the
pipeline once, not once per catalog entry.

Owner directive 2026-11-29: **no dependency on DO for this work — DOs are
for agent work only.** Remove the DO dependency; all jobs R2 by default and
enableable for R2. This supersedes the design note that the
ScheduledAgent host is the feed control plane/dispatcher — the control
plane moves off the DO as part of this program.

Residency is where a run executes: host + driver + journal + stores. Three
implemented mappings:

- **R1 sync-host:** ScheduledAgent Durable Object, sync driver, identity
  journal, D1 stores.
- **R2 workflow:** JobPipelineWorkflow / ScreenerScreenWorkflow,
  workflow-shard driver, workflow step journal over `step.do`, D1 stores.
- **R3 in-memory:** in-memory adapter host, sync driver, identity journal,
  in-memory stores; tests only.

Lifecycle is engine-owned on every residency: run, pause, resume, cancel,
retry, replay, rerun, restart, stop, settle.

### 4.3 Current state

#### 4.3.1 Done

- Feed jobs run on R2 by default.
  `resolveFeedJobResidency` returns `"workflow"` when unset
  (`src/services/feedJobResidency.ts:26-35`).
- Run ledger unified in D1. The DO
  `job_run_records` table is frozen pre-cutover history, not a live split.
- The ScheduledAgent door as control plane was the documented R2 design — SUPERSEDED 2026-11-29 by owner directive (no DO dependency;
  DOs are for agent work only). The control plane moves off the DO as part
  of this program.
- Screener, trading, payment and saga execute on R2 on-demand via their
  mesh doors (`ScreenerScreenWorkflow`, `TradingTradeWorkflow`,
  `PaymentWorkflow`, `SAGA_WORKFLOW`).

#### 4.3.2 Remaining

1. **Scheduled-pipeline non-feed stages still run on R1.** Enrich /
   analyze / generate / deliver / chains, and the screener / options /
   options-chain / research steps composed into the host control, dispatch
   to and execute on the R1 sync host by default
   (`src/agents/scheduled-agent.ts:1446-1466`,
   `src/agents/scheduledTasksPipeline.ts:614`, `invocation: "sync"`).
   `FEED_JOB_RESIDENCY` is the only residency selector in `src/` and
   governs feed only — no selector exists for the other families. Pinned by
   `tests/feed_residency_decision_3992.test.ts:12-14` ("non-feed pipeline
   jobs and chains remain host-resident"). The control plane moves off the
   ScheduledAgent DO as part of this slice (owner directive 2026-11-29: no
   DO dependency).
2. **Scheduled goals are DO-resident.** Goals live in the ScheduledAgent DO
   (`src/agents/scheduled-agent.ts:659, 3524, 3547`); firing claims in DO
   storage (`goalFiringKey`, `:2722-2727`). No R2 path for goals. A goal's
   underlying job follows that job's residency (feed → R2, else host), but
   the goal machinery itself is DO-resident.
3. **Live proof per family on R2.** Feed has it. The on-demand R2 doors are
   production paths, but per-family live proof on R2 is not verified for
   screener, trading, payment, saga.
4. **Cleanup, not parity:** DROP of the frozen DO `job_run_records`
   table is unmerged.

#### 4.3.3 Per-family status

| Family | Dispatch | Execution |
|---|---|---|
| Feed | R2 (default) | R2 (`JobPipelineWorkflow`) |
| Screener | R2 on-demand (mesh door); R1 via scheduled pipeline | R2 on-demand; R1 host for pipeline-composed steps |
| Trading | R2 on-demand (mesh doors) | R2 |
| Payment | R2 on-demand (mesh door) | R2 |
| Saga | R2 on-demand (`POST /api/saga/start`) | R2 |
| Scheduled goals | R1 (DO goals + firing claims) | R1 host dispatch |

### 4.4 Job inventory

The full inventory is [`jobs-list.md`](../operations/jobs-list.md). In brief:

- **The pipeline** — one job, five stages (feed → enrich → analyze →
  generate → deliver + chains), parameterized by feed. The 19 quotes feeds
  are parameter sets; the 95 catalog entries are scheduled instances. The
  R2 work is one dispatch widening, not 95 migrations.
- **Pipeline-composed step families** (A2): options screen, options
  chain (6 steps), screener pipeline steps — steps already composed in R2,
  verification owed.
- **Discrete scheduled jobs** (A3): 14 — nightly OODA research,
  `autonomousGoalScreen`, `autonomousStrategyDiscovery`,
  `autonomousOptionsAnalysis` (direct branch), `opportunity-hunt`,
  `index-refresh-wikipedia`, lifecycle digest pass, reflection rider,
  strategy-weight adaptation rider, reports canonical-index backfill rider,
  retention pass, stale-ledger sweep, stale-async-job sweep.
- **Conditional candidates** (B): 8 — each moves to R2 once its
  condition is met (D1 ports, fetcher binding, design, or arming
  confirmation).
- **Scheduled goals** (C): goal machinery off the R1 DO.
- **Already R2:** the one feed job (26 configurations) +
  `autonomousMarketScreen`. Trading, payment and saga have no scheduled
  paths — on-demand, already R2.
- **Not candidates:** DO-bound metering / session work, descriptor-only
  phantom operations, per-draft / per-reminder one-shot alarms,
  `agentic-loop` model-turn loops. Provisioning welcome is event-driven,
  not scheduled. `feed.refresh_all` does not exist on current main (removed, S2).
- **Unknown — trace before classifying:** Stock Copilot cycle task,
  strategy-scan observe tasks, `qa.run_sweep` real execution, bodies not
  read (reflection rider, retention pass).

#### 4.4.1 Notes the plan must carry

- Seed states are not live states: `nightly-research`, `token-renewal`,
  `retention` seeded paused/monthly; `daily-social-post`,
  `index-refresh-holdings` disabled. Decide each item's intended cadence
  explicitly.
- Only one Worker cron is live (hourly heartbeat watchdog); duty work rides
  the ScheduledAgent SDK heartbeat alarm (default 1800s). The tick's move
  off the DO is part of the A1 design — the R2 dispatcher lives in the
  Worker / workflow runtime, not the DO.
- Goals live in D1 (`unified_schedules`, kind=`goal`); the DO `goals` key is
  never read. Goal firing records `workflowId: null` — that comment
  is the gap stated in code.
- No schedules have migrated to workflow bindings yet; that migration is a
  separate follow-up.

### 4.5 Done test (per family, per the directive checklist)

Definition, dispatch, execution, journal/checkpoints, lifecycle controls,
records/ledger, observability, UX/API/MCP surfaces, live proof — all on R2.
A family counts as done only when every item holds on R2.

Program-wide rule (owner directive 2026-11-29): **no DO dependency** — DOs
are for agent work only. Every slice's done test includes: no DO
dependency; all jobs R2 by default and enableable for R2.

### 4.6 Slices

| Slice | Scope |
|---|---|
| A1 — one dispatch widening + control plane off the DO | Widen `dispatchScheduledPipelineJob` from feed-only to all families; move the dispatch door off the ScheduledAgent DO |
| A2 — pipeline-composed step families | Options screen, options chain, screener steps onto R2 with verification |
| A3 — discrete scheduled jobs (14) | Each of the 14 onto R2 with live proof |
| B — conditional candidates (8) | Move to R2 once each condition is met |
| C — scheduled goals off the R1 DO | Goal firing and goal operations execute on R2 |

### 4.7 Scope

Issue-only program at filing; the build was directed by the owner
2026-11-29 (docs first, then slices A1–C in order). Slice builds land as
their own PRs. Live verification is by the owner via a non-cloud browser
after the build lands.

### 4.8 Related

- Parent programme: SupraLab/SupraHub architecture; the directive lives there
- Generic workflow capability: SupraFlo is a shared runtime consumed
  by every platform
- Feed on R2, ledger unification, and the frozen-table DROP cleanup
- Scheduling consolidation (SupraTik; separate programme)

### 4.9 Ownership

Programme: SupraFlo parity, coordinated under the SupraLab/SupraHub architecture programme.

## 5. Open rulings and unsurfaced-work gaps

### 5.1 Open rulings

- Enumerate the research types beyond OODA (Holly etc. — later).
- Generation id canonical shape (settled by the uniform convention: `gen:<runBody>`).
- Goal record id prefix (gap G12 — unverified on main).

---

### 5.2 Unsurfaced-work gaps (filed 2026-11-17)

A survey of fresh main (2026-11-17) found 22 capabilities developed but not surfaced through UX, schedules, Copilot, or autopilot. Each is filed as a sub-item under one umbrella parent. The full report (evidence per gap, deliberately-unsurfaced items) lives in the survey workspace (`~/workspace/verify-priority-queue/4774/unsurfaced/gaps-report.md`).

14 gaps attach to the umbrella because their domain parents were closed at filing (verified 2026-11-17); the closed parent is named as Related in each item body. 8 attach to their open domain parents.

| Gap | Capability |
|---|---|
| U-01 | Ranked stock setups (Top setups) — the stock-side pick |
| U-02 | Judge-score display reads a field the writer never sets |
| U-03 | LLM-vs-quant comparison track record across runs |
| U-04 | Copilot intents never become proposals (High) |
| U-05 | List pending workflow-backed trade-approval waits |
| U-06 | Surface rebalance proposals (route + panel) |
| U-07 | First producer for composition repairs |
| U-08 | Wire goal-scenario discovery triggers |
| U-09 | Proactive hedge check (schedule / on position open / MCP) |
| U-10 | Generate the MCP explorer catalog from the live tool list |
| U-11 | Monthly product-mix review: trigger + review surface |
| U-12 | Production trigger for the golden-task eval harness |
| U-13 | Hand introspection proposals to the proposal pipeline |
| U-14 | Wire sandbox strategy synthesis into the self-RSI path + activation cards |
| U-15 | Select the dataset-backed options-chain source when fresh |
| U-16 | Wire the per-tenant credential store into resolution + migrate |
| U-17 | Per-family pipeline-job schedule tools |
| U-18 | Daily QA sweep: implement the sweep or remove the goal |
| U-19 | Opportunity hunt: implement the hunt or remove the goal |
| U-20 | Read surface for the resource comparison report |
| U-21 | Schedule / goal approvals queue in the live approvals tab |
| U-22 | List / inspect surface for synthesized goal chains |

The surfacing rule these gaps establish: every developed capability gets at least one of UX / schedule / Copilot / autopilot — a capability with none of the four is a gap, filed here.

---

## 6. Remaining MOVE census + seeds/config shape (2026-12-23)

Census A MOVE list (60): the union of the earlier move slices moved 38; the
remaining 22 (config catalogue/definition/mode modules, enrich/research/
screener/options-chain pipeline jobs, job-definition binders/spec builder,
job outcomes/run records/run-ledger/workflow runs, options/research
workflow hosts/seams/stage control) move into
`src/supra/supraflo/{core,adapters}/`, importers rewired, old paths absent.
`config/` (5) evacuates into `core/`; `seeds/` is created carrying
`catalogueDefinitions.ts` with `SEED_SET` supraflo-seeds registered in the
generated SupraReg seed index (6 sets). Directed shape is now exactly
{core,ports,adapters,doors,seeds}. Import path only — no behaviour,
schema, schedule, or DO change. Pin + runtime proof:
`tests/supraflo_home_rest_7948.test.ts`.

Folder-move slice A (SupraTik config/catalogue): SupraFlo consumers (`core/asyncJobs.ts` stale-reap policy, `core/catalogueDefinitions.ts` built-in goals) repoint to `@supra/tik/config`; SupraFlo semantics, values, and doors unchanged.

DO extraction: TickerAgent retired — bound DO classes 10 → 9.
Ticker-push record control is D1-direct (shared helpers in
`src/services/unifiedScheduleManagement.ts` via the SupraTik schedules
handler); wrangler v20 `deleted_classes: ["TickerAgent"]`; class archived
path-mirrored with SupraOne evidence in the PR.

Legacy remainder (2026-12-23): ScheduleRunLedgerPanel archived to `archive/src/client/` after test migration to WorkflowRunsPanel (one ledger); deprecated-in-src pin 21 -> 20, remainder tracked in this plan.

DO batch extraction (2026-12-23): BrowserAgent, SlackAgent,
AiSearchAgent, SandboxAgent and PaymentsAgent retired — bound DO
classes 9 → 4. Each was a stateless/env-driven shell over existing
Worker services; doors execute in the Worker (A2A workerHandler
surfaces, mesh doors, HTTP intercepts, MCP/search routes), wrangler
v21 `deleted_classes` names all five, classes archived path-mirrored.
Remainder with named blockers: OrchestratorAgent (chat host, mas\_\*
DO stores, ledger owner, alarm callbacks), ScheduledAgent (alarm
plane, COO-owned), ResearchAgent (DO latest/history +
blob storage, tenant turn), TradingAgent (approval draft store in
DO storage, saga/workflow settle door).
Legacy batch (2026-12-23): final 20 deprecated-in-src (CSS 11, data schema 8, SupraTik 1) batch-cut-over to canonical homes, bodies unchanged, importers rewired, deprecated copies archived path-mirrored; pin 20 -> 0.

DO4 remainder (2026-12-24): bound DO classes stay 4
(OrchestratorAgent, ScheduledAgent, ResearchAgent, TradingAgent;
wrangler migrations to v21, no v22) — callers are not zero and
The callback alarm plane is still open, so removal now would be
fake equivalence. Landed in this slice: ResearchAgent latest/history
cut from DO KV (research:latest/research:history) to the existing
D1 research_runs store, user_login-keyed (one home, duplicate
retired); census pin tests/research_latest_history_d1_8389.test.ts.
Remainder per class is tracked as sub-items; batch removal
to zero only with live successors proven (SupraOne §10).

Snap doors: slack_send_pre_trade_approval joins the synchronous
tool set (approval ticket executes inline, never queued); dispatch
pub_slack_transaction_snap remains synchronous.
DO exit batch (2026-12-24): bound DO classes 4 -> 3
(OrchestratorAgent, ScheduledAgent, ResearchAgent; wrangler v22
deleted_classes ["TradingAgent"] only). TradingAgent full exit:
Worker free-function executor (env, explicit login), drafts D1
mas_trades, audit D1 mas_events (blocking before decide/settle),
approval start/decide via TRADE_WORKFLOW binding through
workflowInstanceSeam, tradingDoor/saga/workflow/A2A direct calls.
Named non-equivalence: SDK host-door origin stamp/tracking/retry
not reproduced; in-flight approval + CAS claim window remainder
ResearchAgent excluded: COO owns Research full exit; no Research files in this slice.
Orchestrator slice (binding stays, Think chat): IdP config
route regression rewired from missing Orchestrator RPCs to
D1 resolveSupraSec(env). ScheduledAgent excluded deliberately:
SDK alarms are the only live clock.

## 7. Seeding conformance delta

### 7.1 Plan record

Touched in this slice: 46 file(s) under `src/supra/supraflo/`
(adapters/chainPipelineJobs.ts, adapters/inMemoryWorkflowAdapter.ts, adapters/optionsChainPipelineJobs.ts, adapters/optionsPipelineJobs.ts, adapters/optionsWorkflowHost.ts, adapters/researchPipelineJobs.ts, adapters/researchWorkflowHost.ts, adapters/screenerPipelineJobs.ts). Seed definitions live in `src/supra/supraflo/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before the seeding programme closes.

SupraSoc tenant-administration synchronous classification is defined once in the solution document (§2.8) and linked, not restated, in this plan record.

Plan progress: catalogue operation landed first in the SupraFlo-first sequence; workflows, schema and doors follow in serial PRs to 100% resident.

### 7.2 Seeding conformance delta (successor slice)

Touched in this slice: 49 file(s) under `src/supra/supraflo/`
(adapters/chainPipelineJobs.ts, adapters/inMemoryWorkflowAdapter.ts, adapters/optionsChainPipelineJobs.ts, adapters/optionsPipelineJobs.ts, adapters/optionsWorkflowHost.ts, adapters/researchPipelineJobs.ts, adapters/researchWorkflowHost.ts, adapters/screenerPipelineJobs.ts). Seed definitions live in `src/supra/supraflo/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before the seeding programme closes.

For the SupraSoc tenant-administration synchronous classification, see the one home in the solution document (§2.8); this successor-slice record does not restate it.

## 8. Status tracking carried from the capability document

Configuration, coverage and standalone-boundary status as recorded in the
capability document before the 2026-12-30 cleanup:

**Today (verified):** configuration is spread across ~9 files plus D1 settings
and env vars; externalization is incomplete (the shard timeout has
landed, retired onto the stage-deadline knob). Consolidation into one
directory with a zero-config-in-code census pin is an open programme.

Retiring the `mas_async_jobs` row as a second ledger is open under
SupraRec's one-ledger contract.

SupraFlo code is converging into the home (slices 1-4, 6-8;
remainder itemized in `docs/plans/supraflo-migration-7948-census.md`) and deploys only inside the
single Worker. One codebase boundary with SupraHub-common dependencies only,
proven by a standalone Worker deployment of the stock screener, is open
and blocked on configuration consolidation and the bespoke screener
step-family retirement.

  Registered identities, catalogues, vocabulary/pickers, and step registration
  are SupraReg's contract ([`suprareg.md`](../supra/suprareg.md)). Catalogue→D1 seeding
  and UX stage editing are open.

  Combinatorial conformance across controls × dispatch × exec modes is
  (open).
- **Lifecycle** is engine-owned on every residency: run, pause, resume, cancel,
  retry, replay, rerun, restart, stop, settle. Resume continues the same run
  from its checkpoint under the pinned definition version; retry starts a new
  run; replay reproduces a past run/stage under its recorded version.
- **Human-in-the-loop:** the stage runner has no human-wait invocation mode
  today; an engine-level HITL stage type is open, filed only.

produces a named skip state (`deliverSkipReason`), never silence. Per-stage
delivery notifications are open.


The bespoke screener step family (`enrich.screener`/`analyze.screener`) still
runs in the spec; deleting it in favour of generic steps/ports is open.
Async-job execution has converged onto the engine; retiring the
legacy async-job row as a second ledger remains outstanding under the
one-ledger contract.

## 9. Risks

| Risk | Consequence if unmanaged | Mitigation in this plan |
|---|---|---|
| Residency claimed on sync-host evidence | A family reported done while still host-resident or Durable-Object-dependent | Done test is R2-only, per family, live proof included (§4.5); no Durable Object dependency in any slice |
| Control plane stays on the scheduled-agent host | Deterministic work keeps running in an agent host; parity stalls at feed | One dispatch widening moves the control plane off the host first (slice A1, §4.6) |
| Scheduled goals remain host-resident | Goal firing has no R2 path while jobs move | Goal machinery is its own slice (C, §4.6), not an afterthought |
| A second ledger survives | Run truth splits between the unified ledger and the legacy async-job row | Ledger retirement is a named open item (§8); one-ledger contract governs |
| Configuration stays in code | Defaults drift per family; operators cannot manage values | Zero configuration in code; consolidation with a census pin (§8) |
| Proof by banner instead of counts | Merged or deployed reported as delivered and usable | Expected-versus-actual counts and per-family live proof before done (§§4.3.2, 4.5) |
| Move slices change behaviour | Relocation into the capability home breaks execution semantics | Import-path-only slices, pins ratcheted never weakened (§6) |
| Unsurfaced capabilities stay unsurfaced | Built work no operator, schedule or conversational surface can reach | Every developed capability gets a surface or a filed gap (§5.2) |

## 10. Document history

One entry per change to this document, newest first.

| Date | Change |
|---|---|
| 2026-12-30 | Professional numbered structure (Option B): uniformly numbered headings and subheadings (§§1–16, x.y/x.y.z), table of contents and index, this changelog; every content line preserved verbatim, headings and internal cross-references renumbered only; pointer stubs and inbound anchors updated to §14/§15 |
| 2026-12-30 | Folded `supraflo-exe.md` (295 lines) and `supraflo-r2-parity.md` (196 lines) whole and losslessly into this canonical document (492 → 1000 lines) as the execution-model and R2-parity sections; both former files retained as 7-line pointer stubs; generated index regenerated; SupraWay document kept separate with pointers both ways |

## 11. Changelog

| Date | Change |
|---|---|
| 2027-01-01 | Sections renumbered into template order: §1 Purpose, §2 Scope, §3 Competitor-parity priorities, §4 R2 parity programme, §5 Open rulings and unsurfaced-work gaps, §6 Remaining MOVE census, §7 Seeding conformance delta, §8 Status tracking, §9 Risks, §10 Document history, §11 Changelog; table of contents, anchors and internal and cross-document references updated, content preserved losslessly |
| 2027-01-01 | One-home fix: SupraSoc tenant-administration synchronous classification held once in the solution document (§2.8); both restatements in this plan replaced with pointers |
| 2026-12-31 | Interim-template defects fixed: §1 Purpose, §2 Scope and §9 Risks added, document history and changelog renumbered §§10–11; inline programme-item references removed throughout (152 to 0) — items are named descriptively, slice and gap identifiers retained |
| 2026-12-30 | Plan established as the programme/status home: competitor-parity priorities, R2 parity programme, open rulings and gaps, MOVE census, seeding delta and status tracking moved losslessly from the capability document |
