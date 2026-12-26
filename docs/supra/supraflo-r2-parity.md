# SupraFlo R2 parity

The program doc for [SupraFlo R2 parity](https://github.com/Qunsultant/cfagent/issues/6783)
(#6783, sub-issue of #6704, lane:cto-mbshr). The issue is the working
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
[`supralab.md`](supralab.md)
§5.

## What this is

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

## Current state

### Done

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

### Remaining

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

### Per-family status

| Family | Dispatch | Execution |
|---|---|---|
| Feed | R2 (default) | R2 (`JobPipelineWorkflow`) |
| Screener | R2 on-demand (mesh door); R1 via scheduled pipeline | R2 on-demand; R1 host for pipeline-composed steps |
| Trading | R2 on-demand (mesh doors) | R2 |
| Payment | R2 on-demand (mesh door) | R2 |
| Saga | R2 on-demand (`POST /api/saga/start`) | R2 |
| Scheduled goals | R1 (DO goals + firing claims) | R1 host dispatch |

## Job inventory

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

### Notes the plan must carry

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

## Done test (per family, per the directive checklist)

Definition, dispatch, execution, journal/checkpoints, lifecycle controls,
records/ledger, observability, UX/API/MCP surfaces, live proof — all on R2.
A family counts as done only when every item holds on R2.

Program-wide rule (owner directive 2026-11-29): **no DO dependency** — DOs
are for agent work only. Every slice's done test includes: no DO
dependency; all jobs R2 by default and enableable for R2.

## Slices

| Slice | Issue | Scope |
|---|---|---|
| A1 — one dispatch widening + control plane off the DO | #6796 | Widen `dispatchScheduledPipelineJob` from feed-only to all families; move the dispatch door off the ScheduledAgent DO |
| A2 — pipeline-composed step families | #6797 | Options screen, options chain, screener steps onto R2 with verification |
| A3 — discrete scheduled jobs (14) | #6798 | Each of the 14 onto R2 with live proof |
| B — conditional candidates (8) | #6799 | Move to R2 once each condition is met |
| C — scheduled goals off the R1 DO | #6800 | Goal firing and goal operations execute on R2 |

## Scope

Issue-only program at filing; the build was directed by the owner
2026-11-29 (docs first, then slices A1–C in order). Slice builds land as
their own PRs. Live verification is by the owner via a non-cloud browser
after the build lands.

## Related

- Parent: #6704 (SupraLab/SupraHub architecture; the directive lives there)
- #3700 (generic workflow capability; SupraFlo is a shared runtime consumed
  by every platform)
- #4171 (feed R2), #6101 / #6103 / #6235 / #6609 (ledger unification),
  #6627 (DROP cleanup)
- #3121 (scheduling consolidation, CEO lane — SupraTik; separate program)

## Ownership

Program owner: CTO lane (SupraFlo supraStack owner per `config/brand.json`:
CTO, Technology platform). Filed by COO-spr9 at owner direction; build
coordinated by COO-spr9.
