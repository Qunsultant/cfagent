# SupraFlo — the workflow execution capability

SupraFlo is the workflow execution capability of SupraHub. It runs every
job family as data: a job is defined once, executed in a chosen residency,
and controlled — pause, resume, cancel, retry, replay — against one
ledger. This document is the capability account: what SupraFlo is, where
its boundary lies, what it operates, what data it keeps, how it is
secured, what it depends on, and where it stands. Programme tracking,
design detail and decision history live in their own documents, linked
from §15; the governed way of building and consuming SupraFlo is a
separate document, also linked from §15.

## Contents

| § | Section |
|---|---|
| 1 | [1. Purpose](#1-purpose) |
| 2 | [2. Boundary and ownership](#2-boundary-and-ownership) |
| 3 | [3. Concepts](#3-concepts) |
| 4 | [4. Residency](#4-residency) |
| 5 | [5. Definitions, stages and records](#5-definitions-stages-and-records) |
| 6 | [6. Operations](#6-operations) |
| 7 | [7. Delivery](#7-delivery) |
| 8 | [8. Configuration](#8-configuration) |
| 9 | [9. Security and control](#9-security-and-control) |
| 10 | [10. Execution model](#10-execution-model) |
| 11 | [11. Reference implementation and coverage](#11-reference-implementation-and-coverage) |
| 12 | [12. Directory structure](#12-directory-structure) |
| 13 | [13. Status](#13-status) |
| 14 | [14. Open items](#14-open-items) |
| 15 | [15. References](#15-references) |
| 16 | [16. Changelog](#16-changelog) |

**Index:** this table of contents is the index of this document; the
generated folder index is [`index.md`](index.md).

## 1. Purpose

SupraFlo gives the platform one way to execute work durably and
controllably. Every job family — data feeds, screening, research,
payments, publishing, platform housekeeping — runs through the same
engine, the same stage contract and the same run ledger, so an operator
learns one set of controls and one record shape for all of them. Jobs are
defined as data, not wired by hand per family: define once, run in a
chosen residency, and observe, pause, resume, cancel, retry or replay
any run from its recorded state.

The business value is uniformity with proof. Because every stage records
its inputs, outputs and counts, a run can be audited after the fact,
replayed under its pinned definition version, and verified by expected
versus actual counts rather than by a success banner. Because execution
is one capability, improvements to retry, journaling, sharding or
observability land once and apply to every job.

## 2. Boundary and ownership

| Owns | Does not own |
|---|---|
| Workflow execution: runs, stages, retry, lifecycle | Data adapters, research logic, scheduling decisions |

SupraFlo is the only executor. Its neighbours admit, schedule, carry and
record work; none of them executes it:

| Neighbour | Role at the boundary |
|---|---|
| Ingress ([`supravia.md`](supravia.md)) | Admits work through explicit routes and the one gateway |
| Execution context ([`suprawho.md`](suprawho.md)) | Carries the validated identity and context a run executes under |
| Scheduling ([`supratik.md`](supratik.md)) | Decides when work fires; SupraFlo executes what fires |
| Signals | Carry stage events and delivery notifications |
| Registry ([`suprareg.md`](suprareg.md)) | Owns registered identities, catalogues, vocabulary and step registration |
| Configuration ([`supraset.md`](supraset.md)) | Owns the one-configuration contract; SupraFlo consumes resolved values |
| Ledger ([`suprarec.md`](suprarec.md)) | Owns the one-ledger contract SupraFlo's records must satisfy |
| Publishing ([`suprapub.md`](suprapub.md)) | Owns channel outcomes and delivery evidence |
| Reporting ([`supradoc.md`](supradoc.md)) | Owns report generation; the generate stage runs its engine (`src/supra/supradoc/generateApply.ts`), and no legacy generate handler is reachable from production composition |

The capability map is [`supralab.md`](supralab.md); the consumption flow
between capabilities is
[`../architecture/enterprise/capability-flow.md`](../architecture/enterprise/capability-flow.md).
Inside SupraFlo, **j-stack** names only the core: the pipeline control
engine, the stage runner, journal ports and aspects (retry, pacing,
delivery, shape). The whole capability is never called j-stack. The
engine account is
[`../architecture/domains/agentic/j-stack-workflow-engine.md`](../architecture/domains/agentic/j-stack-workflow-engine.md).

### 2.1 Dependencies

SupraFlo depends on its neighbours for everything except execution
itself. Each dependency is consumed through the neighbour's contract;
none is re-implemented inside SupraFlo, and a missing dependency
refuses by name rather than falling back (§9).

| Dependency | What SupraFlo needs from it | If absent |
|---|---|---|
| Ingress | Admitted, validated work through explicit routes and the one gateway | Nothing dispatches; no hand-built door substitutes |
| Execution context | The validated identity and context each run executes under | The run refuses; a self-asserted identity is never accepted |
| Scheduling | The decision of when work fires | Work runs only when dispatched by another admitted cause |
| Registry | Registered identities, catalogues, vocabulary, step registration and the generated seed index | Definitions do not resolve; the run refuses by name |
| Configuration | Resolved values for every constant, default and parameter (§8) | Missing configuration refuses by name; no code default |
| Ledger | The one-ledger contract for checkpoint, run and stage records (§5) | Records do not satisfy the contract; the run has not proven itself |
| Publishing | Channel outcomes, duplicate suppression and delivery evidence (§7) | Delivery reports a named skip, never silence |
| Reporting | The report-generation engine the generate stage runs | The generate stage has no engine to run |
| Workflow runtime | The R2 host, step journal and checkpoints (§4) | The run cannot claim workflow residency or its proof |
| Database and object storage | Durable records in the database; report and format bodies in object storage (§5) | Unbound stores refuse by name |

## 3. Concepts

There are only two things in the flow — a **job** (a definition) and a
**run** (an execution). Everything else is a shape of a job, a grouping
of jobs, or the host a run executes on.

| Term | Meaning |
|---|---|
| Job | A job definition: a unit of work the engine executes, with a stage vocabulary and a node tree. A chain job's steps are jobs; a pipeline job moves data through stages |
| Family | A catalogue grouping of job definitions |
| Run | One execution instance of a job definition, caused by one task |
| Stage | A phase of a job — feed, enrich, analyze, generate, store, deliver, serve, evaluate. Coarse-grained |
| Step | A journaled unit of work within a stage — a node in the job definition's node tree. Fine-grained; the exactly-once key lives here |
| Task | An invocation that causes a run: a scheduled tick, a manual run, a conversational call. It sits outside the execution tree |
| Unit | One shard of a sharded stage, for example one symbol. A coordinate, not a minted id |

The word "workflow" is never used bare: it has three historical meanings
(the flow, the family, the host) and every bare use is ambiguous. Say
job, family, or workflow host. A generation is a report a run produces,
a transaction is a ledger record a run causes, and an evaluation record
is an artifact a stage produces — outputs and records in their own
planes, never stages. Jobs are not ACID transactions: execution is
at-least-once steps with claims, idempotency and compensation. Job
definitions are data; workflow classes and step handlers remain code.

SupraFlo's planes are the **control plane** (defines, dispatches,
claims, settles and controls stages), the **management plane**
(administers configuration, catalogue, policy and operator surfaces) and
the **data plane** (executes stages moving datasets and reports through
feed, enrich, analyze, generate, store and deliver). Improvements group
as core (engine semantics), foundations (configuration, execution
context, ledger), surfaces (catalogue and operator editing, delivery,
human-in-the-loop) and boundary (codebase and deployability limits).
The end state: jobs declare specs and parameters, and SupraFlo owns
execution, control, sharding, journaling and stage records uniformly for
current and future jobs.

## 4. Residency

Residency is where a run executes: host, driver, journal and stores.
Three mappings are implemented; there is no fourth. "R2" names both this residency and the object-storage bucket; context disambiguates.

| Residency | Host | Journal | Stores | Use |
|---|---|---|---|---|
| R1 sync-host | Scheduled-agent host | Identity journal | Database | Scheduled pipeline; low priority |
| R2 workflow | Workflow runtime, step-journaled | Workflow step journal | Database | The target residency |
| R3 in-memory | In-memory adapter host | Identity journal | In-memory | Tests only |

The workflow residency (R2) is built first, fully end-to-end to parity —
definition, dispatch, execution, journal and checkpoints, lifecycle
controls, records and ledger, observability, operator surfaces and live
proof. The sync-host residency is low priority, and no capability counts
as done on sync-host evidence. Any job must be runnable on any residency
by configuration, with R2 the preferred default.

Residency is sticky: anything started on R2 computes on R2 and never
wanders to an agent host. A stage boundary inside a workflow step is not
compliance if computation runs behind an agent stub. External-service
port calls — provider APIs, the database, object storage, messaging —
are data access, not another compute runtime. Deterministic work never
runs in an agent host; agents are thin wrappers over deterministic
services, and a workflow step calls an agent only when the stage itself
is agent-backed.

```mermaid
sequenceDiagram
    participant Door as Door (operator surface / API / schedule)
    participant Host as Workflow host (R2)
    participant Engine as Pipeline control engine
    participant Step as Stage step
    participant DB as Ledger and checkpoints (database)
    Door->>Host: dispatch run (spec + run input)
    Host->>Engine: run job definition
    Engine->>Step: invoke stage node
    Step->>DB: stage record (inputs, outputs, counts, references)
    Step-->>Engine: stage output
    Engine->>DB: checkpoint
```

## 5. Definitions, stages and records

**One definition path.** Job specs live in
`src/supra/supraflo/core/jobDefinitionCatalog.ts`, validated on load,
addressable by id and version, and are defined and stored through the
job-definition surface into the database. Registered identities, catalogues, vocabulary
and step registration belong to the registry capability (§2). Seed
definitions live with the owning capability and register in the
generated seed index; the registry seeding engine, executed by SupraFlo
at startup, is the one seeding place.

**Stages.** The stage kinds are feed, enrich, analyze, generate, store,
deliver, serve and evaluate. Every producing stage is followed by a real
store stage: recording is a stage, never a display synthesis. The
reference screening job is ten nodes — feed, enrich, analyze, generate
and deliver, each followed by its store stage — and the final store
stage verifies delivery evidence through its dataset port.

**Records.** Every stage records its own work — inputs, outputs, counts,
artifact references, timing and status — in its stage record and
checkpoint. The database is the one place for checkpoint, run and stage
records; object storage holds report and format bodies only, linked
from the database record. Analysis output never lives only in a report
payload. A run whose stage records lack counts, or whose checkpoint does
not point at stored output, has not proven itself, whatever its status
says.

**Execution modes** have four axes — concurrency, pacing, delivery and
shape — set at the definition root and overridable per node. The named
operating patterns over dispatch, residency, execution mode and
determinism are the governed ways (§15); SupraFlo executes the chosen
way.

**Lifecycle** is engine-owned on every residency: run, pause, resume,
cancel, retry, replay, rerun, restart, stop and settle. Resume continues
the same run from its checkpoint under the pinned definition version;
retry starts a new run; replay reproduces a past run or stage under its
recorded version.

## 6. Operations

The job operations — async-job lookup and identity resolution, job and
stage status and control, execution mode, scheduled goals, and the
feed, enrich, analyze, generate, deliver and pipeline-chain run, status,
list and manage families, plus feed schedule read and write — are
declared once. Each declaration carries one input schema, one
permission and one service handler; the API routes, the tool surface,
the OpenAPI description, the operation client and the registry
registration are generated from that declaration through the one
gateway, with identical names on every surface. Authored name overrides
are refused, no legacy name is grandfathered, and no alias remains.

Run and trigger operations execute through SupraFlo; reads and controls
are synchronous. Registration carries no second queue, so a declared
execution mode never double-queues. The async-jobs catalogue is one such
generated operation, preserving its route and body on both surfaces.

Startup is an operation of the capability, decoupled from health:
migration and seeding run once as startup jobs before serving, with
state and counts recorded. Liveness is synchronous and never gated;
readiness and the workflow catalogue only read recorded state and never
trigger a job, answering with a named not-ready or failed state.
Recovery of queued and stale-running async jobs rides the scheduled
stale sweep; nothing recovers on agent wake.

## 7. Delivery

Delivery is the publishing capability's one path (§2). SupraFlo runs the
deliver stage; publishing owns channel outcomes, duplicate suppression,
delivery evidence and named skips. Delivery resolves per run by
precedence — the dispatch envelope first, then settings, then
environment, then the configured default, first set wins — for one email
recipient and one messaging channel under independent toggles
(`resolveManualDelivery`). Job
definitions cannot carry their own channel enables. Absent configuration
produces a named skip state (`deliverSkipReason`), never silence.

## 8. Configuration

Configuration is the one-configuration contract (§2); SupraFlo consumes
resolved values. The rule is zero configuration in code: no constant,
definition, default or parameter lives in executable code. Code contains
logic only and reads every such value from the consolidated
configuration, seeded to the database and manageable by operators.
Missing configuration refuses by name; it never falls back to a code
default. There is one canonical definition per value and one resolution
path, with no duplicated defaults and no parallel knobs. This applies to
the engine's own internals — timeouts, residency selection,
execution-mode defaults and stage deadlines are configuration, not
literals.

## 9. Security and control

- **One permission per operation.** Every declared operation carries its
  permission in its definition; the gateway applies validation, identity,
  tenant and broker checks, limits, rate limiting, audit and error
  format once, uniformly, for every generated surface. There is no
  hand-built door beside the gateway.
- **Validated execution context.** A run executes under the validated
  context carried from ingress (§2); stage handlers receive that context,
  never a self-asserted identity. Privileged run parameters — for
  example a confirmation and role for destructive housekeeping chains —
  are stamped by the dispatch door after its authorization check and
  ride the run input into each step; a job definition cannot stamp its
  own.
- **Audit by construction.** Stage-action events are the audit trail:
  every stage execution emits its events, and the event record is the
  integrity record of what ran, when, and under which run.
- **Fail closed, by name.** Unbound stores, missing configuration and
  unresolved symbols refuse by name. Non-running states — paused,
  skipped, not ready, failed — are named and visible on the operator
  surface, never silent. Synchronous approval operations execute inline
  under their ticket, never queued behind a run.
- **No symbol-less runs.** Every run carries its resolved inputs,
  including its universe and its broker-and-mode pair per stage, so a
  run record always states what it ran over and in which mode.

## 10. Execution model

The execution model is defined once, in the design document
([`../architecture/solution/supraflo-solution.md`](../architecture/solution/supraflo-solution.md)
§3: terminology, the one execution tree per run, entity and
relationship tables, the id convention per entity, and a worked
example). This section states only the invariants the capability
account depends on; it does not restate the definition.

- **One execution tree per run.** The run is the root; the job
  instance, stage executions, step executions, events, generations,
  transactions and deliveries hang off it, and the task that caused
  the run sits outside the tree. A chain step is a nested job, which
  is the recursion in the tree.
- **One id convention.** Every generated id is colon-separated
  segments, the first segment is the type, no body contains a colon,
  and the segment count is fixed per type, so splitting is always
  unambiguous. The short id is the body; the system id is the full
  type-and-body form — one id per thing. Derived ids embed their
  ancestors' bodies, so given any id its segments resolve to the run,
  and the run resolves to its job, family and task.
- **Provider ids are derived, never raw.** Provider instance ids are
  never a raw colon-segment job or run id: every start derives
  through the one `workflowInstanceIdForJob` derivation, and delivery,
  status and ownership reads map through the same derivation.
  External ids assigned by others are stored as-is and declared by
  source; legacy formats survive only as aliases to the canonical
  form and are never minted again.

The decisions behind the model are recorded in the decision record
(§15).

## 11. Reference implementation and coverage

The stock screener is the reference implementation: it must exercise
every SupraFlo capability, and capabilities it cannot exercise are named
with their covering job.

| Capability | Stock screener | Covering job |
|---|---|---|
| Stage kinds feed, enrich, analyze, generate, store, deliver | Yes | — |
| Sharding, execution modes, per-stage controls | Yes | — |
| Checkpoints, journal, run records | Yes | — |
| Delivery channels at run end | Yes | — |
| Serve stage kind, composed and nested stages | No | Goal screen |
| Evaluate stage kind | No | Research family |
| Human-in-the-loop stage | No | Not built |
| Per-stage delivery notifications | No | Not built |

```mermaid
flowchart TB
    subgraph HUB["SupraHub"]
        subgraph CORE["Orchestration core"]
            TIK["Scheduling — when"]
            QUE["Signals"]
            FLO["SupraFlo — execution"]
        end
        subgraph JSTACK["j-stack core (inside SupraFlo)"]
            ENG["Pipeline control engine"]
            RUN["Stage runner"]
            JRN["Journal ports"]
            ASP["Aspects"]
        end
        FLO --> JSTACK
        TIK -- dispatch --> FLO
        QUE -- event and trigger --> FLO
        FLO -- stage events and delivery --> QUE
    end
```

The seven platform diagrams — component, nesting, BPMN process, UML
sequence, SupraFlo capability, Orchestration Core relationship and
SupraHub capability map — are indexed in [`supralab.md`](supralab.md);
the two diagrams in this document are the capability and sequence views
in durable form.

The bespoke screener step family still runs in the reference spec;
deleting it in favour of generic steps and ports remains outstanding.
Async-job execution has converged onto the engine; retiring the legacy
async-job row as a second ledger remains outstanding under the
one-ledger contract.

## 12. Directory structure

SupraFlo code lives under one capability root, `src/supra/supraflo/`,
in the directed shape:

```text
src/supra/supraflo/
  core/       Engine, stage contract and runner, job definitions and
              catalogue, dispatch, policy and configuration resolvers.
              Values are data, seeded and operator-manageable;
              executable code holds logic only.
  ports/      The contracts other capabilities consume: stage, journal,
              registry and host ports.
  adapters/   Stage-family executors, workflow hosts and residency
              adapters, store and delivery adapters.
  doors/      Dispatch adapters into the engine. Doors validate and
              route; they execute nothing.
  seeds/      Seed definitions, registered in the generated seed index.
  operations.ts
              The one operation declaration generating the API, tool,
              OpenAPI, client and registry surfaces.
  index.ts    The capability surface other capabilities import.
```

Job specifications are job configuration, not capability code: they stay
in the catalogue under registry discipline. Product-owned job families
stay with their owning capabilities and consume SupraFlo through its
ports and operations. SupraFlo deploys inside the single platform
Worker; a hub image bundles only its own entry.

## 13. Status

SupraFlo is the platform's executor today: feed, screening, research,
trading, payment and saga work executes on the workflow residency, the
run ledger is unified in the database, and the job operations surface is
generated from one declaration. The reference implementation exercises
the core stage kinds, sharding, execution modes, checkpoints and
delivery end to end.

What remains, in business terms: scheduled pipeline stages beyond feed
still execute on the sync host by default; scheduled-goal machinery is
still host-resident; per-family live proof on the workflow residency is
complete for feed and owed for the on-demand families; configuration
externalization is incomplete; a human-in-the-loop stage type and
per-stage delivery notifications are not built; catalogue-to-database
seeding with operator stage editing and combinatorial conformance
across controls, dispatch and execution modes are outstanding; and the standalone
codebase-boundary proof is outstanding. Programme state, priorities,
slices and remainders are tracked in the plan (§15), which is the
working record; this section states standing only.

## 14. Open items

Open items are named here so the capability account is complete;
their programme tracking, priorities and slices live in the plan
(§15), which is the working record. An item leaves this list only
when it is built and proven, not when it is filed or merged.

| Open item | Standing |
|---|---|
| Scheduled-pipeline stages beyond feed on the workflow residency | Still execute on the sync host by default (§13) |
| Scheduled-goal machinery on the workflow residency | Still host-resident (§13) |
| Per-family live proof on the workflow residency | Complete for feed; owed for the on-demand families (§13) |
| Configuration externalization | Incomplete; zero configuration in code is the rule (§8) |
| Human-in-the-loop stage type | Not built (§11) |
| Per-stage delivery notifications | Not built (§11) |
| Catalogue-to-database seeding with operator stage editing | Outstanding (§13) |
| Combinatorial conformance across controls, dispatch and execution modes | Outstanding (§13) |
| Standalone codebase-boundary proof | Outstanding (§13) |
| Bespoke screener step family retirement | Still runs in the reference spec (§11) |
| Legacy async-job row as a second ledger | Retirement outstanding under the one-ledger contract (§11) |

## 15. References

| Document | What it holds |
|---|---|
| [`../plans/supraflo-plan.md`](../plans/supraflo-plan.md) | Programme and status tracking: priorities, residency parity, slices, remainders, open rulings |
| [`../architecture/solution/supraflo-solution.md`](../architecture/solution/supraflo-solution.md) | Design: execution model in full, operational design record, composition notes |
| [`../architecture/adr/application/0040-supraflo-execution-residency-and-identity-decisions.md`](../architecture/adr/application/0040-supraflo-execution-residency-and-identity-decisions.md) | Decision record: ownership, residency, configuration, identity and control decisions |
| [`supraways/supraflo-supraway.md`](supraways/supraflo-supraway.md) | Governed ways of building, optimizing and consuming SupraFlo — a separate document, linked, never folded in |
| [`supraway.md`](supraway.md) | The way catalogue this capability's ways belong to |
| [`supralab.md`](supralab.md) | Capability map and naming |
| [`suprarec.md`](suprarec.md) | One-ledger contract |
| [`supraset.md`](supraset.md) | One-configuration contract |
| [`suprareg.md`](suprareg.md) | One-registry contract |
| [`suprapub.md`](suprapub.md) | One-delivery and publishing contract |
| [`supradoc.md`](supradoc.md) | Report-generation contract |
| [`suprawho.md`](suprawho.md) | Execution-context carrier |
| [`supravia.md`](supravia.md) | Ingress discipline |

## Data residency (#7665 slice 3)

SupraFlo data ports, D1/in-memory adapters, job-pipeline/job-run/stage/shard contracts and composition roots formerly in `src/data/` are resident under `src/supra/supraflo/{ports,adapters,core}/` (25 files). Consumers use cycle-safe per-file `@supra/flo/data/...` surfaces where loading the aggregate barrel would change module-initialisation order; originals are archived path-mirrored `.deprecated.ts` with `superseded-by:` markers. Remaining `src/data/` files outside the curated unambiguous SupraFlo set are named residue in the slice PR, not claimed resident here.

## 16. Changelog

One entry per change to this document, newest first. Earlier history is
recorded in the plan document (§15).

| Date | Change |
|---|---|
| 2026-12-31 | Data residency slice 3 (#7665): SupraFlo data ports/adapters resident in capability home; census nonResident 1779 -> 1710 across slice |
| 2026-12-31 | Interim-template defects fixed: §2.1 Dependencies and §14 Open items added, §14 Related documents renamed §15 References, changelog renumbered §16; §10 reduced to invariants with the execution-model definition held once in the design document §3 and linked, not restated |
| 2026-12-30 | Merged pointer stubs archived path-mirrored with successor markers; capability, plan, design and decision record are the only live SupraFlo documents beside the governed way document |
| 2026-12-30 | Capability document cleaned to a professional business account: purpose, boundary, concepts, residency, definitions and records, operations, delivery, configuration, security and control, execution-model invariants, coverage, structure and status. Programme tracking moved to the plan, design detail to the design document, decisions to the decision record; no inline programme, design or decision history remains, links only |
