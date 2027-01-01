# SupraFlo plan

Programme and status tracking for the SupraFlo capability. The capability
account is [`../supra/supraflo.md`](../supra/supraflo.md); the design is
[`../architecture/solution/supraflo-solution.md`](../architecture/solution/supraflo-solution.md);
decisions are recorded in
[`../architecture/adr/application/0040-supraflo-execution-residency-and-identity-decisions.md`](../architecture/adr/application/0040-supraflo-execution-residency-and-identity-decisions.md);
the governed way document is
[`../supra/supraways/supraflo-supraway.md`](../supra/supraways/supraflo-supraway.md).

Sections 1–6 were moved losslessly from the capability document on
2026-12-30 (#9148), where programme tracking had been folded by #9141/#9144;
headings were renumbered only.

## Contents

| § | Section |
|---|---|
| 1 | [1. Competitor-parity priorities](#1-competitor-parity-priorities-w1w10-workflow-runtime-first) |
| 2 | [2. R2 parity programme](#2-r2-parity-programme) |
| 3 | [3. Open rulings and unsurfaced-work gaps](#3-open-rulings-and-unsurfaced-work-gaps) |
| 4 | [4. Remaining MOVE census and seeds/config shape](#4-remaining-move-census--seedsconfig-shape-79488208-2026-12-23) |
| 5 | [5. Seeding conformance delta](#5-seeding-conformance-delta) |
| 6 | [6. Status tracking carried from the capability document](#6-status-tracking-carried-from-the-capability-document) |
| 7 | [7. Document history](#7-document-history) |
| 8 | [8. Changelog](#8-changelog) |

**Index:** this table of contents indexes the plan; the generated folder index is [`index.md`](index.md).

## 1. Competitor-parity priorities (W1–W10, workflow-runtime first)

1. W1 determinism enforcement (#5280)
2. W2 version pinning (#5278)
3. W3 exactly-once edge (#5586)
4. W4 signals/queries (#5279)
5. W5 platform sleep/retry/rollback adoption (#5782/#5958)
6. W6 observability on every host (#5489)
7. W7 journal-as-spec (#3220/#4808)
8. W8 portability (#5277)
9. W9 UX control parity
10. W10 async-job convergence (#5769)

Each item's done test is end-to-end on R2 under the §3 directive.

## 2. R2 parity programme

Moved 2026-12-30 (#9148) from the capability document `docs/supra/supraflo.md`, where it had been folded by #9141; programme tracking lives in this plan, not in the capability document. The former `docs/supra/supraflo-r2-parity.md` pointer stub was archived path-mirrored 2026-12-30 (#9159); this section is its successor.

### 2.1 SupraFlo R2 parity

The program doc for [SupraFlo R2 parity](https://github.com/Qunsultant/cfagent/issues/6783)
(#6783, sub-issue of #6704). The issue is the working
record; this doc is the durable read of it. Where the two disagree, the
issue wins and this doc is corrected.

**Verified against main `1f596673e` (2026-11-29).** The state below was
verified on main `b8f91d4c7`; the commits since (`#6147`, `#6732`, `#6763`)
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

### 2.2 What this is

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
enableable for R2. This supersedes the #4171 design note that the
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

### 2.3 Current state

#### 2.3.1 Done

- Feed jobs run on R2 by default (#4171, PR #6702).
  `resolveFeedJobResidency` returns `"workflow"` when unset
  (`src/services/feedJobResidency.ts:26-35`).
- Run ledger unified in D1 (#6101 / #6103 / #6235 / #6609). The DO
  `job_run_records` table is frozen pre-cutover history, not a live split.
- The ScheduledAgent door as control plane was the documented R2 design
  (#4171) — SUPERSEDED 2026-11-29 by owner directive (no DO dependency;
  DOs are for agent work only). The control plane moves off the DO as part
  of this program.
- Screener, trading, payment and saga execute on R2 on-demand via their
  mesh doors (`ScreenerScreenWorkflow`, `TradingTradeWorkflow`,
  `PaymentWorkflow`, `SAGA_WORKFLOW`).

#### 2.3.2 Remaining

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
4. **Cleanup, not parity:** #6627 DROP of the frozen DO `job_run_records`
   table is unmerged.

#### 2.3.3 Per-family status

| Family | Dispatch | Execution |
|---|---|---|
| Feed | R2 (default) | R2 (`JobPipelineWorkflow`) |
| Screener | R2 on-demand (mesh door); R1 via scheduled pipeline | R2 on-demand; R1 host for pipeline-composed steps |
| Trading | R2 on-demand (mesh doors) | R2 |
| Payment | R2 on-demand (mesh door) | R2 |
| Saga | R2 on-demand (`POST /api/saga/start`) | R2 |
| Scheduled goals | R1 (DO goals + firing claims) | R1 host dispatch |

### 2.4 Job inventory

The full inventory is [`jobs-list.md`](../operations/jobs-list.md). In brief:

- **The pipeline** — one job, five stages (feed → enrich → analyze →
  generate → deliver + chains), parameterized by feed. The 19 quotes feeds
  are parameter sets; the 95 catalog entries are scheduled instances. The
  R2 work is one dispatch widening, not 95 migrations.
- **Pipeline-composed step families** (A2, #6797): options screen, options
  chain (6 steps), screener pipeline steps — steps already composed in R2,
  verification owed.
- **Discrete scheduled jobs** (A3, #6798): 14 — nightly OODA research,
  `autonomousGoalScreen`, `autonomousStrategyDiscovery`,
  `autonomousOptionsAnalysis` (direct branch), `opportunity-hunt`,
  `index-refresh-wikipedia`, lifecycle digest pass, reflection rider,
  strategy-weight adaptation rider, reports canonical-index backfill rider,
  retention pass, stale-ledger sweep, stale-async-job sweep.
- **Conditional candidates** (B, #6799): 8 — each moves to R2 once its
  condition is met (D1 ports, fetcher binding, design, or arming
  confirmation).
- **Scheduled goals** (C, #6800): goal machinery off the R1 DO.
- **Already R2:** the one feed job (26 configurations) +
  `autonomousMarketScreen`. Trading, payment and saga have no scheduled
  paths — on-demand, already R2.
- **Not candidates:** DO-bound metering / session work, descriptor-only
  phantom operations, per-draft / per-reminder one-shot alarms,
  `agentic-loop` model-turn loops. Provisioning welcome is event-driven,
  not scheduled. `feed.refresh_all` does not exist on current main
  (removed, #4306 S2).
- **Unknown — trace before classifying:** Stock Copilot cycle task,
  strategy-scan observe tasks, `qa.run_sweep` real execution, bodies not
  read (reflection rider, retention pass).

#### 2.4.1 Notes the plan must carry

- Seed states are not live states: `nightly-research`, `token-renewal`,
  `retention` seeded paused/monthly; `daily-social-post`,
  `index-refresh-holdings` disabled. Decide each item's intended cadence
  explicitly.
- Only one Worker cron is live (hourly heartbeat watchdog); duty work rides
  the ScheduledAgent SDK heartbeat alarm (default 1800s). The tick's move
  off the DO is part of the A1 design — the R2 dispatcher lives in the
  Worker / workflow runtime, not the DO.
- Goals live in D1 (`unified_schedules`, kind=`goal`); the DO `goals` key is
  never read (#6503). Goal firing records `workflowId: null` — that comment
  is the gap stated in code.
- No schedules have migrated to workflow bindings yet; that migration is a
  separate follow-up.

### 2.5 Done test (per family, per the directive checklist)

Definition, dispatch, execution, journal/checkpoints, lifecycle controls,
records/ledger, observability, UX/API/MCP surfaces, live proof — all on R2.
A family counts as done only when every item holds on R2.

Program-wide rule (owner directive 2026-11-29): **no DO dependency** — DOs
are for agent work only. Every slice's done test includes: no DO
dependency; all jobs R2 by default and enableable for R2.

### 2.6 Slices

| Slice | Issue | Scope |
|---|---|---|
| A1 — one dispatch widening + control plane off the DO | #6796 | Widen `dispatchScheduledPipelineJob` from feed-only to all families; move the dispatch door off the ScheduledAgent DO |
| A2 — pipeline-composed step families | #6797 | Options screen, options chain, screener steps onto R2 with verification |
| A3 — discrete scheduled jobs (14) | #6798 | Each of the 14 onto R2 with live proof |
| B — conditional candidates (8) | #6799 | Move to R2 once each condition is met |
| C — scheduled goals off the R1 DO | #6800 | Goal firing and goal operations execute on R2 |

### 2.7 Scope

Issue-only program at filing; the build was directed by the owner
2026-11-29 (docs first, then slices A1–C in order). Slice builds land as
their own PRs. Live verification is by the owner via a non-cloud browser
after the build lands.

### 2.8 Related

- Parent: #6704 (SupraLab/SupraHub architecture; the directive lives there)
- #3700 (generic workflow capability; SupraFlo is a shared runtime consumed
  by every platform)
- #4171 (feed R2), #6101 / #6103 / #6235 / #6609 (ledger unification),
  #6627 (DROP cleanup)
- #3121 (scheduling consolidation — SupraTik; separate program)

### 2.9 Ownership

Program: SupraFlo parity (#6783), coordinated under #6704.

## 3. Open rulings and unsurfaced-work gaps

### 3.1 Open rulings

- Enumerate the research types beyond OODA (Holly etc. — later).
- Generation id canonical shape (settled by the uniform convention: `gen:<runBody>`).
- Goal record id prefix (gap G12 — unverified on main).

---

### 3.2 Unsurfaced-work gaps (filed 2026-11-17)

A survey of fresh main (2026-11-17) found 22 capabilities developed but not surfaced through UX, schedules, Copilot, or autopilot. Each is filed as a sub-issue; the umbrella parent is #5199. The full report (evidence per gap, deliberately-unsurfaced items) lives in the survey workspace (`~/workspace/verify-priority-queue/4774/unsurfaced/gaps-report.md`).

14 gaps attach to #5199 because their domain parents were closed at filing (verified 2026-11-17); the closed parent is named as Related in each issue body. 8 attach to their open domain parents.

| Gap | Capability | Issue | Parent |
|---|---|---|---|
| U-01 | Ranked stock setups (Top setups) — the stock-side pick | #5200 | #5199 |
| U-02 | Judge-score display reads a field the writer never sets | #5201 | #5058 |
| U-03 | LLM-vs-quant comparison track record across runs | #5202 | #5199 |
| U-04 | Copilot intents never become proposals (High) | #5203 | #5199 |
| U-05 | List pending workflow-backed trade-approval waits | #5204 | #5199 |
| U-06 | Surface rebalance proposals (route + panel) | #5205 | #5199 |
| U-07 | First producer for composition repairs | #5206 | #5199 |
| U-08 | Wire goal-scenario discovery triggers | #5207 | #5199 |
| U-09 | Proactive hedge check (schedule / on position open / MCP) | #5208 | #5199 |
| U-10 | Generate the MCP explorer catalog from the live tool list | #5209 | #3695 |
| U-11 | Monthly product-mix review: trigger + review surface | #5210 | #2620 |
| U-12 | Production trigger for the golden-task eval harness | #5211 | #5199 |
| U-13 | Hand introspection proposals to the proposal pipeline | #5212 | #5058 |
| U-14 | Wire sandbox strategy synthesis into the self-RSI path + activation cards | #5213 | #5056 |
| U-15 | Select the dataset-backed options-chain source when fresh | #5214 | #5199 |
| U-16 | Wire the per-tenant credential store into resolution + migrate | #5215 | #5199 |
| U-17 | Per-family pipeline-job schedule tools | #5216 | #5199 |
| U-18 | Daily QA sweep: implement the sweep or remove the goal | #5217 | #5199 |
| U-19 | Opportunity hunt: implement the hunt or remove the goal | #5218 | #4174 |
| U-20 | Read surface for the resource comparison report | #5219 | #1819 |
| U-21 | Schedule / goal approvals queue in the live approvals tab | #5220 | #3122 |
| U-22 | List / inspect surface for synthesized goal chains | #5221 | #5199 |

The surfacing rule these gaps establish: every developed capability gets at least one of UX / schedule / Copilot / autopilot — a capability with none of the four is a gap, filed here.

---

## 4. Remaining MOVE census + seeds/config shape (#7948/#8208, 2026-12-23)

Census A MOVE list (60): union of #8271 + #8151-successor moved 38; the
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

DO extraction (#8143): TickerAgent retired — bound DO classes 10 → 9.
Ticker-push record control is D1-direct (shared helpers in
`src/services/unifiedScheduleManagement.ts` via the SupraTik schedules
handler); wrangler v20 `deleted_classes: ["TickerAgent"]`; class archived
path-mirrored with SupraOne evidence in the PR.

Legacy remainder #8371 (2026-12-23): ScheduleRunLedgerPanel archived to `archive/src/client/` after test migration to WorkflowRunsPanel (one ledger); deprecated-in-src pin 21 -> 20, remainder tracked #8142.

DO batch extraction (#8143, 2026-12-23): BrowserAgent, SlackAgent,
AiSearchAgent, SandboxAgent and PaymentsAgent retired — bound DO
classes 9 → 4. Each was a stateless/env-driven shell over existing
Worker services; doors execute in the Worker (A2A workerHandler
surfaces, mesh doors, HTTP intercepts, MCP/search routes), wrangler
v21 `deleted_classes` names all five, classes archived path-mirrored.
Remainder with named blockers: OrchestratorAgent (chat host, mas\_\*
DO stores, ledger owner, alarm callbacks), ScheduledAgent (alarm
plane, COO #7604/#7605/#7607), ResearchAgent (DO latest/history +
blob storage, tenant turn), TradingAgent (approval draft store in
DO storage, saga/workflow settle door).
Legacy batch #8142 (2026-12-23): final 20 deprecated-in-src (CSS 11 #8368, data/schema 8 #8369, SupraTik 1 #8370) batch-cut-over to canonical homes, bodies unchanged, importers rewired, deprecated copies archived path-mirrored; pin 20 -> 0.

DO4 remainder (#8389, 2026-12-24): bound DO classes stay 4
(OrchestratorAgent, ScheduledAgent, ResearchAgent, TradingAgent;
wrangler migrations to v21, no v22) — callers are not zero and
#7605 callback alarm plane is still open, so removal now would be
fake equivalence. Landed in this slice: ResearchAgent latest/history
cut from DO KV (research:latest/research:history) to the existing
D1 research_runs store, user_login-keyed (one home, duplicate
retired); census pin tests/research_latest_history_d1_8389.test.ts.
Remainder per class is tracked on #8389 sub-issues; batch removal
to zero only with live successors proven (SupraOne §10).

Snap doors (#8388): slack_send_pre_trade_approval joins the synchronous
tool set (approval ticket executes inline, never queued); dispatch
pub_slack_transaction_snap remains synchronous.
DO exit batch (#8470, 2026-12-24): bound DO classes 4 -> 3
(OrchestratorAgent, ScheduledAgent, ResearchAgent; wrangler v22
deleted_classes ["TradingAgent"] only). TradingAgent full exit:
Worker free-function executor (env, explicit login), drafts D1
mas_trades, audit D1 mas_events (blocking before decide/settle),
approval start/decide via TRADE_WORKFLOW binding through
workflowInstanceSeam, tradingDoor/saga/workflow/A2A direct calls.
Named non-equivalence: SDK host-door origin stamp/tracking/retry
not reproduced; in-flight approval + CAS claim window remainder
#8472. ResearchAgent excluded: COO owns Research full exit
(#8468 / PR #8492); no Research files in this slice.
Orchestrator slice (binding stays, Think chat #7456): IdP config
route regression (#8471) rewired from missing Orchestrator RPCs to
D1 resolveSupraSec(env). ScheduledAgent excluded deliberately:
SDK alarms are the only live clock (#7605).

## 5. Seeding conformance delta

### 5.1 Plan record

Touched in this slice: 46 file(s) under `src/supra/supraflo/`
(adapters/chainPipelineJobs.ts, adapters/inMemoryWorkflowAdapter.ts, adapters/optionsChainPipelineJobs.ts, adapters/optionsPipelineJobs.ts, adapters/optionsWorkflowHost.ts, adapters/researchPipelineJobs.ts, adapters/researchWorkflowHost.ts, adapters/screenerPipelineJobs.ts). Seed definitions live in `src/supra/supraflo/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

SupraSoc tenant administration is synchronous as `mcp_soc_manage_tenants` (#7793); the legacy `manage_tenants` name is retired from the synchronous classification.

Plan progress (#8141): catalogue operation landed first in the SupraFlo-first sequence; workflows, schema and doors follow in serial PRs to 100% resident.

### 5.2 Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 49 file(s) under `src/supra/supraflo/`
(adapters/chainPipelineJobs.ts, adapters/inMemoryWorkflowAdapter.ts, adapters/optionsChainPipelineJobs.ts, adapters/optionsPipelineJobs.ts, adapters/optionsWorkflowHost.ts, adapters/researchPipelineJobs.ts, adapters/researchWorkflowHost.ts, adapters/screenerPipelineJobs.ts). Seed definitions live in `src/supra/supraflo/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

SupraSoc tenant administration is synchronous as `mcp_soc_manage_tenants` (#7793); the legacy `manage_tenants` name is retired from the synchronous classification.

## 6. Status tracking carried from the capability document

Configuration, coverage and standalone-boundary status as recorded in the
capability document before the 2026-12-30 cleanup (#9148), verbatim:

**Today (verified):** configuration is spread across ~9 files plus D1 settings
and env vars; externalization is incomplete (#6755 open; #6756 covered by
#6799; #6757 landed — the shard timeout is retired onto the stage-deadline
knob). Consolidation into one directory with a zero-config-in-code census pin is
programme #6899 (open).

`mas_async_jobs` row as a second ledger is #5769 (open) under SupraRec's
one-ledger contract.

SupraFlo code is converging into the home (slices 1-4, 6-8 #7948;
remainder itemized in `docs/plans/supraflo-migration-7948-census.md`) and deploys only inside the
single Worker. One codebase boundary with SupraHub-common dependencies only,
proven by a standalone Worker deployment of the stock screener, is #6900
(open; blocked on #6899 and #5828).

  Registered identities, catalogues, vocabulary/pickers, and step registration
  are SupraReg's contract ([`suprareg.md`](suprareg.md)). Catalogue→D1 seeding
  and UX stage editing are #6897 (open).

  Combinatorial conformance across controls × dispatch × exec modes is #6910
  (open).
- **Lifecycle** is engine-owned on every residency: run, pause, resume, cancel,
  retry, replay, rerun, restart, stop, settle. Resume continues the same run
  from its checkpoint under the pinned definition version; retry starts a new
  run; replay reproduces a past run/stage under its recorded version.
- **Human-in-the-loop:** the stage runner has no human-wait invocation mode
  today; an engine-level HITL stage type is #6844 (open, filed only).

produces a named skip state (`deliverSkipReason`), never silence. Per-stage
delivery notifications are #6896 (open).


The bespoke screener step family (`enrich.screener`/`analyze.screener`) still
runs in the spec; deleting it in favour of generic steps/ports is #5828 (open).
Async-job execution converged onto the engine via #6554; retiring the

## 7. Document history

One entry per change to this document, newest first.

| Date | Change | Issue / PR |
|---|---|---|
| 2026-12-30 | Professional numbered structure (Option B): uniformly numbered headings and subheadings (§§1–16, x.y/x.y.z), table of contents and index, this changelog; every content line preserved verbatim, headings and internal cross-references renumbered only; pointer stubs and inbound anchors updated to §14/§15 | #9143 |
| 2026-12-30 | Folded `supraflo-exe.md` (295 lines) and `supraflo-r2-parity.md` (196 lines) whole and losslessly into this canonical document (492 → 1000 lines) as the execution-model and R2-parity sections; both former files retained as 7-line pointer stubs; generated index regenerated; SupraWay document kept separate with pointers both ways | #9140 / PR #9141 |

## 8. Changelog

| Date | Change |
|---|---|
| 2026-12-30 | Plan established as the programme/status home: competitor-parity priorities, R2 parity programme, open rulings and gaps, MOVE census, seeding delta and status tracking moved losslessly from the capability document (#9148) |
