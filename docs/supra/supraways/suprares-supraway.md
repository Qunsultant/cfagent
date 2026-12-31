# SupraRes — SupraWays

Ways owned by SupraRes. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`suprares-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../suprares.md`](../suprares.md). Catalogue index: [`../supraway.md`](../supraway.md).

### Deterministic screen way (suprares-SW-1)

The default stock/options screen way is deterministic: registered definition,
SupraFlo stages, D1 checkpoints, report generation, SupraPub delivery. The
mesh screen gateway refuses unknown screen modes and refuses a screen intent on
a deterministic run, because the intent would otherwise be silently ignored.

### Non-deterministic screen way (suprares-SW-2)

The non-deterministic screen way is a per-run selection:
`screenMode: "non-deterministic"` plus a required screen intent. It is gated
by deployment configuration; when disabled, the gateway refuses with
`nd_mode_unavailable` and does not downgrade to deterministic. When enabled,
the interpretation leg proposes criteria from intent while money/screening
deterministic legs remain deterministic services. This way is landed as a
gateway mode; broader non-deterministic ways are defined only where a gateway or
definition names them.

### Residency-agnostic code way (suprares-SW-3)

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

### Full-deps, no `as never` way (suprares-SW-4)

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

### Failed-load-is-never-an-empty-state way (suprares-SW-5)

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

### One-implementation-irrespective-of-dispatch-mode way (suprares-SW-6)

Manual and scheduled dispatch run the same pipeline on the same residency:
one implementation, two gateway. Intent: dispatch mode changes when and who,
never what runs. Determinism: as the job's. Dispatch: `manual` and
`scheduled` to the same job. Residency: R2. Evidence: the run record's
`trigger`/`scheduleId` on the same `jobId` and `definitionVersion`.
Mechanism: manual screens dispatch through `src/workflows/screenDispatch.ts`
and `CfWorkflowAdapter.start` (`src/workflows/cfWorkflowAdapter.ts`) into
`JobPipelineWorkflow`; scheduled screens fire from SupraTik into the same
host and the same registered definition (`screener` in
`src/supra/supraflo/core/jobDefinitionCatalog.ts`). Landed for the screener by #6836
(manual) and #7131 (scheduled joins the same job).

### Run-ledger-as-the-one-record way (suprares-SW-7)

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

### Thin-agent way (suprares-SW-8)

An agent owns the turn and the improvement loop, and delegates logic, data,
and execution to the platform; it never executes domain logic itself. Intent:
the agent decides and delegates; the platform computes. Determinism: mixed —
the agent leg is non-deterministic, the delegated legs stay deterministic.
Dispatch: `copilot`/`autopilot` (agent-backed turns). Residency: R2 for the
delegated run. Attendance: attended in Copilot, unattended in Autopilot.
Evidence: the run record carries the agent turn's provenance and the
delegated run's checkpoints. Mechanism: the orchestrator pattern
([`suprahub.md`](suprahub.md) §5.3) and the j-stack account
("Agents call gateway and hosts; they are not the engine",
`docs/architecture/domains/agentic/j-stack-workflow-engine.md`); enforced by the
#6699 guard — a workflow step must not call an agent unless the stage itself
is agent-backed (`tests/workflow_residency_no_agent_calls_6699.test.ts`).
Landed.

### Copilot way (suprares-SW-9)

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

### Autopilot way (suprares-SW-10)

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

### Loop way (suprares-SW-11)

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

### One-loop-two-modes way (suprares-SW-12)

Copilot and Autopilot are modes of the SAME loop, not two systems; mode is
configuration in SupraSet, switchable without changing logic or data. Intent:
one loop, two attendance modes. Determinism: mixed, as the loop way.
Dispatch: `copilot`/`autopilot` as mode values. Residency: R2. Attendance:
attended/unattended by mode. Evidence: the loop record's mode field and the
run records' dispatch mode. Depends on the loop way —
with no loop entity and no mode value in SupraSet, the switch has nothing to
switch. Mode is configuration (SW-14 the configured way) once the loop
record exists.

### RSI self-learning way (suprares-SW-13)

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

