# SupraWay — the ways of working in SupraHub

**Status:** Capability document, 2026-12-01. Issue: #7013.
**Addition 2026-12-03:** 18 stockscr-unification ways for issue #7131 (§2,
"Stockscr unification ways"), retiring the three stockscr implementations
into the one job `job:screener` on `JobPipelineWorkflow` (R2). The catalogue numbering in [`suprahub.md`](suprahub.md) §11 is SW-1…SW-49. The SW-19+ numbering follow-up — open since #7131 — is resolved by #7266 (2026-12-06): the #7131 ways are SW-19…SW-36, the #7146 ways SW-37…SW-39, the API ways SW-40…SW-42, the singular responsibility way SW-43, the five proposed ways SW-44…SW-48, and the conforming-surface way SW-49. Numbering is the catalogue slot; a way whose mechanism is not yet on main keeps its PROPOSED marker until it lands.
**Addition 2026-12-04:** the singular responsibility and implementation way
for issue #7165 (§2, "Singular responsibility and implementation way") —
one responsibility, one implementation; holistic, platform-wide, full-stack
change; no extraneous guards — first applied by the SupraPub build, which
removes the duplicate scheduled-screen delivery and the extraneous dedup
guard. Numbered SW-43 by #7266 (2026-12-06).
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
is proposed, not landed.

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
mechanism or is marked proposed with its issue. A way must never silently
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
Each entry below names its mechanism on main where one exists, and is marked
PROPOSED where it does not.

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

#### Autopilot way (SW-26) — PROPOSED

