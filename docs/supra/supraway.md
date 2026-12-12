# SupraWay — the ways of working in SupraHub

**Status:** Capability document, 2026-12-01. Issue: #7013.
**Addition 2026-12-03:** 18 stockscr-unification ways for issue #7131 (§2,
"Stockscr unification ways"), retiring the three stockscr implementations
into the one job `job:screener` on `JobPipelineWorkflow` (R2). The catalogue numbering in [`suprahub.md`](suprahub.md) §11 is SW-1…SW-58. The SW-19+ numbering follow-up — open since #7131 — is resolved by #7266 (2026-12-06): the #7131 ways are SW-19…SW-36, the #7146 ways SW-37…SW-39, the API ways SW-40…SW-42, the singular responsibility way SW-43, the five ways SW-44…SW-48, and the conforming-surface way SW-49. Numbering is the catalogue slot.
**Addition 2026-12-04:** the singular responsibility and implementation way
for issue #7165 (§2, "Singular responsibility and implementation way") —
one responsibility, one implementation; holistic, platform-wide, full-stack
change; no extraneous guards — first applied by the SupraPub build, which
removes the duplicate scheduled-screen delivery and the extraneous dedup
guard. Numbered SW-43 by #7266 (2026-12-06).
**Addition 2026-12-06:** consolidation (issue #7266): this doc becomes the one home for the ways of working. The definition doc (`~/workspace/docs/agentic-ways-of-working.md`) and the program doc (`~/workspace/docs/cfagent-one-way-program.md`) are retired; their content now lives here (§§6–14). One-Way Building is SW-50 (its mechanism, the register, is not on main yet). The catalogue numbering in [`suprahub.md`](suprahub.md) §11 is SW-1…SW-58.
**Capability map:** [`supralab.md`](supralab.md). **Execution account:**
[`supraflo.md`](supraflo.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraWay owns the catalogue of ways of working in SupraHub: the named
operating patterns by which SupraStack capabilities are combined for a run,
a door, a schedule, a payment, a research loop, or a human approval. A way
names the variation chosen — deterministic or non-deterministic, dispatch
mode, residency, exec-mode axes, attended or unattended, agent-backed or
deterministic stage — so the choice is explicit, recorded, and repeatable.

SupraWay is a pattern catalogue, not an executor. SupraFlo executes the chosen
way; SupraReg registers definitions/steps a way may select; SupraSet resolves
the values a way consumes; SupraWho carries the actor context; SupraRec
records which way actually ran. A way that cannot name its mechanism on main
is approved, with its mechanism outstanding.

This doc is the one home for the ways of working: the catalogue (§§1–5), the families (§6), the doctrine (§7), the improvement plan (§8), the survey (§9), the baseline and measures (§10), the programme (§11), the ops placeholders (§12), and the open items (§13). Detail lives in the docs named in §14; this doc states the plan and links, it does not copy them.

## 1. What a way is

A SupraWay entry names:

| Field | Meaning |
|---|---|
| Intent | The work pattern being chosen, in business terms. |
| Determinism | Deterministic, non-deterministic, or mixed with the non-deterministic leg named. |
| Dispatch | Manual, triggered, scheduled, copilot, autopilot, event, or replay/resume kind where applicable. |
| Residency | R1 sync-host, R2 workflow, or R3 in-memory, with R2 the target residency. |
| Exec mode | Concurrency, pacing, delivery, shape, and durability axes for the run/stage. |
| Attendance | Attended (user present/authorizing now) or unattended (timer/copilot/autopilot), where money or approval gates depend on it. |
| Evidence | The SupraRec record fields that prove the way ran: trigger/kind, definition version, stage checkpoints, counts, refs, delivery/payment outcomes. |

A way is valid only when every field it claims resolves through an existing
mechanism or names the issue that will land it. A way must never silently
downgrade: a non-deterministic request that cannot run non-deterministically
refuses by name rather than becoming a deterministic run.

## 2. Ways grounded on main

### Deterministic screen way

The default stock/options screen way is deterministic: registered definition,
SupraFlo stages, D1 checkpoints, report generation, SupraPub delivery. The
mesh screen door refuses unknown screen modes and refuses a screen intent on
a deterministic run, because the intent would otherwise be silently ignored.

### Non-deterministic screen way

The non-deterministic screen way is a per-run selection:
`screenMode: "non-deterministic"` plus a required screen intent. It is gated
by deployment configuration; when disabled, the door refuses with
`nd_mode_unavailable` and does not downgrade to deterministic. When enabled,
the interpretation leg proposes criteria from intent while money/screening
deterministic legs remain deterministic services. This way is landed as a
door mode; broader non-deterministic ways are proposed only where a door or
definition names them.

### Dispatch ways

Dispatch mode is one vocabulary: `scheduled`, `manual`, `triggered`,
`copilot`, `autopilot` (`JOB_RUN_TRIGGERS`). Run kind is a second dimension:
original, re-run, resume, replay. Attended dispatch (`manual`, `triggered`)
may mint checkout where money gates allow it; unattended dispatch
(`scheduled`, `copilot`, `autopilot`) is coverage-only for money gates. A way
must state both dimensions when they affect gates or evidence.

### Residency ways

Residency is where a run executes: R1 sync-host, R2 workflow, R3 in-memory.
R2 workflow is the target residency and the preferred default by
configuration. Anything started on R2 computes on R2 and never wanders to a
Durable Object. R3 in-memory is tests/explicit ephemeral execution, not a
production durability claim.

### Exec-mode ways

`JobExecutionMode` varies by axes: concurrency (sequential/parallel), pacing
(batch/online), delivery (sync/async), shape (monolith/sharded), and optional
durability (durable/in-memory). Modes are set at the definition root and may
be overridden per node. A way that claims a combination must respect the
engine guard: online+sync is refused because sync cannot await an unbounded
stream's terminal state. Combinatorial conformance across controls × dispatch
× exec modes remains #6910 (open).

### Agent-backed and HITL ways

A stage may be agent-backed only when the stage itself is an agent stage;
workflow steps must not call agents as hidden helpers (#6699). Human-in-the-
loop waits exist in trade/payment/saga flows through workflow event waits,
but an engine-level HITL stage type for SupraFlo is #6844 (open, filed only).
SupraWay therefore names HITL as landed in specific payment/saga/trade flows
and proposed as a general SupraFlo stage type.

### Paid and saga ways

The paid way composes SupraVia door → SupraPay price/budget/coverage gate →
SupraFlo run → SupraPub delivery, with receipt evidence recorded. The saga
way composes paid screener → journey approval → trade leg with compensation
on failure. Payment/saga stage adoption onto the one SupraFlo engine remains
#3554/#3555 (open), so SupraWay names those ways as current compositions, not
as completed one-engine stage families.

### The replacement way (SW-17)

When a deterministic call lives in a duplicate home, move it to its one
registered home and delete the old path — never copy it. Intent: retire
the duplicate call site by moving it to the one home, so the platform
keeps one implementation of the call. Determinism: deterministic — the
move changes where a deterministic read or call executes, never its
outcome; any listing delta the new home introduces (for example the D1
session listing skipping revoked sessions) is named in the slice note,
not hidden. Evidence: the gate test that forbids the old call
(`tests/unidirectional_do_boundary.test.ts`) plus the slice's §15 note
on the program issue, which records each move. A site that cannot move
is named in the gate test as an exception with its reason and owner —
never silently. Grounded on main by #6935 slices 1–3 and the
unidirectional gate test plus the D1 ports: slice 4 (D18) moved the
admin tenant-queues handler's membership and session reads from the
SessionStore DO to the D1 ports, and the /clear forward stays as a named
exception because the transcript and messages it clears have no D1 home.
The name is a draft for the user to correct.
### The service way (SW-18)

When logic or config lives in a Durable Object — any DO, including an agent's
isolate — move it into a Worker service backed by D1, and put API and MCP
layers over that service. The DO keeps only what cannot move: the agent object
itself, a think wrapper that calls the service over MCP and holds no logic or
config. Intent: one implementation of every capability, defined once, stored
once in D1, exposed once through the API and MCP layers; no logic or config
duplicated between a DO and a service. Determinism: deterministic — the move
changes where deterministic work executes, never its outcome; the service is
the one implementation the route and the agent both call. Evidence: the gate
test that forbids the old call (`tests/unidirectional_do_boundary.test.ts`)
plus the slice's §15 note on the program issue, which records each move. A
site that cannot move is named in the gate test as an exception with its
reason and owner — never silently. Grounded on main by #7167 (the D7
synthesized-records source home: `saveSynthesized` dual-writes the full
record set into the D1 `agent_synthesized_source` table while the DO KV stays
authoritative) and by the #6935 slices, each moving a deterministic site to
its one D1-backed home. The name is a draft for the user to correct.
### Stockscr unification ways (#7131)

Issue #7131 retires the three stockscr implementations — the DO `runScreen`
(R1), `ScreenerScreenWorkflow` (R2), and the `JobPipelineWorkflow` R2
screen path — into one job, `job:screener`, on `JobPipelineWorkflow` (R2).
The engine already carries D1 run records, per-login `userLogin`, and
idempotent start; the only new engine capability is sync-await. There is no
data migration and no backfill: the old DO history stays frozen in place
(run-ledger way below). R2 only; no Durable Object in the execution path.
Each entry below names its mechanism on main where one exists.

#### Residency-agnostic code way (SW-19)

Handlers depend on ports, not on the host: the same code deploys on a Durable
Object and/or a Worker without change, and residency is configuration.
Intent: one implementation runnable anywhere. Determinism: as the job's.
Dispatch: any. Residency: R1/R2/R3 by configuration, R2 the preferred
default. Evidence: the run record's residency fields. Mechanism:
[`supraflo.md`](supraflo.md) §2 ("Any job must be runnable on any residency
by configuration, with R2 the preferred default"); the engine's journal ports
(`src/services/jobPipelineEngine.ts`) and the workflow port factories
(`src/workflows/createWorkflowPorts.ts`, `createJobPipelineWorkflowDeps`).
Landed as directive plus ports; R1 still hosts the scheduled pipeline today
and is low priority, so the way is proven on R2 evidence only.

#### Full-deps, no `as never` way (SW-20)

A dispatcher passes the full handler deps, typed; a cast hiding missing deps
is forbidden. Intent: a missing dependency fails at build/review time, never
as a live `is not a function`. Determinism: deterministic. Dispatch: any.
Residency: any. Evidence: the typed deps object at the dispatch seam.
Mechanism: the #7007 fix pattern — `src/server/routes/workerSchedulesContext.ts`
builds the full `SchedulesRouteDeps` (D1-backed list/get, signed-in login,
the one callback allow-lists) so the Worker schedules handler no longer calls
`handleSchedulesRoutes` with `{ env, audit } as never`, which had hidden the
missing `listSchedules` and failed live with "e.listSchedules is not a
function". This way prevents the #7047 bug class. Landed as a rule with the
#7007 precedent; `as never` still appears in older code
(`src/workflows/manualOptionsResidency.ts`), so the way is enforced by review
at each dispatch seam, not by a lint gate.

#### Failed-load-is-never-an-empty-state way (SW-21)

A failed load shows error + Retry, never an empty-state text. Intent: the
user can tell "nothing ran" from "the load failed". Determinism:
deterministic. Dispatch: n/a (read path). Residency: n/a. Attendance:
attended. Evidence: the error notice and the retry action in the record.
Mechanism (SupraExp way): `src/client/JobsPanel.tsx` already renders a
danger `Notice` ("Jobs failed to load or update") plus a Refresh button when
the jobs load fails. **Landed (#7131):** the Stock Hub's Autonomous Screen
panel (`src/client/StockHub.tsx`) and Morning Digest's Held-for-review panel
(`src/client/MorningDigest.tsx`) now render error + Retry and suppress the
empty text on a failed load — a failed load is never an empty state there.
The remaining run tables still render their `EmptyState` ("No runs yet")
underneath the notice when the load fails; the way lands for them when the
empty state is suppressed on failed load the same way.

#### One-implementation-irrespective-of-dispatch-mode way (SW-22)

Manual and scheduled dispatch run the same pipeline on the same residency:
one implementation, two doors. Intent: dispatch mode changes when and who,
never what runs. Determinism: as the job's. Dispatch: `manual` and
`scheduled` to the same job. Residency: R2. Evidence: the run record's
`trigger`/`scheduleId` on the same `jobId` and `definitionVersion`.
Mechanism: manual screens dispatch through `src/workflows/screenDispatch.ts`
and `CfWorkflowAdapter.start` (`src/workflows/cfWorkflowAdapter.ts`) into
`JobPipelineWorkflow`; scheduled screens fire from SupraTik into the same
host and the same registered definition (`screener` in
`src/config/jobDefinitionCatalog.ts`). Landed for the screener by #6836
(manual) and #7131 (scheduled joins the same job).

#### Run-ledger-as-the-one-record way (SW-23)

The run record in SupraRec D1 is the one record of a run. Intent: one run,
one row, one place to look. Determinism: deterministic. Dispatch: any.
Residency: R2 (recorded in D1). Evidence: the `JobRunRecord` fields —
`trigger`, `scheduleId`, `asyncJobId`, `workflowId`, `kind`,
`definitionVersion`, `userLogin` (per-login identity, stamped on the run).
Mechanism: `JobRunRecord` (`src/data/jobRunRecordPorts.ts`), D1 table
`job_run_records` ([`suprarec.md`](suprarec.md)). Migrate-and-freeze pattern:
the same-named DO table is frozen pre-cutover history. **No migration in
#7131:** this fix does no migration and no backfill; the DO history stays
frozen in place and is read as history, never merged into the D1 ledger.
Landed.

#### Thin-agent way (SW-24)

An agent owns the turn and the improvement loop, and delegates logic, data,
and execution to the platform; it never executes domain logic itself. Intent:
the agent decides and delegates; the platform computes. Determinism: mixed —
the agent leg is non-deterministic, the delegated legs stay deterministic.
Dispatch: `copilot`/`autopilot` (agent-backed turns). Residency: R2 for the
delegated run. Attendance: attended in Copilot, unattended in Autopilot.
Evidence: the run record carries the agent turn's provenance and the
delegated run's checkpoints. Mechanism: the orchestrator pattern
([`suprahub.md`](suprahub.md) §5.3) and the j-stack account
("Agents call doors and hosts; they are not the engine",
`docs/architecture/agentic/j-stack-workflow-engine.md`); enforced by the
#6699 guard — a workflow step must not call an agent unless the stage itself
is agent-backed (`tests/workflow_residency_no_agent_calls_6699.test.ts`).
Landed.

#### Copilot way (SW-25)

Human-in-the-loop, assisted: the agent proposes, the human approves each
consequential step or approves the plan; the loop pauses at decision points.
Intent: assistance with a human holding the consequential decisions.
Determinism: mixed — proposal non-deterministic, approved execution
deterministic. Dispatch: `copilot`. Residency: R2 for the executed run.
Attendance: attended. Evidence: the run record's approval/provenance fields
and the paused-then-resumed run kind. Mechanism: available through SupraExp
(`src/client/StockCopilotPanel.tsx`, `src/agents/prompts/stockCopilotPrompt.ts`;
`copilot` is a `JOB_RUN_TRIGGERS` dispatch mode), with HITL waits landed in
specific payment/saga/trade flows. Landed as the assisted loop; the general
per-step approval pause relies on flow-specific waits — a general SupraFlo
HITL stage type is #6844 (open), and the MCP trade path has no HITL gate
today (#3661).

#### Autopilot way (SW-26)

Fully autonomous: the agent runs the loop 24/7, decides within its mandate
and budget; humans approve only the exceptions — money movement, order
placement, anything irreversible ([`suprahub.md`](suprahub.md) §16.2).
Intent: unattended operation inside a bounded mandate. Determinism: mixed —
decisions non-deterministic, execution deterministic. Dispatch: `autopilot`.
Residency: R2. Attendance: unattended, with attended approval at exception
points. Evidence: the run record's mandate/budget refs and the exception
approvals. `autopilot` exists as a `JOB_RUN_TRIGGERS`
dispatch mode and unattended dispatch exists, but there is no named,
resumable autonomous loop entity on main — no mandate/budget record, no
24/7 loop runner — so the way has no mechanism yet. It is the Autopilot mode
of the loop way below, not a second system.

#### Loop way (SW-27)

The loop is a named, resumable entity, not a one-shot run. Intent: a standing
research/strategy loop the user starts, pauses, resumes, and stops.
Determinism: mixed — the loop's decisions non-deterministic, its runs
deterministic. Dispatch: `copilot`/`autopilot` per mode. Residency: R2.
Attendance: attended in Copilot, unattended in Autopilot. Evidence: the loop
record — state `running`/`paused`/`resumed`, sessions, universe, strategy
set — in D1, plus the per-run records it owns. No loop
entity exists on main; state, sessions, universe, and strategy set are not
configuration in D1 today. "Resume the loop" must continue from recorded
state, never restart — that continuation has no mechanism until the loop
record lands.

#### One-loop-two-modes way (SW-28)

Copilot and Autopilot are modes of the SAME loop, not two systems; mode is
configuration in SupraSet, switchable without changing logic or data. Intent:
one loop, two attendance modes. Determinism: mixed, as the loop way.
Dispatch: `copilot`/`autopilot` as mode values. Residency: R2. Attendance:
attended/unattended by mode. Evidence: the loop record's mode field and the
run records' dispatch mode. Depends on the loop way —
with no loop entity and no mode value in SupraSet, the switch has nothing to
switch. Mode is configuration (SW-14 the configured way) once the loop
record exists.

#### RSI self-learning way (SW-29)

The loop improves over agentic loops: outcomes recorded in SupraRec, judged
by SupraAud, evaluated by SupraSim; learning feeds back into strategy;
improvement is measured, not assumed; the loop never rewrites its own
evaluation criteria. Intent: the platform gets better by evidence, not by
assertion. Determinism: mixed — learning non-deterministic, judgement
deterministic. Dispatch: n/a (improvement plane). Residency: R2 for the
evaluated runs. Evidence: SupraAud verdicts over SupraRec records and
SupraSim evaluations, recorded per loop. The verdict
loop exists (SupraAud verdicts, the improvement plane in
[`suprahub.md`](suprahub.md) §7 and §12.3) and evaluation harnesses are open
(§14.7), but no mechanism feeds judged outcomes back into a loop's strategy,
measures the improvement, or pins the evaluation criteria against
self-rewrite. RSI is Phase 6, last, per the governed sequence.

#### Engine-improvement way (SW-30)

A fix lands in SupraFlo so all jobs benefit, not in a job; the screener is
the first consumer, not the only one. Intent: one fix, every job improved.
Determinism: as the capability fixed. Dispatch: any. Residency: R2. Evidence:
the engine change plus the adopting jobs' run records. Mechanism: the #6836
retirement (the bespoke `ScreenerScreenWorkflow` retired into the generic
host), #6554 async-job convergence onto the engine, and #7131 itself — whose
only new engine capability, sync-await, lands in SupraFlo for every job, with
the screener as first consumer. Landed as the pattern; each instance names
its engine change.

#### Definition-as-data way (SW-31)

A job is a registered definition in SupraReg; the engine executes it; the
pipeline is config, not code. Intent: the definition is the job. Determinism:
as the definition's. Dispatch: any. Residency: R2. Evidence: the definition
id + version pinned on the run record. Mechanism:
`src/config/jobDefinitionCatalog.ts` — job specs validated on load,
addressable by id + version (`screener` is the ten-node stock screen:
feed→store→enrich→store→analyze→store→generate→store→deliver→store);
definitions are defined/stored through the job-definition API into D1
([`supraflo.md`](supraflo.md) §3). Landed. Catalogue→D1 seeding and UX stage
editing remain #6897 (open).

#### Idempotent-start way (SW-32)

The same run id returns the same run; safe to retry; a SupraFlo run contract
for every job. Intent: a retried start never mints a second run.
Determinism: deterministic. Dispatch: any. Residency: R2. Evidence: the
`existing` flag and the one `workflowId` on the run record. Mechanism:
`startWorkflowInstance` (`src/workflows/cfWorkflowAdapter.ts`) starts by
deterministic id (`workflowIdForJob(command.jobId)`) through
`startManagedWorkflowInstance` and returns `{ workflowId, existing }` — a
repeat start returns the existing instance; `src/workflows/sagaLegPort.ts`
mirrors the same contract. Steps are idempotent at their boundaries
(`src/services/jobPipelineSteps.ts`). Landed.

#### Sync-await way (SW-33)

A manual door can await a workflow run synchronously and return its result,
as well as fire-and-forget for scheduled doors. Intent: the manual caller
gets the result back, not just a handle. Determinism: as the job's. Dispatch:
`manual` (await) vs `scheduled` (fire-and-forget). Residency: R2. Attendance:
attended for the awaiting door. Evidence: the run record plus the returned
result refs. The pattern exists for discrete jobs —
`awaitDiscreteJobOutcome` (`src/services/discreteJobDispatch.ts`) polls a
started instance to `complete`/`errored`/`terminated` under a named deadline
(`discrete_job_dispatch_deadline_exceeded`) — but no sync-await exists for
`JobPipelineWorkflow` pipeline runs. It is the one new engine capability
#7131 adds; until it lands, a manual door gets a handle, not the result.
Note the engine guard: online+sync is refused (`src/services/jobPipelineConfig.ts`),
because sync cannot await an unbounded stream's terminal state.

#### One-workflow way (SW-34)

One host per job; all doors dispatch to it. Intent: one job, one host, no
parallel hosts to drift. Determinism: as the job's. Dispatch: any door to the
one host. Residency: R2. Evidence: the run record's `workflowId` naming the
one host. Mechanism: #6836 retired `ScreenerScreenWorkflow` (and its
wrangler binding) so screens dispatch through `JobPipelineWorkflow`;
#7131 extends the same way to the DO `runScreen` path, leaving
`job:screener` on the one host. Landed for the screener. The same unification
for the remaining hosts (discrete-job, payment, trade, saga) is the #7131
follow-on, not this way's claim.

#### Merge-into-the-engine way (SW-35)

Unifying implementations merges capabilities into the engine — lossless and
additive; the survivor is the host that carries the union. Intent: retirement
adds capability, never subtracts it. Determinism: as the union's. Dispatch:
any. Residency: R2. Evidence: the surviving host's run records covering the
retired hosts' behaviours, and the retirement record naming the union.
Mechanism: #6836 (the bespoke screener workflow's dispatch merged into the
generic host) and #7131 (three stockscr implementations merged into
`job:screener` on `JobPipelineWorkflow`); governed by the
[`supralab.md`](supralab.md) §1 rule — defined once, implemented once and
only once. A capability with no home in the survivor is a defect, not a
dropped feature. Landed as the pattern.

#### Two-questions-plus-singularity way (SW-36)

The governance gate every change must pass. Intent: no change proceeds
unless it is the right platform change, done the platform-right way, and
singular. Determinism: n/a (gate). Dispatch: n/a. Residency: n/a. Evidence:
the gate's three answers recorded on the issue/PR. The three questions: (1)
right platform — the change serves the platform's purpose, the §10
Requirements ([`suprahub.md`](suprahub.md) §10, REQ-1…REQ-13); (2) platform
right — the change follows the SupraWays, the §15 quality attributes
([`suprahub.md`](suprahub.md) §15), and conformance; (3) singularity —
exactly one of everything, per the [`supralab.md`](supralab.md) §1 governing
rule (full-stack, platform-wide, defined once, implemented once and only
once). If any answer is no, the change doesn't proceed. Mechanism: the three
checks each resolve through existing mechanisms (§10, §15, supralab §1) and
are recorded in the §15 completion report (gitops §15). Landed as a gate;
first applied as the named gate in #7131.


### Stockscr read-back ways (#7146)

Issue #7146 fixes the #7131 live-verification failures: a completed run
was invisible to the Stock Hub and to `GET /api/screener/latest`, the
MCP status URLs 404'd, Copilot dead-ended on a free screen, and the
Reports list 404'd. The root cause in each case is the same class of
defect: the write path and the read path disagreed about where the
record lives. These ways pin the agreement: one D1 record, one read
path, one store for holds, and every advertised URL served.

#### D1 read-back way (SW-37)

A completed run is visible through the one D1 read path. Intent: the
Stock Hub and `GET /api/screener/latest` show the runs the engine
wrote, with no second store and no silent empty. Determinism: the
read resolves the stored body before parsing it — a D1 row whose body
is an R2 pointer (empty `body`, `body_r2_key` set) resolves the R2
body first, because the store writes the pointer when the R2 publish
succeeds; and the parser parses the shape actually written — a parent
collation row carries no `timestamp` in its body, so the run's
timestamp comes from the row's `createdAtMs`, and its opportunities
are merged from its `childReportIds` shard rows. A result row
referenced by a parent's `childReportIds` is a shard, not a run; an
unreferenced result row is a standalone run. Residency: D1 + R2 only;
the DO history stays frozen and unread (no migration, no backfill).
Evidence: the pin test (`tests/stockscr_7146_pins.test.ts`, Gap 1)
and `latestScreenerRunsFromD1` in `screenerResearch.ts`.

#### Job-status way (SW-38)

Every advertised job-status URL resolves. Intent: an MCP-triggered run
is trackable to completion from the URL the door returns. Determinism:
the Worker serves `GET /api/jobs` (list, newest first) and
`GET /api/jobs/{jobId}` (single job) from D1 — `agent_async_jobs`
first, then `job_run_records` by `asyncJobId`/`jobId` — with the same
auth and tenant scoping as `GET /api/jobs/history`; unknown in both is
a 404 with code `FAILURE_NOT_FOUND`, unbound `AGENT_DB` is a 503.
A route the MCP surface advertises but no Worker router serves is a
gap, not a client error. Evidence: the pin test
(`tests/stockscr_7146_pins.test.ts`, Gap 2) and `privacy.ts`.

#### One-confirmation-store way (SW-39)

One store for report-confirmation holds, read and write agreeing.
Intent: a hold created by any path (email, webhook, screener
follow-up) is listable and decidable by every route. Determinism: D1
`mas_report_confirmations` (migration 0106) is the single store; the
pending list, the per-report list, and the confirm route all read and
decide through it whenever it is present, in the Worker and in the DO
mount alike; the DO table is the fallback only when `AGENT_DB` is
unbound and the store is null. A read that consults a different store
than the write consulted finds nothing — that split is the defect
#7146 fixed, not a fallback. Evidence: the pin test
(`tests/stockscr_7146_pins.test.ts`, Gap 4b),
`D1ReportConfirmationAdapter`, and `canonical-report.test.ts`.

### API and MCP generation way (SW-40)

The one way to build an API operation and an MCP tool (G1, #7055, programme #6439): write the operation once, as one zod schema. Everything after that is generated — the MCP `inputSchema` is derived from the zod schema at catalogue build (`buildMcpCatalog()` via `zodSchemaToJsonSchema`, which wraps zod v4's native `z.toJSONSchema`), the OpenAPI document is generated from the route zod schemas by chanfana (`huntOpenApiDocument()` is the worked example), the same zod schemas validate requests, and the docs render from the generated spec. No hand-written schema literal exists anywhere in the tool definitions: `IMcpToolCommand` carries `zodSchema` only, and a pin test fails the build if any tool carries a hand-written `jsonSchema` or if an advertised `inputSchema` differs from its zod-derived schema (`tests/mcp_inputschema_derived_7055.test.ts`). Descriptions and constraints live in the zod schema (`.describe()`, enums, bounds) — that is where a model, a client, and the catalogue all read them from. A field the handler reads but the zod schema omits is a gap, not a second schema: it is added to the zod schema.

This way governs build time, not a run, so dispatch, residency, attendance, and exec-mode axes do not apply; its determinism is generation determinism — the same zod schema produces the same generated outputs on every build. Evidence is the pin test, the generated `/openapi.json`, and the served MCP catalogue (`GET /api/mcp/catalog`).

### Route-building way (SW-41)

The one way to build an API route (G2, #7056, programme #6439): the route is inventoried once in the API endpoint catalog (`API_ENDPOINT_CATALOG` in `src/client/iaaaEndpointCatalog.ts` — method + path + auth, verified from the handler branch, never from a second catalogue), its component schemas live once as zod schemas (`src/api/routeSchemas.ts` — the pilot + stock registry), and the served spec is generated from those two sources by the one generator (`buildOpenApiSpec()`). The explorer catalogue (`REST_APIS_CATALOG`) is a generated view of the same spec joined with a small presentation overlay (`src/client/restEndpointOverlay.ts` — which routes the explorer shows, their titles, and their runner samples) by `src/client/restCatalogGenerator.ts`, written by `scripts/generate-rest-catalog.mjs` (`npm run rest-catalog:gen`). No hand-written route schema or catalogue entry exists for a generated route: a pin test fails the build if a generated component differs from its frozen served shape (`tests/route_schemas_7056.test.ts`), if the checked-in catalogue drifts from the generator, or if an overlay entry names a route the spec does not carry (`tests/rest_catalog_generated_7056.test.ts`). A route the Worker does not serve cannot be inventoried and cannot appear in the explorer — four stale explorer entries retired with the hand-written catalogue for exactly that reason. The hunt stays the chanfana pattern: its routes are defined once in the chanfana app and the whole document is the hunt set (the hand-maintained `HUNT_SPEC_PATHS` gate is gone). The catalog itself cannot become generated without the #1024 router migration, which is out of scope for this slice — the inventory stays hand-read from the handlers, and the generated view is the explorer catalogue + the spec's schemas.

This way governs build time, not a run, so dispatch, residency, attendance, and exec-mode axes do not apply; its determinism is generation determinism — the same catalog entry and zod schema produce the same spec and explorer catalogue on every build. Evidence is the pin tests, the generated `/openapi.json`, and the generated explorer catalogue.

### API adapter way (SW-42)

The one way to serve an API route (P2, #1024, programme #6439): the route is a framework-free contract handler (`src/api/handlers/` — `ApiRequest` in, `ApiResponse` out, `ApiError` for failures) plus one definition in the contract route table (`src/api/contractRoutes.ts` — method, path, family tags, summary, description, request/response zod schemas, response-schema registry key, auth mode). The one Hono adapter (`src/api/honoAdapter.ts`) mounts the table on one chanfana app: it resolves the auth context once per request (session first, service token second — `resolveApiCaller`, whose caller carries the wired session so no handler re-resolves auth), validates the JSON body against the definition's zod schema before the handler runs, maps errors to the one coded shape (`{ ok: false, code, error }`), and passes `env` through untouched (Durable Object bindings are `env` properties the adapter never touches — no DOs in the adapter path). The served spec gains the mounted routes from the adapter's chanfana document (`contractPaths()` in `src/security/openapiSpec.ts`, the hunt pattern); components are never merged from that document — the zod registry stays the one source for component schemas, and a pin test fails the build if a definition's response schema is not the registry's schema for its name (`tests/api_adapter_contract_1024.test.ts`). No handler imports the framework (same pin); no route runs behind both the adapter and the old router — a family cuts over cleanly, and the old router retires when the last family moves.

This way governs build time, not a run, so dispatch, residency, attendance, and exec-mode axes do not apply; its determinism is generation determinism — the same definition and zod schema produce the same mounted route and spec entry on every build. Evidence is the pin tests, the generated `/openapi.json`, and the adapter-served route (`GET /api/me`, the proof route).

### Singular responsibility and implementation way (SW-43)

A responsibility and its implementation must be singular, and a change must be holistic, platform-wide, and full-stack. Intent: one responsibility has exactly one owner and exactly one implementation — a second implementation is drift unless the owner approves it as distinct. A change moves the whole responsibility (all surfaces, all layers), not a narrow patch. Determinism: n/a (build rule). Dispatch: n/a. Residency: n/a. Evidence: the one implementation's home (a single `src/supra/<capability>/` directory), a pin test that fails on any second implementation of the same responsibility, and the §15 completion report naming the one home.

The way has three rules. (1) Singularity: a responsibility is named once, owned once, implemented once. If two implementations of the same responsibility exist, one of them is the drift — the change retires it, not the other way round. (2) Holistic change: a change covers the whole responsibility — every surface that uses it, every layer it touches (engine, stage, data, config, doors, UX, chat/MCP). A patch that fixes one surface while leaving the same defect in another is not a change, it is a new loose end. (3) No extraneous guards: a guard that suppresses a symptom is not a fix. When a defect is found, the cause is fixed and the guard is removed — not moved, not kept "just in case". A guard that remains after its cause is fixed is itself drift, and the next change removes it.

Mechanism: the responsibility is named in the capability doc (docs/supra/); the one implementation lives in `src/supra/<capability>/`; a pin test fails the build if a second implementation appears (a grep pin over the responsibility's name, or a census pin over the capability's home); the §15 completion report names the one home and lists every surface the change touched. The governance gate's third question (singularity) is the check that enforces this way on every change.

First application (#7165, SupraPub): delivery is one responsibility with one implementation at `src/supra/suprapub/`. The scheduled screen was delivered twice (the event-bus publisher, then the followup chain over A2A) and the per-minute dedup guard in the OrchestratorAgent suppressed the symptom (a second run) instead of the cause (a second delivery). The SupraPub build removes the duplicate delivery and removes the guard entirely — it is not moved to SupraTik, SupraFlo, or D1.

### The isolate way (SW-44)

Intent: a capability is one logical unit — it works as a single logical unit, but may be physically deployed across one or many workers. It scales, deploys, and fails independently as a unit. A platform of several capabilities may deploy them all on one worker or spread them across many. Determinism: as the capability's. Dispatch: any door to the capability. Residency: R2. Exec mode: as the capability's. Attendance: n/a. Evidence: the run records naming the capability as one logical unit. Granularity is logical (user, 2026-12-04): "one Worker per hub" in suprahub.md §4 is the physical deployment shape, not a logical constraint.

### The consume way (SW-45)

Intent: platforms consume each other only through defined ports, never direct imports. Value: swap an implementation without touching any consumer. Determinism: as the consumed capability's. Dispatch: through the port contract. Residency: as the consumed capability's. Exec mode: as the consumed capability's. Attendance: n/a. Evidence: the port contract version recorded on the run record. Mechanism (module level): one barrel per capability (`index.ts`); one alias map (`tsconfig` paths `@supra/*`); one registry (SupraReg name → module binding, single composition root). Forbidden: deep relative imports, importing another capability's internals, hardcoded paths in routes or config. Enforced by lint.

### The compose way (SW-46)

Intent: workflow-of-workflows on SupraFlo. Value: one engine, one scheduler, one ledger; no parallel orchestrators. Determinism: as the composed job's. Dispatch: any door to the one engine. Residency: R2. Exec mode: as the composed job's. Attendance: as the composed job's. Evidence: the one run record naming the composed workflow. Generalizes the landed one-workflow way (screener) to every job family.

### The unify way (SW-47)

Intent: one ledger, one registry, one config via SupraRec / SupraReg / SupraSet. Value: one source of truth across all platforms. Determinism: n/a (substrate). Dispatch: n/a. Residency: n/a. Exec mode: n/a. Attendance: n/a. Evidence: the single SupraRec record, the single SupraReg identity, the single SupraSet definition for the value in question. A second ledger, registry, or config path is drift.

### The reside way (SW-48)

Intent: R2 workflow residency by default. Value: deterministic work, no DOs. Determinism: as the job's. Dispatch: any. Residency: R2. Exec mode: as the job's. Attendance: as the job's. Evidence: the run record's residency field naming R2. Sharpens the landed residency ways (R2 already the target and preferred default) with the no-DO rule: nothing executes in a DO except agent code.

### The conforming-surface way (SW-49)

**Intent:** every surface a person sees renders conforming — one shell, the
released primitives only, token-only styling, every control named, every
tab/sub-tab/menu/sub-menu on its own unique URL, step-up confirmation for
consequential actions, price freshness and provenance where money is shown.
A surface is done only when conforming on all axes; there is no partial
conformance. **Determinism:** deterministic — the rules are checked by gates,
not by judgment at runtime. **Dispatch:** n/a (build rule, checked at PR
time). **Residency:** n/a. **Exec mode:** n/a. **Attendance:** n/a.
**Evidence:** the §8 page-touch checklist
(`docs/architecture/UX/consistent-ux-standards-and-patterns.md` §8) and the
gates that enforce it — the WCAG gate (`tests/wcag_gate_3830.test.ts`), the
template conformance gate (`tests/template_conformance_3136.test.ts`), the
#4825 composed-page gate, the rule-of-three gate
(`tests/template_rule_of_three_4913.test.ts`), the neutrality census
(`tests/neutrality_census_3525.test.ts`), and the primitives inventory pin.
The #3837 gate automation runs the checklist on every UX change; items that
are judgment rather than a test carry a recorded exception, never a silent
skip. **Mechanism:** SupraExp — its §12.4 build-out checklist is the
per-product form of these rules; §8 is the per-touch form. Grounded on main
by the #3695 programme (28/37 sub-issues closed, gates green) and the #3830audit baseline (`tests/wcag_baseline_3830.json`).

### The one-way building way (SW-50)

Skills-based agentic SDLC for building modular, reliable, scalable, secure, and reusable systems with consistency and uniformity. Qualified name: Agentic DevOps — One-Way Building: the one way of building the system, enforced. Family: Agentic DevOps (§6).

What each word means:

- **Skills-based** — the SDLC is executed as named skills: reproducible playbooks (`SKILL.md`) with named inputs, steps, and evidence — not ad-hoc prompting. Each SDLC step maps to a skill or a skill chain. Skills are how "reusable" is made mechanical: the same skill, the same steps, every time.
- **Agentic** — agents do the work (the builder agent, the lanes); humans decide at gates. The agent proposes; deterministic Worker services validate, authorize, calculate, persist, and execute (ADD.md). The process is executed by agents under deterministic enforcement — never a human checklist, never a free autonomous run.
- **SDLC** — issue → branch → build → test → gate → merge → deploy → verify (gitops §15). This scope is what makes the family DevOps.
- **Modular** — one implementation per slot; components, ports/adapters; one of everything. The register enforces it.
- **Reliable** — pinned, tested (TDD + pins), verified against fresh live main and the live app; the gitops §15 / §18.2 bar.
- **Scalable** — what the SDLC builds must scale with the platform: one engine, one scheduler, one code base; multi-tenant, multi-user, multi-provider by construction, not by later retrofit. A build that works for one tenant and breaks for ten is not built the One-Way way.
- **Secure** — security is part of the build, not a review after it: identity-aware authorization, the approvals door, CISO-owned seams, OWASP agentic guidance. A way that cannot name its security mechanism is not landed.
- **Reusable** — skills + register + primitives; the same mechanism reused, never duplicated.
- **With consistency and uniformity** — the same surface, the same controls, the same behavior everywhere: the UX-as-product doctrine (#3695). Consistency is a property of the system the SDLC produces, enforced by the conformance gates (composed-page gate, token tiers, contrast pins), not a style preference. Uniformity is what makes "one way" visible to the user.

**Intent:** build the system — one canonical implementation per slot, from issue to merged gitops §15. **Determinism:** deterministic — the build follows the register; the census test fails the build on a duplicate; no judgment call about which implementation to use. **Dispatch:** manual (issue filed, builder claims via branch-as-lock) + triggered (CI gates on every PR) + scheduled (drift inventory). **Residency:** R2 workflow (CI gates, merge queue, deploy) + R1 sync-host (Tier 1 census test in the test host). **Exec mode:** agent-backed, human-in-the-loop at gates (approval cards for GitHub writes; Ceos's go where a decision is his). **Attendance:** attended — builder agent + reviewer; Ceos present for writes that need approval. **Evidence:** register entry named in issue + PR; census test green; gitops §15 filed; deploy tag.

This one names the register, the census test, and the gate — the mechanism exists as S2/S3 work (programme: §11); the mechanism lands when S2/S3 land. S1 (seed audit, #7049) is done; S2 filing waits on Ceos's go. Added 2026-12-06 by #7266 (consolidation); the name is confirmed by the user.

### The deterministic way (SW-51)

D1 is authoritative for deterministic work; no DO-to-D1 migration or backfill, ever. Deterministic logic runs on Workers; deterministic data lives in D1; all sync and async deterministic work runs on SupraFlo R2. Sync and async are delivery modes over the one dispatch, never separate residencies; R1 sync-host is not a deterministic-work residency. A write that cannot land in D1 refuses by name or queues to SupraQue for retry/DLQ — never a silent log, never a DO fallback. D1 data is ACID through D1 transactions, batch writes, and versioned conditional writes. Grounded on main by ADR 0044 and the D1 run ledger.

**Intent:** one store, one engine, one record for every deterministic job. **Determinism:** deterministic — the same input always produces the same outcome and the same D1 record. **Dispatch:** scheduled, manual, triggered, copilot, autopilot, event, replay/resume. **Residency:** R2 workflow. All sync and async deterministic work runs on SupraFlo R2; R1 sync-host is not a deterministic-work residency. R3 in-memory is tests only. **Exec mode:** concurrency, pacing, delivery, and shape per definition; durability durable. Delivery sync or async are modes over the one dispatch — the mode changes only the run-time, never behaviour or outcome. **Attendance:** as the job's. **Evidence:** the D1 run record naming R2 + the boundary gate test (`tests/unidirectional_do_boundary.test.ts`).

The way is defined by ADR 0044; its mechanism lands when the DO-independence programme removes the remaining DO reads/writes from deterministic paths. Added 2026-12-08 by #7378.

### The metered way (SW-52)

Metering is a real gate: pay-per-use and/or subscription coverage is checked in D1 before the work is served, and no payment or subscription means no usage. The D1 usage-events write must succeed before the work is served; a failed meter write refuses the operation or queues for retry/DLQ — it never logs and continues and never falls through to a DO-only write. Grounded on main by ADR 0045 and the D1 usage-events table.

**Intent:** usage is charged before it is served, so every metered call has a billing record. **Determinism:** deterministic — the coverage check and the meter write are D1 reads/writes with named refusals. **Dispatch:** as the metered surface's. **Residency:** R2 workflow. **Exec mode:** the coverage gate runs before execution; the meter write is ACID in D1 with the operation's own record where atomicity is required. **Attendance:** as the metered surface's. **Evidence:** the D1 usage-events row + the SupraRec audit record; the refusal names the missing coverage.

The way is defined by ADR 0045; its mechanism lands when the enforcement slice deletes the DO usage-events table and the D1-primary write is the only path. Added 2026-12-08 by #7378.

### The agentic way (SW-53)

Agent code is thin: only multi-modal, multi-model, multi-turn, and multi-agent concerns, using channels and tools. It owns no API, service, or MCP; those run on Workers and are reused, never hosted in DOs. All business/domain logic and data is non-DO. The agent reuses the existing APIs, services, and MCPs through SupraVia doors and SupraFlo execution; the DO agent runtime holds only the reasoning turn's transient state (chat store, sockets, alarms).

**Intent:** the agent reasons; the platform does everything else. **Determinism:** non-deterministic reasoning over deterministic tools — the turn is agent-backed, the calls it makes are deterministic services with named refusals. **Dispatch:** chat, MCP, copilot, event. **Residency:** the reasoning turn in the DO agent runtime; every call it makes executes on Workers/R2 with D1 as the record. **Exec mode:** agent-backed, human-in-the-loop at gates where the surface requires it. **Attendance:** attended or unattended per surface. **Evidence:** the agent call record naming the reused API/service/MCP; the boundary gate test showing no domain logic in the agent.

The way is defined by ADR 0044; its mechanism lands when the DO-independence programme empties the remaining domain logic out of agent code. Added 2026-12-08 by #7378.

### The coded-failure way (SW-54)

Every failure in the platform is a coded outcome from the one catalog, never a raw string, never a silent log. A failure names its code, its surface, and its remedy. The business message goes to the user, the technical detail goes to the log, and the raw upstream body reaches neither. A failed write that matters refuses by name or queues to SupraQue for retry/DLQ, never logs and continues. A genuine empty is explicit and distinguishable from a failure, and no surface renders another broker's failure under its own name. Every client fetch of a broker read goes through the one routing rule, which serves the tenant's selected broker only. Grounded on main by the outcome catalog, the single resolver, the worker error boundary, and the coded broker translation.

**Intent:** one code, one message, one record for every failure, so the user always knows what failed and what to do, and the platform always knows what happened. **Determinism:** deterministic — the same failure always produces the same code, message, and ledger record. **Dispatch:** as the failing surface's. **Residency:** R2 workflow for the record, with the boundary answering at the edge. **Exec mode:** the catalog resolves before any message is rendered, the boundary is the last resort and never invents a code, alerts fire once per episode, async failures go to the DLQ. **Attendance:** as the failing surface's. **Evidence:** the SupraRec ledger record carrying the code plus the tenant, the user, the selected broker, and the run and trace id, and the pin test proving every emitted code exists in the catalog and every client fetch goes through the one routing rule (`tests/client_broker_routing_7402.test.ts`).

The way is defined by #7402; its mechanism lands when this PR merges and the pin is green on main. Added 2026-12-08 by #7402.

### The data-layer way (SW-55)

D1 is the one data layer — one store, one schema, one migration discipline. A single 3NF schema (Drizzle, externalized SQL DDL) defines every table; every read and write goes through the data layer, data foundation, and Drizzle ORM layer — all DDL and DML externalized there; no DDL in code, no direct use of D1; migrations reconcile (migrationReconciler) rather than guess; nothing but framework / runtime / platform tables lives in a DO — SupraHub runs everything in D1; a DO table is frozen history, read as history, never merged into the D1 ledger (SW-23); no data migration from DO to D1 — D1 starts from defaults. Reuse existing capability only — no new solution. A second store for the same record, a hand-written schema, DDL/DML in code, direct D1 use, or application data in a DO is drift.

**Intent:** one store, one schema, one migration discipline for every record. **Determinism:** deterministic — the same schema + migration produces the same store on every deploy; a pin test fails the build on a second store for the same record or a schema the DDL does not define. **Dispatch:** n/a. **Residency:** D1 (+ R2 for large bodies per SW-37). **Exec mode:** n/a. **Attendance:** n/a. **Evidence:** the single Drizzle schema, the externalized DDL/DML, the migration records, the pin tests.

The way is defined by #7320; its mechanism is the data layer on main (Drizzle schema, externalized DDL/DML, migrationReconciler) under the CDO lane. Boundary (Ceos 2026-12-07, superseding #462): the E*TRADE OAuth tokens move to D1 with everything else — the SessionStore DO does not keep them. Added 2026-12-10 by #3837.

### The resolution way (SW-56)

Env, exec mode, context, and selections all resolve through the one platform resolver — no second resolver, no direct env reads in business code, no hand-built context. The resolver (`resolvePlatformContext`) runs once per session/request and yields platform → tenant → user → subscription/tier → role; missing config is a named refusal, never a silent default.

**Intent:** one resolver for env, exec mode, context, and selections. **Determinism:** deterministic — the same session/request resolves to the same context on every call; a pin test fails the build on a second resolver or a direct env read in business code. **Dispatch:** any door. **Residency:** as the resolver's. **Exec mode:** as the caller's. **Attendance:** n/a. **Evidence:** the one resolver, the resolved context on the run record, the pin test, named refusals.

The way is defined by #7320; its mechanism is `resolvePlatformContext` (session-cached, re-resolves only on sign-in / subscription-change / role-change / tenant-change) + SupraSet value resolution + SupraReg canonical-id resolution. CEO owns env / exec / context / resolvers. Added 2026-12-10 by #3837.

### The identity way (SW-57)

One identity model — authentication once, authorization enforced at the door, audit stamped on the record. Identity is resolved once per request (session first, service token second — SW-42); no handler re-resolves auth; authorization is enforced where the door admits (observed vs enforced staged explicitly); every consequential action carries the actor (per-login identity) on its run/audit record. A second identity store, a re-resolved auth, or an unenforced door is drift.

**Intent:** authenticate once, authorize at the door, stamp the actor on every consequential action. **Determinism:** deterministic — the same credential resolves to the same identity on every request. **Dispatch:** any door. **Residency:** as the identity store's (D1). **Exec mode:** n/a. **Attendance:** n/a. **Evidence:** the one identity resolution per request, the enforced door, the actor stamped on run/audit records, the pin tests.

The way is defined by #7320; its mechanism is the identity resolver + the door's auth mode (SW-42 contract) + SupraWho context ways; CISO owns IAAA. Added 2026-12-10 by #3837.

### The client-to-server communication way (SW-58)

The client reaches the server through exactly one transport per channel, chosen by what the surface needs, never by habit. Request/response (reads, writes, triggers) goes through the typed v2 client (`platformApiClient`, openapi-fetch over the generated OpenAPI spec); `apiFetch` (the 202 async-job polling contract, #3309) is the legacy path, deprecated by #7390, retired family by family as routes cut over to v2. Streaming conversation goes through the WebSocket to the OrchestratorAgent (`useAgent` / `useAgentChat`); MCP is agent→tool on the server (`meshMcpClient`, #2496), never browser→server; agent-to-agent traffic is A2A, server-side only. No panel calls global `fetch` directly; no second client transport appears for a channel that already has one. The wrapper validates the payload shape it hands to the panel — a list endpoint returns an array or the wrapper throws a coded error, so the panel renders its error state instead of crashing on a non-array (the #3837 lesson: `listSchedules` returned a `{}` as the "list" and SchedulesPanel crashed on `schedules.filter`). Auth rides the transport and is resolved once per request (SW-57).

**Intent:** one transport per channel between client and server, with the payload shape validated at the wrapper. **Determinism:** deterministic — the same call takes the same transport and yields the same validated shape on every run; a pin test fails the build on a direct `fetch(` in a panel, on an `apiFetch` import outside the legacy allow-list, on an MCP client in the browser, or on a wrapper that hands an unvalidated payload to a panel. **Dispatch:** per channel — REST via the typed client, streaming via WebSocket, agent-to-agent via A2A, MCP server-side only. **Residency:** as the server's (R2 for jobs). **Exec mode:** as the caller's. **Attendance:** n/a. **Evidence:** the one typed client + the generated spec, the apiFetch deprecation + per-family retirement, the WebSocket chat, the pin tests, the #3837 `listSchedules` pin.

The way is defined by #3837 (Ceos's direction 2026-12-10); its mechanism is `src/client/v2/apiClient.ts` + the `apiFetch` deprecation (#7390) + `src/client/jobsApi.ts` as the v1 migration queue + the WebSocket chat + server-side MCP. Steward: API programme (#6439), CTO lane; SupraVia owns the doors, SupraExp owns the surfaces. Added 2026-12-10 by #3837.

### The AOP-by-default way (SW-61)

Cross-cutting concerns — exception handling, coded messages, logging, externalized configuration, security, and transaction management — are applied by default through the framework at composition boundaries, never hand-rolled per feature. A new surface inherits the aspects; it does not re-implement them, and it does not opt out silently. There are no literal fallbacks: a missing value, an unconfigured channel, or an unresolvable selection fails closed with a coded outcome from the one catalog (SW-54), named so the caller can act on it. Configuration is read through the one config path (SupraSet), never by direct environment reads in domain code. The way is the operating pattern behind ADR 0028 (AOP by default, owner mandate 2026-11-06, #2363): AOP is the rule for all new work, not a per-slice choice.

**Intent:** every cross-cutting concern handled once, uniformly, by default. **Determinism:** deterministic — the same failure yields the same coded outcome on every surface; enforcement is mechanical, not review-only. **Dispatch:** n/a — the way governs how code is written, not how work is dispatched. **Residency:** as the caller's. **Exec mode:** as the caller's. **Attendance:** n/a. **Evidence:** the outcome catalog + single resolver (#2381), the success catalog + audit rendering (#2371), ADD.md Standards conformance naming AOP, and the drafted enforcement — Policy Gate check (k) (no new raw throws, no new raw `console.log`, ADD.md conformance line, no new direct env reads) plus conformance pins ratcheting the backlog counts down. The gate check and pins are drafted; their build is pending and rides a code PR — this entry does not claim they exist yet.

The way is defined by #2363 (owner mandate 2026-11-06); its mechanism is the aspect framework at composition boundaries + the outcome catalog, with Policy Gate check (k) and the conformance pins as the named enforcement once built. Steward: OrgHub stewards the catalogue; each aspect is owned by the hub whose capability it serves. Added 2026-12-11. Numbering note: SW-59 and SW-60 are claimed in flight by other lanes (#7574 SW-59; #7581 SW-59/SW-60); this way takes SW-61 to avoid the collision.

## 3. Per-capability ways

| Capability | Way it contributes |
|---|---|
| SupraVia | Door ways: explicit API route, mesh door, chat/MCP door, schedule door, event door. |
| SupraWho | Context ways: direct, delegated/narrowed, service, observed vs enforced where staged. |
| SupraTik | Time ways: cron, interval, Run-now triggered, paused schedule. |
| SupraQue | Signal ways: event trigger, stage event, queue/DLQ carriage. |
| SupraFlo | Execution ways: residency, exec-mode axes, lifecycle controls, replay/resume/re-run. |
| SupraSet | Value ways: settings/env/default resolution, named refusal on missing config. |
| SupraReg | Selection ways: catalogue/spec/vocabulary/picker resolution by canonical id. One-schema generation: MCP `inputSchema` and the API spec derived from the same zod schemas (#7055); the explorer catalogue is a generated view of the spec (#7056). |
| SupraRec | Evidence ways: checkpointed stage record, stamped run detail, malformed-row refusal. |
| SupraPub | Publishing ways: delivered, failed, not-configured, already-delivered, named skip. |
| SupraPay | Money ways: approved-price charge, coverage, budget refusal, replacement credit, saga compensation. |
| SupraExp | Human ways: GUI, Chat, Voice, Notifications rendering/gathering over the same doors. Conforming-surface way (SW-49): every surface renders conforming, verified by the §8 page-touch checklist. |
| SupraLin | Trace ways: lineage/observability/audit trace over SupraRec records. |
| SupraAud | Audit ways: coded-failure way (SW-54) — every failure a coded outcome from the one catalog; the ledger record carrying code, tenant, user, selected broker, run and trace id. |
| SupraWay | The catalogue itself: One-Way Building way (SW-50) — one canonical implementation per slot, enforced by the register; the families and the doctrine (§§6–7); the deterministic way (SW-51), the metered way (SW-52), the agentic way (SW-53), the coded-failure way (SW-54), the data-layer way (SW-55), the resolution way (SW-56), the identity way (SW-57), the client-to-server communication way (SW-58), and the AOP-by-default way (SW-61). |

## 4. Proposed vs landed

**Landed mechanisms SupraWay catalogues:** deterministic/non-deterministic
screen door modes, five dispatch modes, run kinds, attended/unattended money
gate distinction, R1/R2/R3 residencies, JobExecutionMode axes, agent-backed
stage guard, paid/saga compositions, the replacement way (SW-17: move a
deterministic call to its one registered home, delete the old path, pin the
move with the gate test), one-schema API/MCP generation (#7055, #6439), the
route-building way (#7056, #6439), and
SupraRec evidence fields. **#1024 P2 landed:** the API adapter way
(one Hono adapter, framework-free contract handlers, auth resolved
once, bodies validated from zod, spec merged from the adapter's
chanfana document, no handler imports the framework, no fallback to
the old router). **#7131
landed:** residency-agnostic code (directive + ports, proven on R2), full
deps with no `as never` (rule + #7007 precedent), one implementation
irrespective of dispatch mode, the run ledger as the one record (D1
`job_run_records`, DO table frozen), the thin-agent way, the Copilot way
(assisted loop; general HITL stage type still open), the engine-improvement
way, definition-as-data, the idempotent-start way, the one-workflow way, the
merge-into-the-engine way, and the two-questions-plus-singularity gate.

**Proposed or open:** a general SupraFlo HITL stage type (#6844), exec-mode
combinatorial conformance (#6910), payment/saga one-engine stage adoption
(#3554/#3555), context/dependency-bundle consolidation (#6998), configuration
consolidation (#6899), and catalogue→D1 UX stage editing (#6897). The One-Way Building way (SW-50): its definition is written (§2), but its mechanism — the register (S2) and the workflow wiring (S3) — is not on main yet; the mechanism lands when S2/S3 land (programme: §11). The deterministic way (SW-51), the metered way (SW-52), and the agentic way (SW-53) (#7378): their definitions are written (§2); their mechanisms land with the DO-independence programme. **#7131:** failed-load-is-never-an-empty-state (error notice + Refresh exist
in `JobsPanel.tsx`; suppressing the empty state on failed load does not),
the Autopilot way, the loop way, the one-loop-two-modes way, the RSI
self-learning way, and the sync-await way for pipeline runs (discrete-job
precedent only). SupraWay does not claim these as landed ways.

## 5. W answers

SupraWay answers **How**. It is single-W by design: it catalogues the how of
working while SupraFlo executes, SupraTik times, SupraVia admits, SupraWho
carries identity, SupraSet resolves values, SupraReg registers selections, and
SupraRec records the way that ran.

## 6. Qualification — the families

Every way carries a family qualifier — `Agentic <Family>` — so that when
other process types arrive (operational, financial, billing, …) they are
distinguishable at a glance. The qualifier names the DOMAIN the way serves.
"Agentic" is the shared prefix on every family: every process here is
executed by agents under deterministic enforcement.

The taxonomy is two-axis: **Domain × Execution mode**. The family axis is
the domain (what the way operates on, what outcome it produces); the
"Agentic" axis is the mode of execution (agents act within guardrails,
humans own strategy, policy, and approval of material/irreversible
actions). Governance sits ABOVE the families, common to all of them — it
is never a family of its own.

Families named so far:

- **Agentic DevOps** — building and delivering the system (SDLC). First
  way: One-Way Building (SW-50, §2).
- **Agentic FinOps** — money: billing, budgets, cost, payments. Ways not
  yet defined.
- **Agentic SecOps** — security operations. Ways not yet defined.
- **AgentOps** — operating the agent fleet itself in production. No
  "Agentic" prefix: "Agent" is already the qualifier, and "Agentic
  AgentOps" would be redundant. Ways not yet defined.

Nesting: this doc lists families; each family lists its ways; each way
carries the seven SupraWay fields (§1). One-Way Building is the first way
under Agentic DevOps.

**AgentOps — where it sits.** AgentOps is the discipline of operating AI
agents in production: observability of agent runs, evaluation,
cost/latency, guardrails, incident response for agents, agent lifecycle.
It is industry practice, not a standard — no ISO/ITIL framework defines
it. It is NOT Agentic DevOps. The distinction is the object: Agentic
DevOps = agents BUILD the system (the system is the object). AgentOps =
the agents ARE the operated thing (the agent fleet is the object). One
builds, the other runs. "DevOps for agents" (building agent software) is
Agentic DevOps's scope; "operating agents" is AgentOps's. In the
qualified taxonomy AgentOps is a sibling family under operations.

## 7. Governing doctrine (deduplicated)

The platform improvement doctrine (Ceos, 2026-11-23) and the doctrine
Ceos sent 2026-12-01 are the same doctrine, stated twice. This section is
the single merged statement, keeping only what the 2026-12-01 message
added. Where a rule already exists in the repo it is cited; where it is
new it is stated as a rule to be written into the standards ("improve
those standards where necessary").

### 7.1 Rank, map, analyze — then build

- Rank every platform improvement by business value, technical effort,
  risk reduction, and user impact.
- Map each optimization through reuse / enhancement / consolidation to the
  existing workflows, efficiencies, or outcomes it unlocks for end users.
- Architectural gap analysis per change: systemic bottlenecks, scalability
  limitations, maintainability concerns, platform maturity.
- Every change names what it enables for the user/system: what will be
  reused, optimized, enhanced, consolidated, standardized, and deprecated
  — in SupraStack and/or outside it.
- Define a use-case for any change. We optimize SupraStack; we are not
  building anything new.

### 7.2 No one-off changes

- A change must be platform-wide AND must reuse / optimize / enhance /
  consolidate existing code/issues before writing new code/issues.
- One RCA per set of related changes.
- Define once, implement once, one of everything across full-stack and
  platform-wide, consistently and uniformly, with end-to-end resilience,
  reliability, and security.
- One engine, one scheduler, one ledger, one code base, one of everything.
  Don't duplicate anything — reuse first before writing new code. (Ledger
  = SupraRec: the run/stage record contract, supralab.md §2.)
- Every capability broker- and provider-neutral, on one engine, one
  scheduler, one ledger, with no parallel implementations.
- Reuse, converge, harmonize, consolidate, optimize.
- Consolidation / deprecation / convergence must be lossless/additive with
  full coverage.

### 7.3 Architecture rules (execution shape)

- DO for think-agent code only. All code — MCPs, APIs, services, data
  layer, security layer, etc. — must be outside the DO host. (Consistent
  with ADD.md: PortThink = reasoning only; deterministic work lives in
  Worker services/Workflows.)
- DO for agentic / RSI / ASI / reasoning tasks only. Workers for all
  deterministic tasks.
- D1 as the primary datastore for agentic and deterministic work.
- SDKAlarms as the primary scheduling mechanism. (New — not yet in ADD.md;
  to be written into the standards.)
- Orchestrator with no responsibility other than orchestration.
- Agent-as-a-tool as the primary agentic coordination mechanism.

### 7.4 Delivery mechanics

- PRs merge automatically through auto-merge and the merge queue.
- Fix failing PRs through the browser (GitHub.dev or GitHub.com) when
  possible and/or applicable.
- Add a comment to code with the issue# for every change.
- All issues must identify which SupraStack capability will be
  built/optimized.

### 7.5 Where things live in GitHub (locate and comply)

- Plans: `docs/plans/` — executive-ready roadmap grouping improvements
  into short-, medium-, and long-term initiatives.
- Design: `docs/architecture/design` — multi-agent, everything
  externalized, configurable, manageable through UX/Chat with full
  lifecycle.
- Architecture change: `docs/architecture/adr/`.
- Surveys/research: `docs/architecture/survey`.
- Code: per `gitops.md`, `standards.md` (GoF, SOLID, GRASP, 15-factor,
  AOP, OTEL), full stack (UX, Chat, Service layer, API layer, MCP layer,
  Data layer), `docs/architecture/code`.
- SupraStack updates: `docs/supra/`.

(All paths verified to exist 2026-12-01. The investment platform already
lives in `docs/agentic-org/platforms.md` — CIO, Investment and portfolio
platform; CFO row covers FinOps and investment appraisal. The
platform-plan already lives in
`docs/architecture/agentic/agents-workflows-schedules-queues-platforms-lifecycle.md`
— 2,129 lines, the target architecture.)

### 7.6 Plan contents

Every plan includes: (1) benefits delivered, (2) risks eliminated, (3)
resources optimized, (4) user-journey (lifecycle) improvements, (5)
measurable success criteria — KPIs, adoption metrics, performance targets
per enhancement.

### 7.7 Compliance

- Industry standards, best practices, approaches: design by contract,
  design thinking, systems thinking, etc.
- Tech stack: libraries first before custom code (`docs/technology`).
- Architectural layers: platform-first, agentic first, workflow first, UX
  first, ADD.md, multi-tenant, etc.
- Design: components, services, API, MCP, UX, chat/agents, webhooks.
- Security model: security first — IAAA, RBAC, TBAC, etc.
- Coding standards: always rebase onto latest main; no hard coding —
  always externalized and configurable defaults/parameters; reuse-first;
  each SupraStack capability independently deployable on its own worker
  and/or docker.
- Performance: efficient sub-second response in both sync and async modes.
- Operational excellence: anomalies discovered/resolved to ensure
  consistency across the platform.
- Platform improvements / enhancements / optimizations / consolidation:
  one of everything, `platforms.md`, `docs/supra`.

## 8. How SupraStack gets improved

This section consolidates the improvement plan in one place: the doctrine,
the mechanism that enforces it, and the work order Ceos has directed.
Detail lives in the docs linked here; this section states the plan, it
does not copy it.

### 8.1 The doctrine

The doctrine in one paragraph (Ceos, 2026-12-06 — quoted verbatim; the
full deduplicated statement is §7 above):

> we optimize SupraStack, we don't build anything new. Every improvement ranks by business value, effort, risk reduction, and user impact, and every change has to be platform-wide — reuse, enhance, or consolidate what exists before writing anything new, with one RCA per set of related changes and one of everything: one engine, one scheduler, one ledger, one registry, one config.

### 8.2 The mechanism — enforced by construction

Improvement sticks because it is enforced by construction, not by rules
people remember:

- **One-Way register** — one canonical implementation per slot; the
  census test fails the build on a duplicate. A second implementation
  cannot land; it is caught by the test, not by review. Slices and
  register design: §11 below; program record:
  `~/workspace/docs/cfagent-one-way-program.md` (retired by this
  consolidation; its content is §11 below).
- **SupraWay SW-49 with the §8 page-touch checklist as its
  verification** — every surface a person sees renders conforming, and
  the checklist is what proves it. The way is catalogued in
  [`suprahub.md`](suprahub.md) §11 (SW-49); the checklist lives at §8 of
  `docs/architecture/UX/consistent-ux-standards-and-patterns.md`.
  Change pack:
  `~/workspace/docs/cfagent-supraway-numbering-and-conforming-surface.md`
  (issue #7266, PR #7269).
- **Pins travel with the change they guard** — a change that alters a
  pinned surface updates the corresponding pin in the same PR (gitops §7
  same-PR pin rule). A pin updated later, in a cleanup PR, means the
  surface changed unpinned.

### 8.3 The work order

The queue Ceos has directed, in order:

1. **Finish PR #7269** — SupraWay numbering SW-19…SW-49 + SW-49 + §8
   checklist (issue #7266).
2. **The #3695 UX completion program** — checklist definition done via
   #7266; gate automation last. Ledger:
   `~/workspace/docs/cfagent-3695-completion-ledger.md`.
3. **One-Way S2** — register JSON + doc + drift/census tests; waits on
   Ceos's go. Slices: §11 below.
4. **The November 29 blanket-go list** — in the order Ceos gave it.

Technical direction underneath it all: D1 as the primary datastore, DOs
for think-agent code only, Workers for deterministic work (architecture
rules: §7.3 above).

## 9. Framework survey findings

Survey conducted 2026-12-01 (frameworks only, not a codebase survey).
Full findings: the page "Framework Process Taxonomy — Findings" (artifact
`framework-process-taxonomy-findings`, kept under the One-Way program
goal); full report at
`~/workspace/research_notes/framework-process-taxonomy-agentic-famil-20261202-0408/report.md`.
Its repo home, when it lands in the repo, is `docs/architecture/survey/`
(per §7.5). This section summarizes; it does not copy the report.

**Verdict.** No major framework uses "Agentic DevOps", "Agentic FinOps",
"Agentic SecOps" or "Agentic BizOps" as a standard term, and none
prescribes a "<Qualifier> <Family>" naming pattern. Those phrases appear
since ~2025–2026 in vendor and practitioner blogs as emerging industry
usage, not in ISO, NIST, ITIL, COBIT, TOGAF, CMMI or CSA documents. The
underlying unqualified families ARE established: DevOps, FinOps (FinOps
Foundation, 2026 framework), SecOps and BizOps/DataOps are each defined by
a distinct asset/outcome (code delivery, technology spend, security
operations, business operations / data pipelines), and that domain-by-asset
distinction is exactly how the frameworks classify work. A qualified
"Agentic <Family>" taxonomy is therefore consistent in structure
(qualifier = mode of execution, family = domain of work), provided
"Agentic" is defined strictly as agents acting within guardrails with
humans owning policy/approval, and each family is scoped to its
established processes.

**How the frameworks group processes.**

| Framework | Grouping |
|---|---|
| ISO 9001 | No prescribed taxonomy; Harmonized Structure cl. 4–10 + PDCA; practitioner COP/SP/MP convention. |
| ISO/IEC 20000-1:2018 | cl. 8 in 8.1–8.7. |
| ISO/IEC 27001:2022 | Annex A, 93 controls, 4 themes (Org 37 / People 8 / Physical 14 / Tech 34). |
| ISO/IEC 42001:2023 | cl. 4–10 + Annex A, 38 controls in 9 objectives A.2–A.10; A.6 life cycle largest. |
| ITIL 4 | Service Value System; 6-activity value chain; 34 practices (14 general / 17 service / 3 technical). |
| TOGAF | ADM Preliminary + phases A–H; Requirements Management central. |
| COBIT 2019 | 40 objectives: EDM 5 governance + APO 14 / BAI 11 / DSS 6 / MEA 4 management. |
| CMMI 2.0 | 4 Category Areas (Doing / Managing / Enabling / Improving), 12 Capability Areas, 25 Practice Areas. |
| NIST CSF 2.0 | 6 Functions, 22 Categories, 106 Subcategories. |
| NIST AI RMF 1.0 | Govern / Map / Measure / Manage (6 / 5 / 4 / 4 categories). |
| CSA CCM v4.1 | 17 domains, 207 controls (v4.0: 197). |
| APQC PCF (reference) | 13 categories; 1–6 operating, 7–13 management/support; verb+object naming. |

**Where financial/cost processes sit.** Never a top-level family — always
a management/support process: COBIT APO06 Managed budget and costs, ITIL
Service financial management, ISO 20000 8.4 Supply & demand (budgeting &
accounting), APQC 9.0 Manage Financial Resources, FinOps Invoicing &
Chargeback. Billing/chargeback appears only in ITIL, COBIT APO06
evidence, ISO 20000 8.4 and FinOps. Consequence: if Agentic DevOps also
"optimises cost", that is FinOps work performed inside a delivery value
stream — recorded as a FinOps capability invoked by DevOps, not as a
second cost family.

**What the frameworks say about AI/agents.** Only ISO 42001 and NIST AI
RMF govern AI as such (life cycle, impact assessment, TEVV, human
oversight, monitoring, decommissioning) — neither uses "agent/agentic".
ITIL 4 has no AI practice ("Optimize and automate" principle; AI mapped
into existing practices by secondary guidance; ITIL 5 announced Feb 2026
with explicit AI focus). COBIT has no AI objective; ISACA's Jan 2025 white
paper maps the existing 40 objectives across the AI life cycle. All other
frameworks are silent on agent-driven processes.

**Naming.** No "<Qualifier> <Family>" standard found. Closest guidance:
APQC verb+object families, mutually exclusive; Microsoft Dynamics
catalogue verb–noun / "This to That" naming; taxonomy hygiene (name by
work not tool, distinguish similar processes clearly). Recommendation:
treat "Agentic" as an execution-mode facet, family noun as primary key,
common governance layer above families.

**Proposed contents per family (grounded in the frameworks, not invented).**

| Agentic family | Domain home (framework anchor) | Should contain | Must NOT contain / boundary |
|---|---|---|---|
| Agentic DevOps | ITIL technical practices + release/change enablement + CMMI Doing + TOGAF build | Agent-planned/executed CI/CD, build/test, deployment, release, change-risk assessment, incident triage & remediation proposals, root-cause analysis, self-healing within guardrails; human approval for production changes | Cost optimisation as a goal (→ FinOps); security sign-off as a goal (→ SecOps); architecture decisions (→ TOGAF B–D) |
| Agentic FinOps | FinOps Foundation (Inform–Optimize–Operate) + COBIT APO06 + ITIL service financial management + ISO 20000 8.4 | Agent ingestion/allocation of cost & usage data, anomaly detection, forecasting/budgeting, rightsizing & idle removal, commitment sizing & purchase, showback/chargeback & invoicing, policy enforcement, unit-economics reporting; human approval for commitment purchases above threshold | Software delivery itself (→ DevOps); general accounting/ERP (outside FinOps scope — FinOps is technology spend) |
| Agentic SecOps | NIST CSF Detect/Respond/Recover + ISO 27001 A.5/A.8 + COBIT DSS05/APO13 + CSA CCM LOG/SEF/TVM/IAM | Agent alert triage, enrichment, threat hunting, investigation, containment proposals/execution within approval, incident documentation, vulnerability prioritisation, detection engineering | Security governance/policy setting (→ EDM/Govern/A.5); secure development gates (→ DevSecOps/DevOps) |
| Agentic BizOps (proposed label — define first) | APQC 1.0/5.0/6.0/13.0 + COBIT APO/DSS06 + ITIL Engage/Plan | Agent execution of routine cross-functional business processes: case/request triage & routing, renewals & pricing-approval preparation, SLA monitoring, reporting follow-ups, vendor/partner coordination, status chase-downs — human approval for customer-facing, financial or irreversible steps | Any single domain's core work — BizOps orchestrates across them; it is not a catch-all |
| Agentic DataOps (if added) | COBIT APO14 + ISO 42001 A.7 + CCM DSP | Agent pipeline monitoring, data-quality checks, lineage/allocation, preparation & provenance for AI systems | Model training/deployment itself (→ MLOps) |

**Caveats / open questions from the survey.** Full licensed texts were
not read (ISO/PeopleCert/ISACA texts are paywalled); clause-level claims
rest on official summaries and reputable secondary guides — a licensed
copy should be checked before citing clause numbers in a formal
catalogue. "Agentic BizOps" exact phrase unattested — confirm whether to
coin it or use "Agentic Business Operations". ITIL 5's practice list may
change the 34-practice grouping. CCM v4.1 vs v4.0 counts (207 vs 197)
both circulate; v4.1 is newer. CMMI practice-area lists differ by model
view. ISO 9001:2026 was published 16 Sep 2026, replacing 9001:2015.

## 10. Baseline and measures

**Baseline (S1 seed audit, 2026-12-01, HEAD 95cd7ee3c).** 7 live
duplicate groups, 134 live duplicate instances: tab system 8, HTTP error
shape 90 files, header forwarding 1, Notice bypasses 24, SortHeader
copies 5, sort-logic copies 3, scroll-frame bypasses 3. Seed table
OW-01–OW-20. Findings:
`~/workspace/one-way-seed-audit-findings.md`.
Headline: the hand-rolled HTTP error shape is the biggest group (82
files, 912 lines); the header violation is exactly 1 site; 8 patterns
clean (context, scheduler, workflow engine, queues, toast, modal,
markdown, cards, feature flags). 10 open verifications for S2. Before
S1 the working baseline was: 2 live tab systems; 0 hunt outcome codes;
1 header-mutation class; silent-failure rendering in StockHub.

**Effectiveness measures (does it achieve the aim).**

- E1 Drift count — duplicates found by the inventory, trending to zero.
- E2 Detection time — from a duplicate landing on main to detection.
  Target: caught by CI in the same PR; if it escapes, caught by the drift
  inventory within 7 days. Baseline: the second tab system lived
  undetected until Ceos asked.
- E3 Register naming — % of PRs touching a registered slot that name the
  register entry. Target: 100%.
- E4 Coded outcomes — % of failures surfacing a coded outcome. Target:
  100%. Baseline: hunt 0%.
- E5 Repeat defects — zero second occurrences of the same defect class.

**Efficiency measures (does it achieve the aim cheaply).**

- F1 Slice time — filing → merged → §15 per slice. Proposed target: each
  slice inside 7 days (proposed — Ceos's call).
- F2 False positives — census-test false positives. Target: zero; every
  false positive filed and fixed in the same slice.
- F3 Builder overhead — gate rejections for a missing register entry,
  trending to zero as builders learn the step.

## 11. The One-Way Building programme

Programme epic #7048. One-Way Building (SW-50, §2) is the first way
under Agentic DevOps; this section is its execution record — objective,
measures, slices, register design, sequencing, cadence. It does not
duplicate the definition: the first way, the qualified families, the
doctrine, the survey findings, the baseline, and the open items live in
§§2 and 6–10 and §13 of this doc.

### 11.1 Objective

Every change to the platform is built the One-Way Building way: one
canonical implementation per slot, named in the issue and the PR, enforced
by a failing build — so no second implementation of anything registered can
land, and every failure surfaces a coded outcome.

### 11.2 Measures

Effectiveness: E1 drift count → 0 (baseline 2026-12-01: 134 live
instances in 7 groups, S1 audit) · E2 detection time (CI same-PR, else
drift inventory ≤ 7 days) · E3 register naming 100% · E4 coded outcomes
100% (hunt baseline 0%) · E5 zero repeat defects. Efficiency: F1 slice
time (proposed ≤ 7 days per slice — Ceos's call) · F2 census false
positives 0 · F3 gate rejections for a missing register entry → 0.
(Full definitions in §10 above.)

### 11.3 Slices

- S1: Seed audit (#7049) — DONE 2026-12-01 22:54. Findings
  `~/workspace/one-way-seed-audit-findings.md` (335 lines): 7 live
  duplicate groups, 134 live instances; seed table OW-01–OW-20; 10 open
  verifications for S2.
- S2: Register JSON + doc + doc-vs-JSON drift test + census test. NEXT —
  file the issue when Ceos says go (no build for the program now).
- S3: Workflow wiring (gitops step, template field, gate literal).
- S4: Recipes + builder entry-point index.
- S5: Workerd test capability + rule.
- S6: Drift inventory job + measure.
- Then: the other ways (Verifying, Releasing, Fixing, Deciding,
  Measuring), one slice each, as SupraWay catalogue entries.

Register design (Ceos's directives): ONE JSON
(`tests/one_way_register.json`) as source of truth — layer/capability are
fields, not files; prose doc `docs/architecture/one-way-register.md`
beside ADD.md; test asserts doc table matches JSON. Platform-wide AND
aligned with `docs/supra/`: every entry tagged by capability (one of the
fifteen, or `platform`); `docs/supra/` remains the single authority for
what capabilities are — the register never redefines one; drift check
asserts entry capability names against supralab.md §2. Enforcement:
census test in Tier 1 + CI shards; Policy Gate literal naming the entry
reused; new one-way registers entry + test in the same PR; scheduled
drift inventory.

### 11.4 The six ways — one defined, five identified

Count, 2026-12-06: **6 ways. 1 defined (SW-50). 5 identified. 0 implementations.**

| Way | Family | Status | Intent (one line) |
|---|---|---|---|
| One-Way Building | Agentic DevOps | DEFINED (SW-50, §2) | Build the system: one canonical implementation per slot. |
| One-Way Verifying | Agentic DevOps | Identified | Prove done: live verification, §15, §18.2, post-deploy QA. |
| One-Way Releasing | Agentic DevOps | Identified | Release: merge queue, merge windows, deploy, rollout/rollback. |
| One-Way Fixing | Agentic DevOps | Identified | Fix failures: diagnose with evidence, fix forward, one RCA per set, never "blocked / awaiting CI". |
| One-Way Deciding | Platform-shared (Ceos's call) | Identified | Decide: Ceos's go/hold, the lanes, open calls, discuss-first halts. |
| One-Way Measuring | Platform-shared (Ceos's call) | Identified | Know health: drift inventory, outcome ledgers, audits. |

"Defined" means the definition is written (SW-50, §2); it is not the
same as landed. SW-50's mechanism (the register, S2, and the workflow wiring, S3) is not on main yet. Deciding and
Measuring as platform-shared ways are Ceos's call — they serve every family
(a go/hold governs any family's work; drift and outcomes are read across
families), so they sit at platform level, not under DevOps.
(Ceos's call.)

The run ways SupraWay already catalogues (deterministic/non-deterministic
screen, dispatch, residency, exec-mode, agent-backed/HITL, paid/saga) are
separate and already landed; they are not in this count.

The merge-window protocol is a Releasing fragment. It is not copied here.
It lives once in
`~/workspace/docs/cfagent-merge-window-protocol.md`
and is linked from wherever it is needed, never duplicated.

### 11.5 Sequencing

Define first. No survey, no build, until the first way is defined and the
qualified structure is agreed. Process first. The hunt +
stock-hub build (#7047) follows the process — it is the first consumer,
not a parallel build. The tab standard (#7046: Autopilot's Tabs primitive
as the one tab system; build halted 2026-12-01 22:00) is the first Building
enforcement once the process lands. S2 filing waits on Ceos's go. One
slice at a time; program review when each slice closes (§15); drift
inventory report per run; measures updated in the ledger each close.

### 11.6 Cadence

One slice at a time; program review when each slice closes (§15); drift
inventory report per run; measures updated in the ledger each close.
Ledger: `~/workspace/docs/cfagent-one-way-program-ledger.md`. Tracking
goal: `goal_d87def5813b7`. Epic: #7048.

## 12. docs/ops/ — the placeholder folder

Workspace `docs/ops/` holds one placeholder file per *Ops family known
today (30 files + index): the 7 survey-attested families (DevOps, FinOps,
SecOps, BizOps, DataOps, MLOps, AIOps), the other industry-usage families
(GitOps, CloudOps, NetOps, ITOps, SysOps, DevSecOps, ChatOps, LLMOps,
ModelOps, PlatformOps, RevOps, NoOps, MarketingOps, SalesOps, PeopleOps,
DesignOps, ResearchOps, ContentOps, LegalOps, WebOps, DBOps,
StorageOps), and the sibling AgentOps. Each file states its domain, its
Agentic attestation status, and its ways (none yet, except DevOps). They
are placeholders: definitions come later, each family an open item until
its ways are defined. This folder lives in the workspace next to the
retired definition doc; its repo home (`docs/ops/` in the repo) comes
through the normal issue-and-PR route when the definition is agreed —
implementations later.

## 13. Open items — to be worked on later

- **Agentic FinOps ways** — none named yet. Contents proposed by the
  survey (§9); definition comes after Building lands.
- **Agentic SecOps ways** — none named yet. Contents proposed by the
  survey (§9); definition comes after Building lands.
- **AgentOps ways** — none named yet. Candidates (not identified ways):
  agent-run observability, agent evaluation, agent incident handling.
- **One-Way Verifying / Releasing / Fixing** — identified (§11.4); each gets
  its SupraWay definition (seven fields) after Building's enforcement
  lands.
- **One-Way Deciding / Measuring as platform-shared** (§11.4);
  Ceos's call.
- **"Agentic BizOps"** — exact phrase unattested; confirm whether to coin
  it or use "Agentic Business Operations".
- **Register custodian + reviewer rule** for register changes.
- **F1 target** (7 days per slice) — confirm or adjust.
- **Announcement timing** in #agentic-org when the process lands.
- **Family set** — does Agentic DevOps / Agentic FinOps / Agentic SecOps /
  AgentOps stand as the family set? Any other family to name now?
- **Survey open questions** — licensed framework texts (check before
  citing clause numbers formally); ITIL 5 practice list; CCM v4.1 vs
  v4.0 counts; CMMI view-dependent practice lists.

## 14. Sources and links

This doc links; it does not embed fragments. Repo paths are relative to
the cfagent repo root; workspace paths are relative to `~/workspace/`.
Paths named as workspace paths live in the workspace until they land in
the repo through the normal issue-and-PR route — they are named here, not
hyperlinked, because a hyperlink to a file that is not in the repo would
not resolve.

- This doc is the SupraWay catalogue (#7013) — the one home for the ways
  of working. Capability names: `docs/supra/supralab.md` §2. One ledger:
  SupraRec (`docs/supra/suprarec.md`). Engine: SupraFlo. Scheduler:
  SupraTik.
- Architecture: `docs/architecture/enterprise/ADD.md` (15-factor, AOP,
  OTEL, PortThink reasoning-only, D1). Delivery: `docs/agents/gitops.md`
  §22. Standards: `docs/architecture/code/` + `standards.md` (GoF,
  SOLID, GRASP, 15-factor, AOP, OTEL).
- Platforms and gaps: `docs/agentic-org/platforms.md` (investment
  platform: CIO row). Target architecture:
  `docs/architecture/agentic/agents-workflows-schedules-queues-platforms-lifecycle.md`.
- Governance gaps: `docs/agents/governance-v2.md` (frameworks invoked ad
  hoc; G3/G5/G6 open). Tech stack: `docs/technology/` (libraries first).
- Framework survey: page "Framework Process Taxonomy — Findings"
  (artifact `framework-process-taxonomy-findings`, kept under the One-Way
  program goal); full report at
  `~/workspace/research_notes/framework-process-taxonomy-agentic-famil-20261202-0408/report.md`;
  repo home when it lands: `docs/architecture/survey/`.
- Seed audit: `~/workspace/one-way-seed-audit-findings.md` (S1, #7049).
- Merge-window protocol (Releasing fragment, created once, reused):
  `~/workspace/docs/cfagent-merge-window-protocol.md`.
- Placeholder families: workspace `docs/ops/` (30 files + index).
- Programme ledger:
  `~/workspace/docs/cfagent-one-way-program-ledger.md`;
  tracking goal `goal_d87def5813b7`; epic #7048; S1 #7049.
- SupraStack improvement plan (§8): #3695 completion ledger
  `~/workspace/docs/cfagent-3695-completion-ledger.md`;
  SupraWay numbering + SW-49 change pack
  `~/workspace/docs/cfagent-supraway-numbering-and-conforming-surface.md`
  (issue #7266, PR #7269).
- Retired by this consolidation (marked retired, not deleted — each
  carries a note pointing here):
  `~/workspace/docs/agentic-ways-of-working.md` (the definition doc; its
  content is now §§1–14 of this doc) and
  `~/workspace/docs/cfagent-one-way-program.md` (the program record; its
  content is now §11).

## Platform qualities, products, and features

This capability is independently configurable through SupraSet and independently
deployable as a platform in a multi-Worker environment by boundary: its products,
features, configuration, records, and deployment seams are named here so it can be
configured, deployed, scaled, secured, reused, and maintained without duplicating
another capability's implementation. Current deployment state remains as stated in
the landed-vs-open section above.

**Complete enumeration scope:** every product surface in this capability's contract
on main is listed below. Finite code/registry lists are enumerated in full. Registry
data rows remain single-sourced in their code/config reader and are enumerated by
that reader's validation, not copied into this document as a second list.

| Product | Complete features | Evidence |
|---|---|---|
| Deterministic screen way | Default deterministic mode; unknown screenMode refusal; screenIntent without ND refusal; registered definition → SupraFlo stages → D1 checkpoints → SupraPub delivery | `src/agents/orchestrator/meshScreenDoor.ts` |
| Non-deterministic screen way | `screenMode: "non-deterministic"`; required non-blank `screenIntent`; deployment gate; `nd_mode_unavailable` refusal; no silent deterministic downgrade | `meshScreenDoor.ts`, chat-screening-doors skill |
| Dispatch ways | Triggers `scheduled`, `manual`, `triggered`, `copilot`, `autopilot`; run kinds `original`, `re-run`, `resume`, `replay`; attended `manual`/`triggered`; unattended `scheduled`/`copilot`/`autopilot` | `JOB_RUN_TRIGGERS`, `isAttendedTrigger` |
| Residency ways | R1 sync-host; R2 workflow target/preferred; R3 in-memory tests/ephemeral; R2-started work stays on R2 | `supraflo.md` §2 |
| Exec-mode ways | Concurrency `sequential`/`parallel`; pacing `batch`/`online`; delivery `sync`/`async`; shape `monolith`/`sharded`; durability `durable`/`in-memory`; online+sync refused; combinatorial conformance open | `JobExecutionMode`, #6910 |
| Stage-family ways | Families `stock`, `options`, `trading`, `payment`, `saga`, `strategy`, `goal`, `jobs`; stage ids validated by family | `STAGE_FAMILIES` |
| Agent-backed/HITL ways | Agent-backed only when stage itself is agent; workflow steps do not call agent stubs; payment/saga/trade event waits landed in specific flows; general HITL stage type proposed/open | #6699, #6844 |
| Paid/saga ways | Paid door → SupraPay gate → SupraFlo run → SupraPub delivery; saga paid screener → journey approval → trade leg → compensation/outcome; one-engine adoption open | #2041, #3554, #3555 |
| Residency-agnostic code way (#7131) | Handlers depend on ports, not the host; same code on DO and/or Worker; residency is configuration; R2 preferred default | `supraflo.md` §2, `createWorkflowPorts.ts` |
| Full-deps, no `as never` way (#7131) | Dispatcher passes full handler deps, typed; a cast hiding missing deps is forbidden; #7007 fix pattern | `workerSchedulesContext.ts`, #7007 |
| Failed-load-is-never-an-empty-state way (#7131) | Failed load shows error + Retry, never empty-state text; error notice + Refresh landed, empty-state suppression on failed load open | `JobsPanel.tsx` |
| One-implementation-irrespective-of-dispatch-mode way (#7131) | Manual/scheduled dispatch to the same pipeline on the same residency; `job:screener` on `JobPipelineWorkflow` | `screenDispatch.ts`, `cfWorkflowAdapter.ts` |
| Run-ledger-as-the-one-record way (#7131) | Run record in SupraRec D1 `job_run_records`; DO table frozen pre-cutover; #7131 does no migration/backfill | `jobRunRecordPorts.ts`, `suprarec.md` |
| Thin-agent way (#7131) | Agent owns the turn + improvement loop; delegates logic/data/execution; never executes domain logic itself | `j-stack-workflow-engine.md`, #6699 |
| Copilot way (#7131) | Human-in-the-loop assisted; agent proposes, human approves consequential steps; loop pauses at decision points; via SupraExp | `StockCopilotPanel.tsx`, #6844, #3661 |
| Autopilot way (#7131) | Fully autonomous 24/7 within mandate and budget; humans approve only exceptions (money, orders, irreversible) | `suprahub.md` §16.2 |
| Loop way (#7131) | Loop is a named resumable entity; state running/paused/resumed, sessions, universe, strategy set in D1; resume continues, never restarts | — (no loop entity on main) |
| One-loop-two-modes way (#7131) | Copilot/Autopilot are modes of the same loop; mode is SupraSet configuration, switchable without changing logic/data | — (depends on the loop way) |
| RSI self-learning way (#7131) | Outcomes in SupraRec, judged by SupraAud, evaluated by SupraSim; learning feeds strategy; improvement measured; loop never rewrites its own evaluation criteria | `suprahub.md` §7, §12.3, §14.7 |
| Engine-improvement way (#7131) | Fix lands in SupraFlo so all jobs benefit; screener is first consumer, not only one | #6836, #6554, #7131 |
| Definition-as-data way (#7131) | Job is a registered definition in SupraReg; engine executes it; pipeline is config, not code | `jobDefinitionCatalog.ts` |
| Idempotent-start way (#7131) | Same run id returns the same run; safe to retry; SupraFlo run contract for every job | `cfWorkflowAdapter.ts`, `sagaLegPort.ts` |
| Sync-await way (#7131) | Manual door awaits a workflow run synchronously and returns its result; fire-and-forget for scheduled doors; discrete-job precedent only | `discreteJobDispatch.ts`, #7131 |
| One-workflow way (#7131) | One host per job; all doors dispatch to it | #6836, #7131 |
| Merge-into-the-engine way (#7131) | Unifying implementations merges capabilities into the engine, lossless/additive; survivor carries the union | #6836, #7131 |
| Two-questions-plus-singularity way (#7131) | Governance gate: (1) right platform (§10 Requirements); (2) platform right (SupraWays, §15 quality attributes); (3) singularity — exactly one of everything | `supralab.md` §1, `suprahub.md` §10/§15 |
| D1 read-back way (#7146) | Completed run visible through the one D1 read path; R2-pointer bodies resolved before parsing; parent rows are runs, referenced child rows are shards | `screenerResearch.ts`, `runStockScreenViaEngine.ts` |
| Job-status way (#7146) | Worker serves GET /api/jobs and /api/jobs/{jobId} from D1; every advertised statusUrl resolves; unknown 404, unbound AGENT_DB 503 | `privacy.ts`, `jobRunRecordReads.ts` |
| One-confirmation-store way (#7146) | D1 mas_report_confirmations is the single hold store; pending/per-report/confirm all read and decide through it; DO table frozen | `d1ReportConfirmationAdapter.ts`, `reports.ts` |
| API and MCP generation way | One zod schema per operation; MCP `inputSchema` derived at catalogue build; API spec generated by chanfana; no hand-written schema literals | `buildMcpCatalog()`, `zodSchemaToJsonSchema`, `huntOpenApiDocument()`, #7055 |
| Route-building way | Route inventoried once in the catalog; component schemas once as zod; spec generated by the one generator; explorer catalogue generated from the spec + overlay; no hand-written route schema or catalogue entry for a generated route | `API_ENDPOINT_CATALOG`, `routeSchemas.ts`, `buildOpenApiSpec()`, `restCatalogGenerator.ts`, #7056 |
| API adapter way | One Hono adapter; framework-free contract handlers; auth resolved once; bodies validated from zod; spec merged from the adapter's chanfana document; no handler imports the framework; no fallback to the old router | `honoAdapter.ts`, `handlerContract.ts`, `contractRoutes.ts`, #1024 P2 |
| Singular responsibility and implementation way (SW-43) | One responsibility, one owner, one implementation; holistic platform-wide full-stack change; no extraneous guards | `src/supra/<capability>/`, §15 report naming the one home |
| Isolate way (SW-44) | One logical unit, physically one or many workers; scales, deploys, fails independently as a unit | run records naming the capability as one logical unit |
| Consume way (SW-45) | Ports only, never direct imports; one barrel, one alias map, one registry; lint-enforced | `tsconfig` paths `@supra/*`, SupraReg |
| Compose way (SW-46) | Workflow-of-workflows on SupraFlo; one engine, one scheduler, one ledger | the one run record naming the composed workflow |
| Unify way (SW-47) | One ledger, one registry, one config via SupraRec / SupraReg / SupraSet | the single SupraRec record, SupraReg identity, SupraSet definition |
| Reside way (SW-48) | R2 workflow residency by default; no DOs except agent code | the run record's residency field naming R2 |
| Conforming-surface way (SW-49) | One shell, primitives only, token-only styling, every control named, unique URLs, step-up confirmation; verified by the §8 checklist | `consistent-ux-standards-and-patterns.md` §8, WCAG/template/#4825/rule-of-three/census/pin gates |
| One-Way Building way (SW-50) | One canonical implementation per slot; register + census test + gate; gitops §15 filed per change | `tests/one_way_register.json` (S2, not on main), this doc §11 |
| Deterministic way (SW-51) | D1 authoritative for deterministic work; all sync/async on SupraFlo R2; no DO reads, writes, or fallbacks | the D1 run record + `tests/unidirectional_do_boundary.test.ts` |
| Metered way (SW-52) | Coverage gate before execution; the D1 usage row + SupraRec audit record; refusal names the missing coverage | the D1 usage-events row + SupraRec audit record |
| Agentic way (SW-53) | Thin reasoning turns reusing existing APIs/services/MCPs, hosting none in DOs; only multi-modal, multi-model, multi-turn, multi-agent concerns | the agent call record naming the reused API/service/MCP |
| Coded-failure way (SW-54) | Every failure a coded outcome from the one catalog; the business message to the user, the technical detail to the log; a failed write refuses by name or queues to SupraQue; a genuine empty is explicit; no surface renders another broker's failure under its own name | the SupraRec ledger record carrying code, tenant, user, selected broker, run and trace id + `tests/client_broker_routing_7402.test.ts` |
| Data-layer way (SW-55) | D1 is the one store — one 3NF Drizzle schema, externalized DDL/DML, reconcile-don't-guess migrations; no DDL in code, no direct D1 use, no application data in a DO | the single Drizzle schema + externalized DDL/DML + migration records |
| Resolution way (SW-56) | One platform resolver for env, exec mode, context, and selections; missing config is a named refusal, never a silent default | `resolvePlatformContext` + the resolved context on the run record |
| Identity way (SW-57) | Authenticate once, authorize at the door, stamp the actor on every consequential action | the one identity resolution per request + the actor on run/audit records |
| Client-to-server communication way (SW-58) | One transport per channel — typed v2 client for request/response, WebSocket for chat, A2A server-side, MCP server-side only; the wrapper validates the payload shape | the one typed client + the generated spec + the #3837 `listSchedules` pin |
| AOP-by-default way (SW-61) | Cross-cutting concerns applied by default through the framework; no fallbacks, fail closed with a coded outcome | the outcome catalog + resolver; Policy Gate check (k) + conformance pins (drafted, build pending) |
| Per-capability ways | SupraVia door ways; SupraWho context ways; SupraTik time ways; SupraQue signal ways; SupraFlo execution ways; SupraSet value ways; SupraReg selection ways; SupraRec evidence ways; SupraPub publishing ways; SupraPay money ways; SupraExp human ways; SupraLin trace ways; SupraAud audit ways | §3 above |

**Qualities:** loosely coupled through named ports/doors/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.