### Engine-improvement way (suprares-SW-14)

A fix lands in SupraFlo so all jobs benefit, not in a job; the screener is
the first consumer, not the only one. Intent: one fix, every job improved.
Determinism: as the capability fixed. Dispatch: any. Residency: R2. Evidence:
the engine change plus the adopting jobs' run records. Mechanism: the #6836
retirement (the bespoke `ScreenerScreenWorkflow` retired into the generic
host), #6554 async-job convergence onto the engine, and #7131 itself — whose
only new engine capability, sync-await, lands in SupraFlo for every job, with
the screener as first consumer. Landed as the pattern; each instance names
its engine change.

### Definition-as-data way (suprares-SW-15)

A job is a registered definition in SupraReg; the engine executes it; the
pipeline is config, not code. Intent: the definition is the job. Determinism:
as the definition's. Dispatch: any. Residency: R2. Evidence: the definition
id + version pinned on the run record. Mechanism:
`src/supra/supraflo/core/jobDefinitionCatalog.ts` — job specs validated on load,
addressable by id + version (`screener` is the ten-node stock screen:
feed→store→enrich→store→analyze→store→generate→store→deliver→store);
definitions are defined/stored through the job-definition API into D1
([`supraflo.md`](supraflo.md) §3). Landed. Catalogue→D1 seeding and UX stage
editing remain #6897 (open).

### Idempotent-start way (suprares-SW-16)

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

### Sync-await way (suprares-SW-17)

A manual gateway can await a workflow run synchronously and return its result,
as well as fire-and-forget for scheduled gateway. Intent: the manual caller
gets the result back, not just a handle. Determinism: as the job's. Dispatch:
`manual` (await) vs `scheduled` (fire-and-forget). Residency: R2. Attendance:
attended for the awaiting gateway. Evidence: the run record plus the returned
result refs. The pattern exists for discrete jobs —
`awaitDiscreteJobOutcome` (`src/services/discreteJobDispatch.ts`) polls a
started instance to `complete`/`errored`/`terminated` under a named deadline
(`discrete_job_dispatch_deadline_exceeded`) — but no sync-await exists for
`JobPipelineWorkflow` pipeline runs. It is the one new engine capability
#7131 adds; until it lands, a manual gateway gets a handle, not the result.
Note the engine guard: online+sync is refused (`src/services/jobPipelineConfig.ts`),
because sync cannot await an unbounded stream's terminal state.

### One-workflow way (suprares-SW-18)

One host per job; all gateway dispatch to it. Intent: one job, one host, no
parallel hosts to drift. Determinism: as the job's. Dispatch: any gateway to the
one host. Residency: R2. Evidence: the run record's `workflowId` naming the
one host. Mechanism: #6836 retired `ScreenerScreenWorkflow` (and its
wrangler binding) so screens dispatch through `JobPipelineWorkflow`;
#7131 extends the same way to the DO `runScreen` path, leaving
`job:screener` on the one host. Landed for the screener. The same unification
for the remaining hosts (discrete-job, payment, trade, saga) is the #7131
follow-on, not this way's claim.

### Merge-into-the-engine way (suprares-SW-19)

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

### Two-questions-plus-singularity way (suprares-SW-20)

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

### D1 read-back way (suprares-SW-21)

A completed run is visible through the one D1 read path. Intent: the
EquityHub and `GET /api/v2/screener/runs` show the runs the engine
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

### ScreenerAgent deprecation way (suprares-SW-22)