Fully autonomous: the agent runs the loop 24/7, decides within its mandate
and budget; humans approve only the exceptions — money movement, order
placement, anything irreversible ([`suprahub.md`](suprahub.md) §16.2).
Intent: unattended operation inside a bounded mandate. Determinism: mixed —
decisions non-deterministic, execution deterministic. Dispatch: `autopilot`.
Residency: R2. Attendance: unattended, with attended approval at exception
points. Evidence: the run record's mandate/budget refs and the exception
approvals. **PROPOSED (#7131):** `autopilot` exists as a `JOB_RUN_TRIGGERS`
dispatch mode and unattended dispatch exists, but there is no named,
resumable autonomous loop entity on main — no mandate/budget record, no
24/7 loop runner — so the way has no mechanism yet. It is the Autopilot mode
of the loop way below, not a second system.

#### Loop way (SW-27) — PROPOSED

The loop is a named, resumable entity, not a one-shot run. Intent: a standing
research/strategy loop the user starts, pauses, resumes, and stops.
Determinism: mixed — the loop's decisions non-deterministic, its runs
deterministic. Dispatch: `copilot`/`autopilot` per mode. Residency: R2.
Attendance: attended in Copilot, unattended in Autopilot. Evidence: the loop
record — state `running`/`paused`/`resumed`, sessions, universe, strategy
set — in D1, plus the per-run records it owns. **PROPOSED (#7131):** no loop
entity exists on main; state, sessions, universe, and strategy set are not
configuration in D1 today. "Resume the loop" must continue from recorded
state, never restart — that continuation has no mechanism until the loop
record lands.

#### One-loop-two-modes way (SW-28) — PROPOSED

Copilot and Autopilot are modes of the SAME loop, not two systems; mode is
configuration in SupraSet, switchable without changing logic or data. Intent:
one loop, two attendance modes. Determinism: mixed, as the loop way.
Dispatch: `copilot`/`autopilot` as mode values. Residency: R2. Attendance:
attended/unattended by mode. Evidence: the loop record's mode field and the
run records' dispatch mode. **PROPOSED (#7131):** depends on the loop way —
with no loop entity and no mode value in SupraSet, the switch has nothing to
switch. Mode is configuration (SW-14 the configured way) once the loop
record exists.

#### RSI self-learning way (SW-29) — PROPOSED

The loop improves over agentic loops: outcomes recorded in SupraRec, judged
by SupraAud, evaluated by SupraSim; learning feeds back into strategy;
improvement is measured, not assumed; the loop never rewrites its own
evaluation criteria. Intent: the platform gets better by evidence, not by
assertion. Determinism: mixed — learning non-deterministic, judgement
deterministic. Dispatch: n/a (improvement plane). Residency: R2 for the
evaluated runs. Evidence: SupraAud verdicts over SupraRec records and
SupraSim evaluations, recorded per loop. **PROPOSED (#7131):** the verdict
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

#### Sync-await way (SW-33) — PROPOSED

A manual door can await a workflow run synchronously and return its result,
as well as fire-and-forget for scheduled doors. Intent: the manual caller
gets the result back, not just a handle. Determinism: as the job's. Dispatch:
`manual` (await) vs `scheduled` (fire-and-forget). Residency: R2. Attendance:
attended for the awaiting door. Evidence: the run record plus the returned
result refs. **PROPOSED (#7131):** the pattern exists for discrete jobs —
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

### The isolate way (SW-44) — PROPOSED

Intent: a capability is one logical unit — it works as a single logical unit, but may be physically deployed across one or many workers. It scales, deploys, and fails independently as a unit. A platform of several capabilities may deploy them all on one worker or spread them across many. Determinism: as the capability's. Dispatch: any door to the capability. Residency: R2. Exec mode: as the capability's. Attendance: n/a. Evidence: the run records naming the capability as one logical unit. Granularity is logical (user, 2026-12-04): "one Worker per hub" in suprahub.md §4 is the physical deployment shape, not a logical constraint.

### The consume way (SW-45) — PROPOSED

Intent: platforms consume each other only through defined ports, never direct imports. Value: swap an implementation without touching any consumer. Determinism: as the consumed capability's. Dispatch: through the port contract. Residency: as the consumed capability's. Exec mode: as the consumed capability's. Attendance: n/a. Evidence: the port contract version recorded on the run record. Mechanism (module level): one barrel per capability (`index.ts`); one alias map (`tsconfig` paths `@supra/*`); one registry (SupraReg name → module binding, single composition root). Forbidden: deep relative imports, importing another capability's internals, hardcoded paths in routes or config. Enforced by lint.

### The compose way (SW-46) — PROPOSED

Intent: workflow-of-workflows on SupraFlo. Value: one engine, one scheduler, one ledger; no parallel orchestrators. Determinism: as the composed job's. Dispatch: any door to the one engine. Residency: R2. Exec mode: as the composed job's. Attendance: as the composed job's. Evidence: the one run record naming the composed workflow. Generalizes the landed one-workflow way (screener) to every job family.

### The unify way (SW-47) — PROPOSED

Intent: one ledger, one registry, one config via SupraRec / SupraReg / SupraSet. Value: one source of truth across all platforms. Determinism: n/a (substrate). Dispatch: n/a. Residency: n/a. Exec mode: n/a. Attendance: n/a. Evidence: the single SupraRec record, the single SupraReg identity, the single SupraSet definition for the value in question. A second ledger, registry, or config path is drift.

### The reside way (SW-48) — PROPOSED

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
consolidation (#6899), and catalogue→D1 UX stage editing (#6897). **#7131
proposed:** failed-load-is-never-an-empty-state (error notice + Refresh exist
in `JobsPanel.tsx`; suppressing the empty state on failed load does not),
the Autopilot way, the loop way, the one-loop-two-modes way, the RSI
self-learning way, and the sync-await way for pipeline runs (discrete-job
precedent only). SupraWay does not claim these as landed ways.

## 5. W answers

SupraWay answers **How**. It is single-W by design: it catalogues the how of
working while SupraFlo executes, SupraTik times, SupraVia admits, SupraWho
carries identity, SupraSet resolves values, SupraReg registers selections, and
SupraRec records the way that ran.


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
| Failed-load-is-never-an-empty-state way (#7131, PROPOSED) | Failed load shows error + Retry, never empty-state text; error notice + Refresh landed, empty-state suppression on failed load open | `JobsPanel.tsx` |
| One-implementation-irrespective-of-dispatch-mode way (#7131) | Manual/scheduled dispatch to the same pipeline on the same residency; `job:screener` on `JobPipelineWorkflow` | `screenDispatch.ts`, `cfWorkflowAdapter.ts` |
| Run-ledger-as-the-one-record way (#7131) | Run record in SupraRec D1 `job_run_records`; DO table frozen pre-cutover; #7131 does no migration/backfill | `jobRunRecordPorts.ts`, `suprarec.md` |
| Thin-agent way (#7131) | Agent owns the turn + improvement loop; delegates logic/data/execution; never executes domain logic itself | `j-stack-workflow-engine.md`, #6699 |
| Copilot way (#7131) | Human-in-the-loop assisted; agent proposes, human approves consequential steps; loop pauses at decision points; via SupraExp | `StockCopilotPanel.tsx`, #6844, #3661 |
| Autopilot way (#7131, PROPOSED) | Fully autonomous 24/7 within mandate and budget; humans approve only exceptions (money, orders, irreversible) | `suprahub.md` §16.2 |
| Loop way (#7131, PROPOSED) | Loop is a named resumable entity; state running/paused/resumed, sessions, universe, strategy set in D1; resume continues, never restarts | — (no loop entity on main) |
| One-loop-two-modes way (#7131, PROPOSED) | Copilot/Autopilot are modes of the same loop; mode is SupraSet configuration, switchable without changing logic/data | — (depends on the loop way) |
| RSI self-learning way (#7131, PROPOSED) | Outcomes in SupraRec, judged by SupraAud, evaluated by SupraSim; learning feeds strategy; improvement measured; loop never rewrites its own evaluation criteria | `suprahub.md` §7, §12.3, §14.7 |
| Engine-improvement way (#7131) | Fix lands in SupraFlo so all jobs benefit; screener is first consumer, not only one | #6836, #6554, #7131 |
| Definition-as-data way (#7131) | Job is a registered definition in SupraReg; engine executes it; pipeline is config, not code | `jobDefinitionCatalog.ts` |
| Idempotent-start way (#7131) | Same run id returns the same run; safe to retry; SupraFlo run contract for every job | `cfWorkflowAdapter.ts`, `sagaLegPort.ts` |
| Sync-await way (#7131, PROPOSED) | Manual door awaits a workflow run synchronously and returns its result; fire-and-forget for scheduled doors; discrete-job precedent only | `discreteJobDispatch.ts`, #7131 |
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
| Isolate way (SW-44, PROPOSED) | One logical unit, physically one or many workers; scales, deploys, fails independently as a unit | run records naming the capability as one logical unit |
| Consume way (SW-45, PROPOSED) | Ports only, never direct imports; one barrel, one alias map, one registry; lint-enforced | `tsconfig` paths `@supra/*`, SupraReg |
| Compose way (SW-46, PROPOSED) | Workflow-of-workflows on SupraFlo; one engine, one scheduler, one ledger | the one run record naming the composed workflow |
| Unify way (SW-47, PROPOSED) | One ledger, one registry, one config via SupraRec / SupraReg / SupraSet | the single SupraRec record, SupraReg identity, SupraSet definition |
| Reside way (SW-48, PROPOSED) | R2 workflow residency by default; no DOs except agent code | the run record's residency field naming R2 |
| Conforming-surface way (SW-49) | One shell, primitives only, token-only styling, every control named, unique URLs, step-up confirmation; verified by the §8 checklist | `consistent-ux-standards-and-patterns.md` §8, WCAG/template/#4825/rule-of-three/census/pin gates |
| Per-capability ways | SupraVia door ways; SupraWho context ways; SupraTik time ways; SupraQue signal ways; SupraFlo execution ways; SupraSet value ways; SupraReg selection ways; SupraRec evidence ways; SupraPub publishing ways; SupraPay money ways; SupraExp human ways; SupraLin trace ways | §3 above |

**Qualities:** loosely coupled through named ports/doors/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.
