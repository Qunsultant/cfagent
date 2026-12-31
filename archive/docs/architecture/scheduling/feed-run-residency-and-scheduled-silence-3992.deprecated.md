# Deprecated — feed-run-residency-and-scheduled-silence-3992.md (taxonomy migration)

> **Deprecated 2026-12-23 (architecture taxonomy migration, #8051).**
> Consolidated verbatim into SupraTik solution document.
> Successor: `docs/architecture/solution/supratik-solution.md`.
> Archived path-mirrored; original preserved verbatim below.
> superseded-by: docs/architecture/solution/supratik-solution.md

---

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
  the same Orchestrator gateway as a host-resident run did. Parity is
  pinned by `tests/feed_workflow_residency_4171.test.ts` (dataset
  records, run records, surface views, and outcome rows match
  across residencies).
- **The dispatch facts ride the payload.** The workflow payload
  carries the acting user login, the firing schedule id, the
  operation (run / resume / retry / stage actions / replays), and
  the #6584 provenance carrier, so per-login providers resolve
  exactly as at the host gateway and the terminal record joins to its
  schedule. The gateway awaits the specific workflow instance it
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