SupraRes owns the screener; ScreenerAgent was a host, never the owner.
The agent is deprecated completely in one PR (#5828): screen logic,
stage services, definitions, and goal legs live in
`src/supra/suprares/` behind ports; every other concern moves to its
owning capability (design:
[`../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md`](../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md)).
No code lives where it lives today, and no DO dependency remains in
logic, schema, configuration, or usage. Coordination is by port: each
lane's program provides its piece, consumed, never duplicated;
CEO-aimp builds only the deprecation, binding removal, and DO
deletion. **Intent:** one screener, owned by SupraRes, hosted nowhere.
**Determinism:** deterministic screen legs stay deterministic services
(suprares-SW-1). **Dispatch:** SupraFlo stages, SupraTik triggers.
**Residency:** Workers + D1 + R2 only. **Evidence:** the #5828
inventory with a disposition per method/table/config/usage row, the
compiler proof (Env binding removed, typecheck green), and the
behavior proof in the design §9. **Enforcement:** the inventory gate,
the compiler proof, the DO boundary gate test
(`tests/unidirectional_do_boundary.test.ts`), and deletion last —
rename to `screener-agent.deprecated.ts`, ledger entry,
`deleted_classes` — only after every proof passes. Added 2026-12-12
by #5828.

### Build, consume, optimize way (suprares-SW-23)

SupraRes is built, consumed, and optimized the one way. **Build:**
Flex structure `src/supra/suprares/{ports,adapters,gateway,config,
index.ts}`; one class, one capability — larger files are removed or
refactored on touch, each responsibility its own small module
(suprahub-SW-1, suprahub-SW-7 split-on-touch, suprahub-SW-8 move-on-touch); Drizzle schema single source of
truth, drizzle-kit generated migrations only, drizzle-zod gateway
schemas, one schema generating the V2 API and MCP tool
(suprarec-SW-3, supravia-SW-2). Variations encountered — raw D1
prepare, schemaComponent DML entries, DO SQLite, hand-written
migrations or schemas — are converted, never carried. **Consume:**
through registered ports and gateway only, resolved in SupraReg,
identity and context enforced at the gateway (SupraSec, SupraWho);
no consumer imports internals or reaches a host object.
**Optimize:** measures recorded in SupraRec, SupraAud verdict over
the evidence, improvement candidates evaluated independently and
promoted only on verified net benefit; each improvement lands in
this way file with pattern and enforcement (suprahub-SW-9). This
way governs screen definitions and stage services in the #5828 ScreenerAgent deprecation
(design:
[`../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md`](../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md)).
**Intent:** one way to build, consume, and improve SupraRes.
**Determinism:** deterministic core; generation determinism for
gateway and migrations. **Evidence:** the barrel, the generated
migration and schemas, the registry entry, the ledger measures.
**Enforcement:** barrel/import pins, generated-migration discipline,
gateway-schema pins, and the #5828 inventory naming every converted
variation. Added 2026-12-12 by #5828.

## Direct generated gateway (#7838, 2026-12-17)

Caller -> generated gateway -> service, per suprahub-SW-22. The screener
registry (`src/supra/suprares/gateway/screenerRoutes.ts`) generates
`/api/v2/screener/<operation>`, `api_screener_<operation>`,
`mcp_screener_<operation>`, OpenAPI, catalogue registration, and the
generated EquityHub sections from one field-level Zod schema per
operation. Execution is SupraFlo workflow consumed directly; DO-free
everywhere else; no legacy path, platform command, fallback, alias, or
intermediary. RJSF core with native Fluent v9 widgets/templates in the
seam (#7960): no `@rjsf/fluentui-rc` theme, no migration/northstar peer
chain, no `.npmrc` legacy-peer-deps exception — clean `npm ci` and
Docker `npm ci --omit=dev` resolve on React 19 with explicit deps.

Service completion (same slice): the service is the one
implementation — gateway translate transport to typed input and call
it; identity is the resolved userLogin parameter, never a header
read in the core; persona/audience refusal is named and enforced
server-side before the service runs. Enforcement:
`tests/screener_service_7838.test.ts` (execute-level per operation,
audience 403, header spoof, options projection, collation fixture,
regenerate) plus the thin-router inventory delegations.

E2E run leg (#8018): envelope claims declared on a gateway schema are
declared in the one strict parser too — a gateway/parser vocabulary gap
refuses every run before it starts. Delivery defaults are externalized
config + UX selection, never a hardcoded literal on a surface; coded
failures resolve in the one outcome catalog and surface by name.
Enforcement: `tests/stock_screener_v2_e2e_8018.test.ts`.

### The DO-exit adapter way (suprares-SW-DOEXIT)

SupraRes persistence adapters live in `src/supra/suprares/adapters/`, speak portable ANSI/ISO SQL only (no `INSERT OR IGNORE`/`REPLACE`, no SQLite functions, no `PRAGMA`, no runtime DDL — schema is pre-deploy), and store nothing in Durable Objects. Landed under #7530: `src/supra/suprares/adapters/d1ChallengerAdapter.ts`, `src/supra/suprares/adapters/d1GoalScenarioAdapter.ts`, `src/supra/suprares/adapters/d1ReselectionAdapter.ts`, `src/supra/suprares/adapters/d1ScreenerPresetAdapter.ts`, `src/supra/suprares/adapters/d1StrategyPolicyAdapter.ts`, `src/supra/suprares/adapters/d1StrategyReviewAdapter.ts`, `src/supra/suprares/adapters/d1StrategyWeightsAdapter.ts`.

**Enforcement:** #7533 pin (zero DO data/logic, zero SQLite-specific SQL); consumer async-ification moves callers, #7531 retires the DO adapters.

### The generated run-form way (suprares-SW-RUNFORM, #8103)

A generated form presents every field its page form data carries — picked from the operation schema, never re-declared — and the generated view projects formData to the schema's declared properties before validation, so strict additionalProperties can never refuse a submit the gateway would accept. Form data and wire body share one typed builder until the generated client lands.

**Enforcement:** tests/stock_screener_v2_run_form_8103.test.ts (AJV against the derived form schema from the real gateway schema, strict parser, dispatch-recorded run).

### The copilot-gateway home way (suprares-SW-COPILOTGATEWAY, #8127)

Options Copilot gateway live in the SupraRes gateway home, never in an agent folder: the agent is a thin think wrapper calling capability services over MCP. A gateway move preserves tool name, schema, identity gate, HITL and audit verbatim; the original is section-22 archived path-mirrored with a superseded-by marker.

**Enforcement:** `tests/options_gateway_home_8127.test.ts` (new homes exist, old homes absent + archived, zero old-path imports in src/tests).

Options Copilot tools register directly from the capability home (server.registerTool, one operations registry); a platform command class for a capability tool is legacy to remove in the same PR that touches it.

Stock Copilot gateway and tools follow the same way (#8129, 6d-1): gateway in `src/supra/suprares/gateway/stockCopilotGateway.ts`, schemas in the capability core, five direct gateway from one operations registry (catalogue, /mcp/v2, chat turn tools and SupraReg derived), scopes/HITL/synchronous execution preserved, original archived identical apart from header with a SupraOne evidence record. A tool that is not the capability's behaviour (platform remediation under a Stock name) is identify-and-filed under its owning capability program, never moved into the wrong home.

**Enforcement:** `tests/stock_copilot_gateway_home_8129.test.ts`, `tests/stock_copilot_mcp_client_activation_3721.test.ts`.

## Way: providers read, brokers execute (#8055)

Provider folders hold read-only data code; broker folders hold
account/execution distinction (execution in SupraExe, human approval
before trade). Same company twice, never one file both.
Enforcement: `tests/provider_broker_structure_pin_8055.test.ts`.

### Generated criteria form way (suprares-SW-24)

The criteria form is generated from the one filter field definition,
never hand-defined per panel. Intent: every server filter field is
editable in the client by construction, and a field added to the
vocabulary fails the parity pin until its form descriptor lands.
Determinism: deterministic. Dispatch: any. Residency: client.
Mechanism: `src/supra/suprares/components/screenerFilterFields.ts`
(one descriptor per field, `satisfies Record<keyof …Filter, …>`) +
the one generated `ScreenerCriteriaPanel`; stock/options panels are
thin bindings. Enforcement:
`tests/screener_filter_parity_8015.test.ts` (client fields == server
fields, 29 + 29; full-filter round-trip). Added 2026-12-20 by #8015.

## Options one-definition gateway (#8031, 2026-12-20)

Options operations follow the screener reference: one definition
in `src/supra/suprares/gateway/optionsRoutes.ts` generates
`/api/v2/options/screens`, `api_options_<operation>`,
`mcp_options_<operation>`, OpenAPI and catalogue. Deterministic
gateway only — nothing built for agents or Durable Objects; the
thin agent consumes the MCP gateway like any caller. Execution
delegates to the existing options engine; no new logic outside
`src/supra/`. Enforcement: `tests/supra/suprares/component/options-operation-contract.generated.contract.small.i2.test.ts`
(generated contract cases + parity, catalogue=definitions,
OpenAPI, named refusal, structure pin; the flat
`tests/options_gateway_8031.test.ts` retired on generated
equivalence, titles preserved).
OODA/hunt context way (#7743): research consumers resolve the
one PlatformContext through the SupraRes gateway barrel
(`@supra/res/gateway`); universe/sector/provider selections come
from the SupraReg catalogue and refuse named on mismatch.
No consumer constructs its own context or list; deterministic
code in `src/supra/suprares/`, routes/services delegate only,
nothing for agents/Durable Objects. Enforcement:
`tests/research_platform_context_7743.test.ts`,
`tests/suprares_structure_7743.test.ts`, census ratchet
`tests/platform_context_catalogue_census_7758.test.ts`.

### The framework gateway way (supravia-SW-11, #8167)

Options Copilot gateway declare with `defineGateway` and register
through SupraVia `registerGateways` — no hand-rolled wrapper in the
SupraRes home, gate/HITL/execution preserved verbatim, metadata
and catalogue view derived from the declaration. Enforcement:
`tests/supra/supravia/component/framework-gateway-middleware.generated.contract.small.i2.test.ts`.

### Research executor way (#8468)

Research runs execute deterministically in the SupraRes Worker
executor — never in an agent/DO, never through a Think turn or
runAgentTool. Compose via `researchExecutorForLogin`, explicit
login or fail closed; D1 is the record, R2 the blob home, SupraFlo
the stage engine, SupraTik the scheduler, SupraPub delivery only.

Never stamp a paid screen with a fixed env tenant; derive from the account row, audit env-default fallback, and refuse with named code + detail.

## Screener one definition (#8578 slice 1, 2026-12-25)

The 13 screener operations are declared once via SupraVia
`defineGateway` (`SCREENER_GATEWAY_DEFINITIONS` in
`src/supra/suprares/gateway/screenerRoutes.ts`): schema,
permission (scope/persona/audience), named
`screenerService.*` service entry, immutable
`api_screener_*` operationId. `SCREENER_OPERATIONS`, catalogue,
REST routes and MCP tools derive from the definitions; dispatch
executes `definition.service.execute`. Paths/names/scopes/
persona minimums unchanged (tasks stays tenant-minimum).

Never mask a payment-workflow start failure as quota-unavailable:
the quota code names only quota-counter causes, every other start
failure carries its exact cause under the payment-workflow code
(#8711).

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 25 file(s) under `src/supra/suprares/`
(adapters/researchPublish.ts, assets/equity, core/researchA2aDispatch.ts, core/researchExecutor.ts, core/screenerNames.ts, core/screenerOperations.ts, core/screenerPersona.ts, core/screenerSchemas.ts). Seed definitions live in `src/supra/suprares/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

## Options + goal latest/history way (#8033)

One collation for every screen kind: latest/history reads go
through `collateRunHistory` / `latestRunHistoryFromD1` in
`src/supra/suprares/core/screenerCollation.ts`, parameterized by
kind over `RUN_HISTORY_SOURCES` — never a per-screen read copy,
never a new hand-built gateway (gateway deprecated, #8523; a future
generated operation declares via SupraVia `defineGateway`).
Artifact status is consumed from the one SupraDoc vocabulary;
"generated" only with a stored key. Per-user reads fail closed
without a verified login. Enforcement:
`tests/supra/suprares/component/run-history.generated.contract.small.i2.test.ts`.

Client boundary: pure SupraRes seed definitions are consumed through `@supra/res/client` only; the server barrel `@supra/res` must never enter the client graph (blank signed-in page, #8328 invariant).

Way conformance (#8823): one definition generates every surface and drift fails `gen:check`; the generated contract suite `tests/supra/suprares/component/screener-generation.generated.contract.small.i2.test.ts` enforces screener parity, and manual census shrinks as generated residency replaces flat tests.
