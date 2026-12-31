# SupraFlo — the workflow execution capability

Pipeline doors Worker-resident (#8484): `createPipelineDoDoors`
(`src/supra/supraflo/doors/scheduledTasksPipelineDoors.ts`) is a
Facade composing the one env-only SupraPub store/deliver services
(workflowScreenDelivery over D1/R2) and env-only report persists
behind the `PipelineDoDoors` port. The six former Orchestrator
stub RPCs (workflow/goal screen store + deliver, pipeline
generate report, options serve summary) no longer read any DO
namespace in this file; Worker, workflow, and ScheduledAgent
hosts run the same D1/R2 path. OrchestratorAgent binding itself
stays for Think chat (#7456) — this slice exits only the
pipeline-door callers.

**Status:** Capability document, 2026-11-30. Issue: #6963.
**Capability map:** [`supralab.md`](supralab.md) (SupraLab/SupraHub naming and how the
twenty-nine capabilities relate). **One-ledger contract:** [`suprarec.md`](suprarec.md).
**One-configuration contract:** [`supraset.md`](supraset.md).
**One-registry contract:** [`suprareg.md`](suprareg.md).
**One-delivery/publishing contract:** [`suprapub.md`](suprapub.md).
**Report-generation contract:** [`supradoc.md`](supradoc.md) — SupraDoc is
SupraFlo's one report path: the `generate` stage runs the SupraDoc engine
(`src/supra/supradoc/generateApply.ts`), and no legacy generate handler is
reachable from production composition (#7174).
**Execution-context carrier:** [`suprawho.md`](suprawho.md).
**Ingress discipline:** [`supravia.md`](supravia.md).
**Ways of working:** [`supraway.md`](supraway.md); SupraFlo's governed way
document is [`supraways/supraflo-supraway.md`](supraways/supraflo-supraway.md)
— the one named exception to this consolidation: it stays a separate governed
way document and is not folded into this capability document.
**Execution-tree slice:** [Execution model (one tree, one id convention)](#14-execution-model-one-tree-one-id-convention) below.
**Program tracking:** [R2 parity programme](#15-r2-parity-programme) below (#6783).
**Engine account (linked neighbour):**
[`../architecture/agentic/j-stack-workflow-engine.md`](../architecture/domains/agentic/j-stack-workflow-engine.md).

This document is the full account of SupraFlo promoted from the Execution Model
Diagram report. Claims are verified against main as of 2026-11-30; anything not
landed is marked with its issue.


Residency (#8141, owner SupraFlo-first 2026-12-30): the async-jobs catalogue hand route (`src/api/v2/routes/suprafloRoutes.ts`, archived path-mirrored) and hand MCP tool `flo_async_jobs_catalogue` are the generated `async_jobs_catalogue` operation in `src/supra/supraflo/operations.ts` — GET `/api/v2/flo/async-jobs` and catalogue body preserved, MCP name `mcp_flo_async_jobs_catalogue`. Generate-not-delete; served surface preserved.

## Contents

| § | Section |
|---|---|
| 1 | [1. Ownership (owner decision 2026-12-22)](#1-ownership-owner-decision-2026-12-22) |
| 2 | [2. What SupraFlo is](#2-what-supraflo-is) |
| 3 | [3. Residency — where a run executes](#3-residency-where-a-run-executes) |
| 4 | [4. Definitions, stages, records](#4-definitions-stages-records) |
| 5 | [5. Delivery](#5-delivery) |
| 6 | [6. Configuration](#6-configuration) |
| 7 | [7. Reference implementation and coverage](#7-reference-implementation-and-coverage) |
| 8 | [8. Standalone boundary](#8-standalone-boundary) |
| 9 | [9. Diagrams](#9-diagrams) |
| 10 | [10. Competitor-parity priorities (W1–W10, workflow-runtime first)](#10-competitor-parity-priorities-w1w10-workflow-runtime-first) |
| 11 | [11. Grouping and planes](#11-grouping-and-planes) |
| 12 | [12. Directory structure](#12-directory-structure) |
| 13 | [13. Operational notes and conformance deltas](#13-operational-notes-and-conformance-deltas) |
| 13.1 | &nbsp;&nbsp;[13.1 Startup gate liveness/readiness (#7654/#7857/#7882)](#131-startup-gate-livenessreadiness-765478577882) |
| 13.2 | &nbsp;&nbsp;[13.2 Per-hub Docker image (Dockerfile.hub, #7879)](#132-per-hub-docker-image-dockerfilehub-7879) |
| 13.3 | &nbsp;&nbsp;[13.3 onStart evacuation (#7893)](#133-onstart-evacuation-7893) |
| 13.4 | &nbsp;&nbsp;[13.4 Direct generated doors (#7838, 2026-12-17)](#134-direct-generated-doors-7838-2026-12-17) |
| 13.5 | &nbsp;&nbsp;[13.5 Login OOM bounding, minimal (#7916)](#135-login-oom-bounding-minimal-7916) |
| 13.6 | &nbsp;&nbsp;[13.6 Remaining MOVE census + seeds/config shape (#7948/#8208, 2026-12-23)](#136-remaining-move-census-seedsconfig-shape-79488208-2026-12-23) |
| 13.7 | &nbsp;&nbsp;[13.7 Conformance completion (#8446) — import-path/consumption only, semantics unchanged.](#137-conformance-completion-8446-import-pathconsumption-only-semantics-unchanged) |
| 13.8 | &nbsp;&nbsp;[13.8 #8436 Clean+reseed chain execution (2026-12-24)](#138-8436-cleanreseed-chain-execution-2026-12-24) |
| 13.9 | &nbsp;&nbsp;[13.9 Seeding conformance delta (#7827, #8070 successor)](#139-seeding-conformance-delta-7827-8070-successor) |
| 13.10 | &nbsp;&nbsp;[13.10 JOB operations through the one gateway (#7793, PR #8027)](#1310-job-operations-through-the-one-gateway-7793-pr-8027) |
| 14 | [14. Execution model (one tree, one id convention)](#14-execution-model-one-tree-one-id-convention) |
| 14.1 | &nbsp;&nbsp;[14.1 SupraFlo execution model: one tree, one id convention](#141-supraflo-execution-model-one-tree-one-id-convention) |
| 14.2 | &nbsp;&nbsp;[14.2 Why so many terms — and the collapse](#142-why-so-many-terms-and-the-collapse) |
| 14.3 | &nbsp;&nbsp;[14.3 The model — one execution tree per run](#143-the-model-one-execution-tree-per-run) |
| 14.4 | &nbsp;&nbsp;[14.4 Why generation, transaction, and evaluation are not stages](#144-why-generation-transaction-and-evaluation-are-not-stages) |
| 14.5 | &nbsp;&nbsp;[14.5 Relationship table](#145-relationship-table) |
| 14.6 | &nbsp;&nbsp;[14.6 The id convention](#146-the-id-convention) |
| 14.7 | &nbsp;&nbsp;[14.7 Worked example — one stockscreen](#147-worked-example-one-stockscreen) |
| 14.8 | &nbsp;&nbsp;[14.8 Open rulings](#148-open-rulings) |
| 14.9 | &nbsp;&nbsp;[14.9 Unsurfaced-work gaps (filed 2026-11-17)](#149-unsurfaced-work-gaps-filed-2026-11-17) |
| 15 | [15. R2 parity programme](#15-r2-parity-programme) |
| 15.1 | &nbsp;&nbsp;[15.1 SupraFlo R2 parity](#151-supraflo-r2-parity) |
| 15.2 | &nbsp;&nbsp;[15.2 What this is](#152-what-this-is) |
| 15.3 | &nbsp;&nbsp;[15.3 Current state](#153-current-state) |
| 15.4 | &nbsp;&nbsp;[15.4 Job inventory](#154-job-inventory) |
| 15.5 | &nbsp;&nbsp;[15.5 Done test (per family, per the directive checklist)](#155-done-test-per-family-per-the-directive-checklist) |
| 15.6 | &nbsp;&nbsp;[15.6 Slices](#156-slices) |
| 15.7 | &nbsp;&nbsp;[15.7 Scope](#157-scope) |
| 15.8 | &nbsp;&nbsp;[15.8 Related](#158-related) |
| 15.9 | &nbsp;&nbsp;[15.9 Ownership](#159-ownership) |
| 16 | [16. Changelog](#16-changelog) |

**Index:** this table of contents is the index of this document; the generated folder index is [`index.md`](index.md). The governed way document is separate: [`supraways/supraflo-supraway.md`](supraways/supraflo-supraway.md).

## 1. Ownership (owner decision 2026-12-22)

| Owns                                               | Does not own                                        |
| -------------------------------------------------- | --------------------------------------------------- |
| Workflow execution: runs, stages, retry, lifecycle | Data adapters, research logic, scheduling decisions |

Consumption flow: [`../architecture/enterprise/capability-flow.md`](../architecture/enterprise/capability-flow.md). Provider/broker homes and data modes: [`../architecture/solution/supratap-solution.md`](../architecture/solution/supratap-solution.md).

## 2. What SupraFlo is

SupraFlo is the entire workflow capability of SupraHub: durable, controllable
execution of every job family as data — define once, run in a chosen residency,
pause/resume/cancel/retry/replay with one ledger (`supralab.md` §2; the ledger
contract is SupraRec's, [`suprarec.md`](suprarec.md)).

- **j-stack** names only the core inside SupraFlo: the `JobPipelineControl`
  engine (`src/supra/supraflo/core/jobPipelineEngine.ts`, slice 8 #7948), the stage runner
  (`src/supra/supraflo/core/stageRunnerPlan.ts`, `stageRunnerCheckpoint.ts`, slice 2 #7948), journal
  ports, and aspects (retry, observability hooks). The whole capability is never
  called j-stack.
- SupraFlo is the **only executor**. SupraVia admits work through explicit
  routes and doors ([`supravia.md`](supravia.md)); SupraWho carries the
  validated execution context ([`suprawho.md`](suprawho.md)); SupraTik decides
  when work fires ([`supratik.md`](supratik.md)); SupraQue carries signals;
  none of those executes.
  A workflow step must not call an agent unless the stage itself is
  agent-backed (owner rule 2026-11-27; enforced registry-wide since #6699,
  `tests/workflow_residency_no_agent_calls_6699.test.ts`).
- Jobs are not ACID transactions: at-least-once steps with claims/idempotency
  and compensation. Jobs are definable as data through the catalog/definition
  store; workflow classes and step handlers remain code.

```mermaid
flowchart TB
    subgraph HUB["SupraHub"]
        subgraph CORE["Orchestration Core"]
            TIK["SupraTik — when"]
            QUE["SupraQue — signals"]
            FLO["SupraFlo — execution"]
        end
        subgraph JSTACK["j-stack core (inside SupraFlo)"]
            ENG["JobPipelineControl engine"]
            RUN["Stage runner"]
            JRN["Journal ports"]
            ASP["Aspects"]
        end
        FLO --> JSTACK
        TIK -- dispatch --> FLO
        QUE -- event/trigger --> FLO
        FLO -- stage events/delivery --> QUE
    end
```

## 3. Residency — where a run executes

Residency is where a run executes: host + driver + journal + stores. Three
implemented mappings:

| Residency    | Host                                                   | Journal               | Stores    | Use                                    |
| ------------ | ------------------------------------------------------ | --------------------- | --------- | -------------------------------------- |
| R1 sync-host | ScheduledAgent Durable Object                          | identity journal      | D1        | scheduled pipeline today; low priority |
| R2 workflow  | `JobPipelineWorkflow` (Cloudflare Workflow, `step.do`) | workflow step journal | D1        | **the target residency**               |
| R3 in-memory | in-memory adapter host                                 | identity journal      | in-memory | tests only                             |

There is no R4. "R2" names both this residency and the R2 blob-storage bucket;
context disambiguates.

**Directive (owner, 2026-11-27):** build residency for one host first — the
workflow runtime (R2) — fully end-to-end to parity (definition, dispatch,
execution, journal/checkpoints, lifecycle controls, SupraRec records/ledger,
observability, UX/API/MCP surfaces, live proof). R1/DO residency is low
priority; no capability counts as done on R1 evidence. Any job must be runnable
on any residency by configuration, with R2 the preferred default.

**R2 stays R2 (owner, 2026-11-29):** anything started on R2 computes on R2 and
never wanders to a Durable Object. A stage boundary inside `step.do()` is not
compliance if computation runs in a DO behind an agent stub. External-service
port calls (broker APIs, D1, R2 bucket, Slack/email) are data access, not
another compute runtime. `ScreenerScreenWorkflow` was retired under this rule
(#6836); manual screens dispatch through `JobPipelineWorkflow` on the one
spec/run-input carrier.

```mermaid
sequenceDiagram
    participant Door as Door (UX / API / MCP / schedule)
    participant Host as JobPipelineWorkflow (R2)
    participant Engine as JobPipelineControl
    participant Step as Stage step (step.do)
    participant D1 as SupraRec ledger/checkpoints (D1)
    Door->>Host: dispatch run (spec + run input)
    Host->>Engine: run job definition
    Engine->>Step: invoke stage node
    Step->>D1: stage record (inputs/outputs/counts/refs)
    Step-->>Engine: stage output
    Engine->>D1: checkpoint (StageUnitCheckpoint)
```

## 4. Definitions, stages, records

- **One definition path.** Job specs live in
  `src/supra/supraflo/core/jobDefinitionCatalog.ts` (validated on load, addressable by id +
  version) and are defined/stored through the job-definition API into D1.
  Registered identities, catalogues, vocabulary/pickers, and step registration
  are SupraReg's contract ([`suprareg.md`](suprareg.md)). Catalogue→D1 seeding
  and UX stage editing are #6897 (open).
- **Stage kinds:** feed, enrich, analyze, generate, store, deliver, serve,
  evaluate. Every producing stage is followed by a real `store.apply` stage
  (#6833): recording is a stage, never a display synthesis. The stock screener
  spec v4 is ten nodes: feed→store→enrich→store→analyze→store→generate→store→
  deliver→store (#6895 added deliver→store, which verifies delivery evidence
  through its D1 dataset port).
- **Every stage records its own work** — inputs, outputs, counts, artifact
  refs, timing, status — in its stage record/checkpoint. SupraFlo writes those
  records; SupraRec owns the one-ledger contract they must satisfy
  ([`suprarec.md`](suprarec.md)): D1 is the one place for checkpoint/run/stage
  records, and the R2 bucket holds report/format bodies only, linked from D1.
  Analysis output must not live only in the report payload.
- **Execution tree and ids:** [Execution model](#14-execution-model-one-tree-one-id-convention) below — one tree
  per run, colon-segment ids, stage identity from the platform execution-tree
  convention.
  Provider instance ids are never a raw colon-segment job/run id:
  every start derives through the one `workflowInstanceIdForJob`
  derivation (`screen-` for screener jobs, `pay-` via
  `paymentWorkflowInstanceId` for payment runs, #8988; already-safe
  payment run ids address themselves), and delivery/status/ownership
  reads map through the same derivation.
- **Exec modes** have four axes — concurrency, pacing, delivery, shape — set at
  the definition root and overridable per node
  (`src/services/jobPipelineConfig.ts`). The named operating-pattern catalogue
  over dispatch/residency/exec-mode/determinism variations is SupraWay
  ([`supraway.md`](supraway.md)); SupraFlo executes the chosen way.
  Combinatorial conformance across controls × dispatch × exec modes is #6910
  (open).
- **Lifecycle** is engine-owned on every residency: run, pause, resume, cancel,
  retry, replay, rerun, restart, stop, settle. Resume continues the same run
  from its checkpoint under the pinned definition version; retry starts a new
  run; replay reproduces a past run/stage under its recorded version.
- **Human-in-the-loop:** the stage runner has no human-wait invocation mode
  today; an engine-level HITL stage type is #6844 (open, filed only).

## 5. Delivery

Delivery is SupraPub's one publishing path ([`suprapub.md`](suprapub.md)).
SupraFlo runs the deliver stage; SupraPub owns channel outcomes, duplicate
suppression, deliver→store evidence, and named skips. Delivery resolves per
run by precedence — envelope (door/schedule payload) > settings > env >
default, first set wins — for one email recipient and one Slack channel under
independent toggles (`resolveManualDelivery`, `src/supra/supraflo/config/pipelinePolicy.ts`).
Job definitions cannot carry their own channel enables. Absent configuration
produces a named skip state (`deliverSkipReason`), never silence. Per-stage
delivery notifications are #6896 (open).

## 6. Configuration

Configuration is SupraSet's one-configuration contract
([`supraset.md`](supraset.md)); SupraFlo consumes resolved values.

**Rule (owner, 2026-11-30): zero config in code.** No configuration constant,
definition, default, or parameter may live in executable code; code contains
logic only and reads every such value from the consolidated config
directory/data layer, seeded to D1 and UX-manageable. Missing configuration
refuses by name; it never falls back to a code default. One canonical
definition per value, one resolution path, no duplicated defaults.

**Today (verified):** configuration is spread across ~9 files plus D1 settings
and env vars; externalization is incomplete (#6755 open; #6756 covered by
#6799; #6757 landed — the shard timeout is retired onto the stage-deadline
knob). Consolidation into one directory with a zero-config-in-code census pin is
programme #6899 (open).

## 7. Reference implementation and coverage

The **stock screener** (`screener`/`stockscr`) is the reference implementation
(#6899): it must exercise every SupraFlo capability, and capabilities it cannot
exercise are named with their covering job.

| Capability                                             | Stock screener | Covering job / issue                                                    |
| ------------------------------------------------------ | -------------- | ----------------------------------------------------------------------- |
| Stage kinds feed/enrich/analyze/generate/store/deliver | yes            | generate runs the SupraDoc engine ([`supradoc.md`](supradoc.md), #7174) |
| Sharding, exec modes, per-stage controls               | yes            | —                                                                       |
| Checkpoints/journal/run records                        | yes            | —                                                                       |
| Delivery channels at run end                           | yes            | —                                                                       |
| serve stage kind, composed/nested stages               | no             | goal screen (`goalScreen`)                                              |
| evaluate stage kind                                    | no             | research/OODA family                                                    |
| HITL stage                                             | no             | #6844 (not built)                                                       |
| Per-stage delivery notifications                       | no             | #6896 (not built)                                                       |

The bespoke screener step family (`enrich.screener`/`analyze.screener`) still
runs in the spec; deleting it in favour of generic steps/ports is #5828 (open).
Async-job execution converged onto the engine via #6554; retiring the
`mas_async_jobs` row as a second ledger is #5769 (open) under SupraRec's
one-ledger contract.

## 8. Standalone boundary

SupraFlo code is converging into the home (slices 1-4, 6-8 #7948;
remainder itemized in `docs/plans/supraflo-migration-7948-census.md`) and deploys only inside the
single Worker. One codebase boundary with SupraHub-common dependencies only,
proven by a standalone Worker deployment of the stock screener, is #6900
(open; blocked on #6899 and #5828).

## 9. Diagrams

The seven report diagrams are indexed in `supralab.md` §6 (component, nesting,
BPMN process, UML sequence, SupraFlo capability, Orchestration Core
relationship, SupraHub capability map). The two diagrams in §2–§3 above are
the capability and sequence views in durable form.

## 10. Competitor-parity priorities (W1–W10, workflow-runtime first)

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

## 11. Grouping and planes

SupraFlo improvements group as: **core** (engine semantics — execution, stage control, exec modes), **foundations** (substrate the core depends on — configuration, execution context, ledger), **surfaces** (where operators touch it — catalogue/UX editing, delivery, HITL), and **boundary** (codebase/deployability limits).

SupraFlo planes: the **control plane** defines, dispatches, claims, settles, and controls stages; the **management plane** administers configuration, catalogue, policy, and UX; the **data plane** executes stages moving datasets and reports through feed → enrich → analyze → generate → store → deliver.

End state: jobs declare specs and parameters; SupraFlo owns execution, control, sharding, journaling, and stage records uniformly for current and future jobs.

## 12. Directory structure

SupraFlo code lives under one capability root, `src/supra/supraflo/` (capability-first, inside the SupraHub boundary; #6900 owns the standalone-deployability proof):

```
src/supra/supraflo/
  config/      Capability configuration: policy defaults/resolver, mode validation,
               timeouts, residency selection, execution-mode defaults.
               Values are data (SupraSet), seeded to D1 and UX-manageable;
               executable code holds logic only.
  engine/      j-stack core: JobPipelineControl, stage runner, journal ports,
               aspects (retry, pacing, delivery, shape).
  stages/      Stage contract, stage registries, generic steps
               (feed/enrich/analyze/generate/store/deliver), stage control ops.
  residency/   Hosts and residency adapters: R1 sync-host, R2 workflow,
               R3 in-memory; workflow instance seam.
  records/     Stage records, checkpoints, run ledger projection (SupraRec
               interface; D1 canonical, R2 bucket for bodies).
  doors/       Dispatch doors into the engine: chat, MCP, API, schedule
               adapters. Doors validate and route; they execute nothing.
  index.ts     The capability surface other capabilities import.
```

Current mapping (migration is per-slice; new SupraFlo code lands in this structure, existing code moves as its slice lands): `config/` is populated (pipeline policy, job-pipeline config, feed timeouts/residency, screener execution mode, quota policy). `adapters/` holds the stage transport/consumers since #7948 slice 3 (stageQueueTransport, stageBoundaryEmitter, stageReportConsumer/Production, stageTabularConsumer, stageRunnerCheckpointAdapter), since #7948 slice 4 the workflow classes (jobPipelineWorkflow, paymentWorkflow, sagaWorkflow, discreteJobWorkflow, portThinkWorkflow; bindings/class_names unchanged, `src/server/exports.ts` re-exports same names, no barrel re-export of the classes), and since #7948 slice 5 the workflow residency adapters (cfWorkflowAdapter, createWorkflowPorts, inMemoryWorkflowAdapter, workflowInstanceSeam, runBridge); slices 1-2 put the pure stage engine and stage contract in `core/`+`ports/`, slice 5 adds pipeline/scheduledTasksPipeline/workflowCatalog/envStrings/blocks to `core/`, pipelineTick/scheduledTasksPipelineDoors to `doors/` (pipelineDispatcher moved `doors/` → `core/` in #7614 architecture conformance: deterministic dispatch body, consumers via `@supra/flo/gateway-operations`), and legRegistry/plannerPort/workflowCommandEnvelope to `ports/`; since #7948 slice 6, `core/` also holds shardJobs (shard.execute planning/advance), `adapters/` storePipelineJobs (generic store.apply engine stage), and `doors/` supraFloJobs (unified submit/ID door), moved from `src/services/`; the 11 product-owned `src/services/*Jobs.ts` families stay with their owning lanes. Legacy sweep (#7948 slice 7): zero-caller screenerWorkflow/screenerWorkflowFlow deprecated workflows archived path-mirrored under `archive/src/workflows/`; 10 DO classes remain bound with production callers (none zero-caller), slice 8 archives the zero-prod-importer deprecated set (remainder filed #8142). since #7948 slice 8, `engine/` is `core/jobPipelineEngine.ts` + `jobPipelineControlFactory.ts` and `stages/` is `core/jobPipelineSteps.ts` + analyze/chain/generate/options `*PipelineJobs` in `adapters/` (enrich/research/screener/optionsChain families remain, filed #8140); `residency/` remainder is product workflow semantics in `src/workflows/` and the ScheduledAgent host; `records/` to the run-ledger and checkpoint stores in `src/data/`. Job specifications are job configuration, not capability code: they stay in the catalogue (`src/supra/supraflo/core/jobDefinitionCatalog.ts`) under SupraReg discipline.

## 13. Operational notes and conformance deltas


### 13.1 Startup gate liveness/readiness (#7654/#7857/#7882)

Zero coupling: migration+seeding run ONCE as startup jobs before
serve (token-guarded trigger / scheduled first tick, single-flight,
stage-logged with counts+timing, bounded per-stage timeout failing
by name); state+counts recorded in D1. Liveness `/api/v2/health`
is synchronous and never gated; readiness `/api/v2/health/ready`
and the workflow catalogue only READ recorded state, never trigger
a job (named 503 `STARTUP_GATE_NOT_READY`/`STARTUP_GATE_FAILED`).
The Docker entrypoint is migrate/env/start only — no readiness
poll loop. Operator switch: SupraSet global family `startupGate`
(`startupGate.enabled`, Platform Admin > Engine Tuning) >
`STARTUP_GATE_ENABLED` env > `environment.config.json`
`defaults.startupGate.enabled` (default on); disabled readiness
reports state `disabled` and jobs never run. Timeout values remain
externalized in `defaults.startupGate` with `STARTUP_GATE_*` env
overrides.

### 13.2 Per-hub Docker image (Dockerfile.hub, #7879)

A hub worker image bundles only its entry: `Dockerfile.hub` is
parameterized by `HUB_CONFIG` (the hub wrangler config) and
`HUB_PORT`; the build stage runs `wrangler deploy --dry-run` to
bundle the entry, and the runtime image carries only `bundle/` +
the generated `wrangler.hub.jsonc` + production deps — never the
whole platform source/docs/dist tree the suprahub `Dockerfile`
copies. Compose `tekhub` builds it with
`HUB_CONFIG=wrangler.tekhub.jsonc`, `HUB_PORT=8788`; suprahub keeps
the platform image. Per-hub bundle budgets live in
`config/hub-image.json`; runtime contents are pinned by
`tests/supra/supraops/component/docker-workerd-optional.generated.contract.small.i2.test.ts`. Measured tekhub bundle:
5,013 KiB (gzip 937 KiB), runtime payload ~5.0 MB.

### 13.3 onStart evacuation (#7893)

Research stage deps (#7895): `researchWorkflowStageDeps` composes
the D1 research task ledger alongside the research store ports and
fails closed when either is unbound; SupraFlo executes the stages,
the ledger record lives in D1 under SupraRec.

Async-job queued recovery and stale-running recovery ride the
stored-schedule stale sweep (`sweepStaleAsyncJobs`, #6503) — the
SupraFlo service trigger. They no longer run as agent onStart wake
legs (Orchestrator evacuated in #7893; ScheduledAgent #7894,
ResearchAgent #7895). Nothing recovers on wake; the pin
`tests/agent_onstart_empty_7893.test.ts` keeps agent lifecycle
empty. Each recovery leg is best-effort inside the sweep; the next
scheduled tick retries.

### 13.4 Direct generated doors (#7838, 2026-12-17)

Caller -> generated door -> service, per suprahub-SW-22. The screener
registry (`src/supra/suprares/doors/screenerRoutes.ts`) generates
`/api/v2/screener/<operation>`, `api_screener_<operation>`,
`mcp_screener_<operation>`, OpenAPI, catalogue registration, and the
generated EquityHub sections from one field-level Zod schema per
operation. Execution is SupraFlo workflow consumed directly; DO-free
everywhere else; no legacy path, platform command, fallback, alias, or
intermediary. RJSF core with native Fluent v9 widgets/templates in the
seam (#7960): no `@rjsf/fluentui-rc` theme, no migration/northstar peer
chain, no `.npmrc` legacy-peer-deps exception — clean `npm ci` and
Docker `npm ci --omit=dev` resolve on React 19 with explicit deps.

**DO-exit D1 adapters (#7530):** `src/supra/supraflo/adapters/d1CancelPreviewAdapter.ts` landed in the capability home as portable ANSI SQL D1 adapters (no runtime DDL, no SQLite-specific SQL; census `docs/architecture/domains/data/do-adapter-census-7530.md`). Consumers move off the DO adapters in the consumer async-ification slice; until then these adapters are landed-but-not-yet-consumed, not a completed migration.

**Screener legacy exit (#7949):** Startup-gate paths are reconformed to the conforming screener doors (#7949 legacy exit); retired screener spellings are no longer gated because they no longer exist.

### 13.5 Login OOM bounding, minimal (#7916)

Startup gate switch reads one setting key (`getSetting`), never load-all; seeding definitions count is COUNT(\*) via `countDefinitions`.

### 13.6 Remaining MOVE census + seeds/config shape (#7948/#8208, 2026-12-23)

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

### 13.7 Conformance completion (#8446) — import-path/consumption only, semantics unchanged.

Research DO exit (#8468): research execution is the SupraRes Worker executor; this capability consumes it through doors/ports only, no ResearchAgent DO/binding/Think turn.
Payments ledger/audit/meter/saga leg (#8482, partial): saga audit
writes through the SupraLin audit door in-process over D1, blocking
(awaited, throws on failure — never fire-and-forget); cfpay ledger
and PaymentsAgent ledger clients dispatch in-process to the existing
agentic-payments handler over D1 under the service identity (ledger
gate unchanged); meter usage invokes the meter handler in-process.
Zero OrchestratorAgent stub references in the touched files. Binding
stays: privacy/queue/platform/payments.ts stub legs of #8482 remain.

### 13.8 #8436 Clean+reseed chain execution (2026-12-24)

SupraFlo executes the SupraReg `suprareg-clean-reseed` chain
(R2) through the one step registry: `clean.run` and
`verify.run` register beside the existing `seed.run` in
`registerSeedingStep` (`migrate.run` removed #8439/#8440); the definition is seeded
in the catalogue (53 definitions) and ensured on both host
ensure paths like migration/seeding, schedule disabled.
Door-stamped run params (confirmation + role, stamped by the
run door after its platform-admin check) ride the existing
runInputs.params carrier through dispatch and the workflow
payload into each step's ctx.params; the pre-clean census
rides the step hand-off to verify. No new engine, scheduler,
or residency: SupraTik never fires it.

### 13.9 Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 49 file(s) under `src/supra/supraflo/`
(adapters/chainPipelineJobs.ts, adapters/inMemoryWorkflowAdapter.ts, adapters/optionsChainPipelineJobs.ts, adapters/optionsPipelineJobs.ts, adapters/optionsWorkflowHost.ts, adapters/researchPipelineJobs.ts, adapters/researchWorkflowHost.ts, adapters/screenerPipelineJobs.ts). Seed definitions live in `src/supra/supraflo/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

SupraSoc tenant administration is synchronous as `mcp_soc_manage_tenants` (#7793); the legacy `manage_tenants` name is retired from the synchronous classification.

### 13.10 JOB operations through the one gateway (#7793, PR #8027)

The 36 job operations — async-job lookup and identity resolution, job and
stage status/control, execution mode, scheduled goals, and the
feed/enrich/analyze/generate/deliver/pipeline-chain run/status/list/manage
families plus feed schedule get/set — are declared once in
`src/supra/supraflo/operations.ts`. Each declaration carries one Zod input
schema, one permission, and one service handler from
`src/supra/supraflo/core/jobOperations/`; the existing generator derives
`api_flo_<operation>` and `mcp_flo_<operation>` with identical remainders,
the `/api/v2/flo/...` routes through the one Hono gateway, the MCP tools,
OpenAPI, the operation client, and the SupraReg registration. Authored name
overrides are refused by the definition helper; no legacy name is
grandfathered and no alias remains. The nine hand-written command files
that previously served these operations are archived path-mirrored under
`archive/` with `superseded-by` markers; consumers (chat-turn tools,
prompts, feed dispatch payload, registry projection) name the generated
`mcp_flo_*` surface. Six run operations and scheduled-goal triggering keep
supraflo execution mode; the rest are synchronous, and the synchronous-tool
set in `core/asyncJobModes.ts` names all 36 so none is wrapper-queued.

---

## 14. Execution model (one tree, one id convention)

Consolidated 2026-12-30 (#8141): the former `docs/supra/supraflo-exe.md` is folded losslessly into this section; that file remains as a pointer stub so inbound links stay valid. Content below is the former document, headings demoted one level.

### 14.1 SupraFlo execution model: one tree, one id convention

**Location:** `docs/supra/supraflo-exe.md` (renamed from `docs/architecture/domains/application/execution-model.md`, #6963)
**Capability:** SupraFlo — this document covers the execution-tree and id-convention slice only; the full capability account is [`supraflo.md`](supraflo.md) (this section).
**Status:** PROPOSED — the terminology collapse (§14.2) remains proposed; the uniform id convention (§14.6) was ADOPTED 2026-11-17. Verified facts (code on main, ruled short ids) are marked as such; everything else is proposed.
**Related:** #5175 (standardize run/transaction ids — the design record), #4774 (chain short ids; PR #5173 implements the pre-uniform shapes), #5109 (research onto the engine), #4808 (per-node execution tree), `docs/architecture/domains/data/data-model.md` (the data model), `docs/architecture/domains/application/screener.md` (the screener capability), `docs/architecture/domains/application/api-mcp.md` (the API/MCP surface).

---

### 14.2 Why so many terms — and the collapse

The platform grew five words for one thing. Each lane and feature named its own thing — the options chain, the feed pipeline, ThinkWorkflow, the job definition — and nobody collapsed them. The catalog, the engine, and the hosts each kept their own vocabulary. The result is bloat: a reader must learn five terms before they can ask what a run is.

The collapse: **there are only two things in the flow — a Job (a definition) and a Run (an execution).** Everything else is a shape of a job, a grouping of jobs, or the host a run executes on.

| Term (as used) | What it actually is | Survives? | Use instead |
|---|---|---|---|
| Job | A job definition: a unit of work the engine executes (`defineJob` + `runJob`), with a stage vocabulary and a node tree. | Yes | — |
| Chain | A job whose steps are jobs (nested / composed). The options chain and the feed chain are jobs of this shape. | No, as a separate entity | "chain job" (a shape of job) |
| Pipeline | A job that moves data through stages. A feed pipeline is a job in the feed chain; the research pipeline is a job. | No, as a separate entity | "pipeline job" (a shape of job) |
| Workflow (the flow) | The execution flow of a job. | No | "job" |
| Workflow (the family) | A catalog family. | No | "family" |
| Workflow (the host) | A ThinkWorkflow durable host instance (`ScreenerScreenWorkflow`, `JobPipelineWorkflow`, …). | Yes, as "ThinkWorkflow host" | Never bare "workflow" |
| Run | One execution instance of a job. | Yes | — |
| Family | A catalog grouping of job definitions (`stock-screener`, `options-screener`, …). | Yes | — |
| Stage | A phase of a job (`feed`, `gather`, `analysis`, `store`, `serve`, `deliver`). Coarse-grained. | Yes | — |
| Step | A journaled unit of work within a stage — a node in the job definition's node tree. Fine-grained; the exactly-once key lives here. | Yes | — |
| Task | An invocation that *causes* a run: a scheduled tick, a manual Run now, a Copilot call, a goal-leg invocation. | Yes | — (it sits outside the tree, see §14.3) |
| Generation | A report generation produced by a run. | Yes, as an output | — (not a phase, see §14.4) |
| Transaction | A payment / ledger entry caused by a run. | Yes, as a record | — (not a phase, see §14.4) |
| Evaluation | The word names two things: the `evaluate-later` stage AND the evaluation record it produces. | Split | Stage: `evaluate-later`. Artifact: "evaluation record" |
| Event | A CloudEvents record of a stage action (start / end). The trail, not the work. | Yes | — |
| Trace entry | One iteration of a loop (e.g. OODA per candidate) inside a stage. | Yes | — |
| Delivery | One delivery of a run's output to a destination. | Yes | — |
| Unit | One shard of a sharded stage (one symbol). | Yes, as a coordinate | Not a minted id — it is a segment of a stage id |
| Level | A node kind in the tree (`chain`, `pipe`, `wf`, `job`, `stage`, `unit`, `task`, `run`, `txn`). | Yes, as the taxonomy | — |

**Rule: never say "workflow" bare.** Always "ThinkWorkflow host", "job", or "family". The word has three historical meanings and every bare use is ambiguous.

**Stage vs step vs task, in one line:** a stage is a *phase* (coarse), a step is a *journaled work unit* inside a stage (fine), a task is the *cause* of a run (outside the tree). They are three different levels, not three words for one thing.

---

### 14.3 The model — one execution tree per run

One tree per run. The run is the root; everything else hangs off it or causes it.

```mermaid
flowchart TB
    FAM["Family<br/>chain:stockscr"]
    JOBDEF["Job definition<br/>job:screener"]
    TASK["Task<br/>task:.. / sched:.. / job:.."]
    RUN["Run<br/>run:m9x2k-2"]
    JOB["Job instance<br/>screener:m9x2k-2"]
    STAGE["Stage execution<br/>stage:m9x2k-2:feed:AAPL"]
    STEP["Step execution<br/>step:m9x2k-2:feed:0:AAPL:-"]
    EVENT["Event<br/>event:m9x2k-2:feed:AAPL:start:..."]
    TRACE["Trace entry<br/>trace:m9x2k-1:ooda:observe:2"]
    GEN["Generation<br/>gen:m9x2k-2"]
    TXN["Transaction<br/>pay:a1b2c3d4"]
    DELIV["Delivery<br/>delivery:m9x2k-2:slack-C12345"]
    WF["ThinkWorkflow host<br/>instanceId (recognized)"]

    FAM --> JOBDEF
    JOBDEF --> RUN
    TASK --> RUN
    RUN --> JOB
    JOB --> STAGE
    STAGE --> STEP
    STAGE --> EVENT
    STAGE --> TRACE
    RUN --> GEN
    RUN --> TXN
    RUN --> DELIV
    RUN --> WF
    STEP -. "a chain step IS a nested job" .-> JOB
```

| Entity | Id | What it is | Parent | Children |
|---|---|---|---|---|
| Family | `chain:<family>` | A workflow family: `stockscr`, `optionsscr`, `goalscr`, `strategyscr`, `feedsrc`, `resrch` (ruled 2026-11-17 — OODA is one type of research within the family; Holly etc. later), `tradrun` (ruled 2026-11-17), `payrun` (ruled 2026-11-17), `sagarun` (ruled 2026-11-17). | — | Job definitions |
| JobDefinition | `job:<spec>` / `pipe:<feed>-<dataset>` | A job spec with a stage vocabulary and a node tree. | Family | Stages (vocabulary), nodes |
| Task | `task:<uuid8>` / `sched:<uuid>` (proposed) / `job:<uuid>` | An invocation that causes a run. | — | Runs |
| Run | `run:<time>-<counter>` | ONE execution instance of one job definition, caused by one task. The root. | Task, JobDefinition | Stage executions, generations, transactions, deliveries |
| StageExecution | `stage:<runBody>:<stage>:<unit>` | One execution of one stage within a run — one per shard unit when sharded. | Run | Step executions, events, trace entries |
| StepExecution | `step:<runBody>:<node>:<index>:<shard>:<item>` | One journaled unit of work; the exactly-once key. For chains, a step may BE a nested job. | StageExecution | Nested job (chains) |
| Event | `event:<runBody>:<stage>:<unit>:<action>:<at>:<suffix>` | One CloudEvents record of a stage action. | StageExecution | — |
| TraceEntry | `trace:<runBody>:<loop>:<step>:<index>` | One iteration of a loop (e.g. OODA per candidate) inside a stage. | StageExecution | — |
| Generation | `gen:<runBody>` | One report generation produced by a run. | Run | Report row (`mas_reports`) |
| Transaction | `pay:<uuid8>` (etc.) | One payment / ledger entry caused by a run. | Run | Ledger row (`mas_transactions`) |
| Delivery | `delivery:<runBody>:<destination>` | One delivery of a run's output to a destination. | Run | — |
| ThinkWorkflow host | Cloudflare `instanceId` (recognized, not generated) | The durable host a run executes on, when durable. Inline runs have no host. | — | — |

Notes:

- **OODA is one type of research.** The research family's short id is `resrch` (ruled 2026-11-17). OODA is one *type* of research within the family — not the family itself. The research family contains research types; OODA (the nightly run) is one of them for now; Holly and others come later. Its stages are the 8 pipeline stages. The OODA *loop* (observe/orient/decide/act) is a cycle *inside* the analyze stage (`analyze.ooda`, #5118), one iteration per candidate — its instances are trace entries, not stage executions. That is why the same words appeared at two levels: the run-level stage `stage:<runBody>:observe:-` vs the candidate-level iteration `trace:<runBody>:ooda:observe:2`. The hierarchy scopes them, so the separate `respipe:` namespace retires (confirmed 2026-11-17; it was the #4774 workaround for a flat namespace).
- **Trading (order execution) is one family** (`tradrun`, ruled 2026-11-17): one catalog family, one `TradingTradeWorkflow` host, one shared stage vocabulary. Stocks and options are screening families, not trading — they are not part of the trading family, and there is no "stock trading" vs "options trading" split.
- **A unit is a coordinate, not an id.** A sharded stage has one stage-execution id per unit (`stage:m9x2k-2:feed:AAPL`, `stage:m9x2k-2:feed:MSFT`); no separate `unit:` id is minted.
- **A chain is a job whose steps are jobs.** That is the recursion in the diagram: the options chain job's feed/assemble/generate/store/serve/deliver nodes are themselves jobs. A **pipe** is a feed-pipeline job inside the feed chain.

---

### 14.4 Why generation, transaction, and evaluation are not stages

Stages are phases of execution — *when* and *what happens*. Generations, transactions, and evaluation records are outputs and records — *what was produced* — in their own planes, with their own stores and lifecycles. Mixing them into the stage sequence would mix the planes.

```mermaid
flowchart LR
    subgraph EXEC["Execution plane - what happens"]
        R2["Run"]
        S2["Stage"]
        P2["Step"]
        R2 --> S2
        S2 --> P2
    end
    subgraph OUT["Output plane - what was produced"]
        G2["Generation (report)"]
        EV2["Evaluation record"]
    end
    subgraph COMM["Commercial plane - what was paid"]
        T2["Transaction"]
    end
    subgraph OBS["Observability plane - what is recorded"]
        E2["Event"]
        TR2["Trace entry"]
    end
    R2 --> G2
    R2 --> EV2
    R2 --> T2
    S2 --> E2
    S2 --> TR2
```

- **Generation.** The `generate` stage *produces* a generation; the generation is the artifact. The stage is the work, the generation is the report row (`mas_reports`) that persists after the run as the archive. Confusing them is confusing cooking with the meal.
- **Transaction.** A financial record in the ledger. Its lifecycle (draft → confirmed → completed / rejected) is independent of the run's lifecycle — a run may complete while its transaction is still pending, or a transaction may fail while the run succeeded. A run *causes* a transaction; the transaction references the run id (provenance), never its stages. Putting it in the stage sequence would put the commercial plane inside the execution plane.
- **Evaluation.** The word splits. `evaluate-later` **is** a stage (research workflow stage 8). An evaluation record is an artifact that stage produces (judge scores, track-record updates), stored in its own tables. The stage judges; the artifact is the verdict.
- **Events.** The trail. A stage execution *emits* events (start / end); events record work, they do not do it. Events are also the audit chain (`mas_events`) — the integrity record. A trace is a curated sequence of trace entries for a run (`oodaTrace` / `stageTrace` on the report).
- **How transactions relate, in full:** Run → causes → Transaction → recorded in → ledger (`mas_transactions`); Transaction → references → Run id (provenance). The transaction never contains stage ids, and the run never contains the ledger's state.

---

### 14.5 Relationship table

| From | Relationship | To | The link (id / field) | Notes |
|---|---|---|---|---|
| Family | has | JobDefinition | Family id in the job definition's catalog entry | A family usually has one job definition; `feedsrc` has many (one per feed pipeline) |
| JobDefinition | has (vocabulary) | Stage | Stage names in the definition | Stock 13, options/strategy 8 shared, research 8, payment 14, saga 5 (verified counts) |
| JobDefinition | has (nodes) | Step (node) | `nodePath` in the definition | The node tree; a chain job's nodes are jobs |
| Task | causes | Run | Task id in the run's registry row (the cause) | Scheduled tick / manual Run now / Copilot call / goal-leg invocation |
| Run | executes | Job (instance) | Job id `<kind>:<runBody>` | One run executes one job |
| Run | runs on (when durable) | ThinkWorkflow host | `instanceId` (recognized) | Inline runs have no host |
| Job (instance) | has | StageExecution | Stage id contains the run body | One per stage that executes; one per shard unit when sharded |
| StageExecution | has | StepExecution | Step id contains run body + node path | The exactly-once key |
| StageExecution | emits | Event | Event id contains run body + stage + unit | Start / end (and other actions) |
| StageExecution | records | TraceEntry | Trace id contains run body + loop + step + index | One per loop iteration per candidate |
| Run | produces | Generation | Generation id `gen:<runBody>` | The report row (`mas_reports`) |
| Run | causes | Transaction | Transaction id; the transaction row references the run id | The ledger row (`mas_transactions`) |
| Run | sends | Delivery | Delivery id `delivery:<runBody>:<destination>` | The suppression key is (`runId`, `destination`) |
| StepExecution (chain) | is | Job (nested) | The nested job's id | A chain job's steps are jobs — the recursion |

**Linking rules (how ids correlate):** every derived id embeds its ancestors' bodies — a stage id contains the run body, a step id contains the run body + node path, an event id contains the run body + stage + unit. Given any id, parse the segments → the run body → resolve the run → its job, family, and task. Given a run id, the registry (`mas_runs` + child links, #5175) lists its stages, steps, generations, transactions, and deliveries. Correlation is by construction (substring) *and* by query (the resolver API / MCP `resolve_id`, #5175).

---

### 14.6 The id convention

**One rule: every generated id is colon-separated segments. The first segment is the type. No body ever contains `:`.** Composite ids are fixed-position segment lists; each part is a *body* (never a full id), so splitting is always unambiguous.

The short id and the system id are not two ids: the short id is the **body** (the name part, e.g. `stockscr`); the system id is the **full `<type>:<body>`** (e.g. `chain:stockscr`). One id per thing; the short form is its body.

**Colon rule — fixed arity per type.** The segment count is declared in the authority; the parser rejects any id whose count does not match its type. The count is the id's depth: each segment after the type names one coordinate on the path from the run (the root) to the node.

| Id | Segments | Colons |
|---|---|---|
| `chain:stockscr`, `run:m9x2k-1`, `pay:a1b2c3d4`, `research:m9x2k-1`, `gen:m9x2k-1` | 2 | 1 |
| `node:screener:root`, `delivery:m9x2k-1:slack-C12345` | 3 | 2 |
| `stage:m9x2k-1:feed:-` | 4 | 3 |
| `trace:m9x2k-1:ooda:observe:2` | 5 | 4 |
| `step:m9x2k-1:root:0:-:-` | 6 | 5 |
| `event:m9x2k-1:feed:-:start:1763419200000:abc123` | 7 | 6 (the maximum in the current set) |

| Entity | Id form | Example | Minted or derived | What a reader learns |
|---|---|---|---|---|
| Family | `chain:<family>` | `chain:stockscr` | Declared (ruled) | What family this is |
| Level | `lvl:<level>` | `lvl:run` | Declared | What kind of node this is |
| OODA step | `ooda:<step>` | `ooda:observe` | Declared | Which loop step (candidate level) |
| Research stage | `respipe:<stage>` | `respipe:observe` | Retired (confirmed 2026-11-17) | Which run-level stage (legacy namespace) |
| Job definition | `job:<spec>` | `job:screener` | Declared | Which job spec |
| Feed pipeline job | `pipe:<feed>-<dataset>` | `pipe:example-nasdaq100-quotes` | Declared | Which feed pipeline |
| Job-definition node | `node:<spec>:<nodePath>` | `node:screener:root` | Declared | Which node of which job |
| Run | `run:<time36>-<counter36>` | `run:m9x2k-1` | Minted (one per run) | Which run; when (mint time in the body) |
| Async job | `job:<uuid>` | `job:550e8400-…` | Minted | Which async job / MCP receipt |
| Payment draft | `pay:<uuid8>` | `pay:a1b2c3d4` | Minted | Which payment (= its ledger row) |
| Task proposal | `task:<uuid8>` | `task:a1b2c3d4` | Minted | Which task proposal |
| Local order | `ord:<uuid8>` | `ord:a1b2c3d4` | Minted | Which local order |
| DID proof | `proof:<uuid12>` | `proof:a1b2c3d4e5f6` | Minted | Which payment-authorization proof |
| Goal record | `goal:<time>-<rand6>` | `goal:m9x2k-ab12cd` | Minted (prefix unverified — #5175 gap G12) | Which goal record |
| D1 row (platform-facing) | `<rowkind>:<uuid>` | `report:550e8400-…` | Minted | Which stored row |
| Job instance | `<kind>:<runBody>` | `research:m9x2k-1`, `options-chain:m9x2k-1` | Derived from the run body | Which job of which run |
| Stage execution | `stage:<runBody>:<stage>:<unit>` | `stage:m9x2k-1:feed:-` | Derived | Which stage of which run, which shard |
| Step execution | `step:<runBody>:<node>:<index>:<shard>:<item>` | `step:m9x2k-1:root:0:-:-` | Derived (deterministic — the exactly-once key) | Which journaled step |
| Stage-action event | `event:<runBody>:<stage>:<unit>:<action>:<atMillis>:<suffix>` | `event:m9x2k-1:feed:-:start:1763419200000:abc123` | Derived + random suffix | Which action, when (epoch millis) |
| Trace-step instance | `trace:<runBody>:<loop>:<step>:<index>` | `trace:m9x2k-1:ooda:observe:2` | Derived (not stored) | Which loop iteration |
| Generation | `gen:<runBody>` | `gen:m9x2k-1` | Derived | Which run's report |
| Delivery | `delivery:<runBody>:<destination>` | `delivery:m9x2k-1:slack-C12345` | Derived | Which run, to whom |

**What an id tells a reader:** the first segment says *what* it is; the remaining segments say *which run* and *where in the tree*; the run body embeds the mint time and the event id embeds epoch millis, so *when* is in the id; every registry row also records `created_at`. *Why* comes from the registry row — the run's task (scheduled tick, manual Run now, Copilot call, goal-leg invocation) and its job kind. The id carries what / which / when / where; one resolve call adds why.

**Deliberately outside the convention:** external ids (`gateway_ref`, `order_ref`, Cloudflare `instanceId`) — assigned by others, stored as-is, declared in the registry by source. OTEL `traceId` / `spanId` — must stay bare hex for W3C traceparent compatibility. `session_id` — a scope key, not an instance id. DB-internal surrogate keys (AUTOINCREMENT rowids) — storage, not identity; they must never leak out as platform ids. Legacy formats — kept as aliases → canonical, never minted again.

**What the convention renames (the cost):** `run-…` → `run:…`; `job-stage:` → `stage:`; `job-step:` → `step:`; stage-action events → `event:`; `pay_` / `task_` / `ord_` / `rsr_` separators unify to `:`. PR #5173 (#4774) implemented the pre-uniform shapes — the rework to the uniform convention is in flight (ruled 2026-11-17: rework now).

---

### 14.7 Worked example — one stockscreen

Family `stockscr`, job `screener`, all 13 runtime stages execute, a 3-symbol universe, feed sharded per symbol, stages emit start + end events, 1 generation, 1 delivery, free run, caused by a scheduled tick.

```mermaid
flowchart TB
    R["run:m9x2k-2<br/>stockscr, scheduled tick"]
    J["screener:m9x2k-2"]
    S1["stage:m9x2k-2:feed:AAPL"]
    S2["stage:m9x2k-2:feed:MSFT"]
    S3["stage:m9x2k-2:gather:-"]
    ST1["step:m9x2k-2:feed:0:AAPL:-"]
    E1["event:m9x2k-2:feed:AAPL:start:..."]
    G["gen:m9x2k-2"]
    D["delivery:m9x2k-2:slack-C12345"]
    R --> J
    J --> S1
    J --> S2
    J --> S3
    S1 --> ST1
    S1 --> E1
    R --> G
    R --> D
```

| Ids | Count | Examples |
|---|---|---|
| Run | 1 | `run:m9x2k-2` |
| Job | 1 | `screener:m9x2k-2` |
| Stage executions | 15 | 12 unsharded (`stage:m9x2k-2:gather:-`) + feed × 3 (`stage:m9x2k-2:feed:AAPL` …) |
| Step executions | 16 | Root 1 + 12 unsharded stages + 3 feed shards (`step:m9x2k-2:feed:0:AAPL:-` …) |
| Events | 30 | 2 per stage execution (`event:m9x2k-2:feed:AAPL:start:…` …) |
| Generation | 1 | `gen:m9x2k-2` |
| Delivery | 1 | `delivery:m9x2k-2:slack-C12345` |
| Cause (schedule) | 1 | `sched:550e8400-…` (proposed) |
| **Total** | **66** | |

The count depends on the job definition and the universe size: total = 1 (run) + 1 (job) + S (stage executions) + P (step executions) + 2S (events) + G + D (+ cause). **But only 2–3 are minted with fresh entropy** (the run body, the cause id, a payment id if paid). The other ~63 are deterministic paths derived from the run body + coordinates — the system mints ONE id per run; everything else is computed from it. Correlation: every one of the 66 contains the run body `m9x2k-2`, so a substring search finds them all; the registry makes it a query; the display form is `stockscr · run-m9x2k-2`.

---

### 14.8 Open rulings

- Enumerate the research types beyond OODA (Holly etc. — later).
- Generation id canonical shape (settled by the uniform convention: `gen:<runBody>`).
- Goal record id prefix (gap G12 — unverified on main).

---

### 14.9 Unsurfaced-work gaps (filed 2026-11-17)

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

## 15. R2 parity programme

Consolidated 2026-12-30 (#8141): the former `docs/supra/supraflo-r2-parity.md` is folded losslessly into this section; that file remains as a pointer stub so inbound links stay valid. Content below is the former document, headings demoted one level.

### 15.1 SupraFlo R2 parity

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
[`supralab.md`](supralab.md)
§5.

### 15.2 What this is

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

### 15.3 Current state

#### 15.3.1 Done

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

#### 15.3.2 Remaining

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

#### 15.3.3 Per-family status

| Family | Dispatch | Execution |
|---|---|---|
| Feed | R2 (default) | R2 (`JobPipelineWorkflow`) |
| Screener | R2 on-demand (mesh door); R1 via scheduled pipeline | R2 on-demand; R1 host for pipeline-composed steps |
| Trading | R2 on-demand (mesh doors) | R2 |
| Payment | R2 on-demand (mesh door) | R2 |
| Saga | R2 on-demand (`POST /api/saga/start`) | R2 |
| Scheduled goals | R1 (DO goals + firing claims) | R1 host dispatch |

### 15.4 Job inventory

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

#### 15.4.1 Notes the plan must carry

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

### 15.5 Done test (per family, per the directive checklist)

Definition, dispatch, execution, journal/checkpoints, lifecycle controls,
records/ledger, observability, UX/API/MCP surfaces, live proof — all on R2.
A family counts as done only when every item holds on R2.

Program-wide rule (owner directive 2026-11-29): **no DO dependency** — DOs
are for agent work only. Every slice's done test includes: no DO
dependency; all jobs R2 by default and enableable for R2.

### 15.6 Slices

| Slice | Issue | Scope |
|---|---|---|
| A1 — one dispatch widening + control plane off the DO | #6796 | Widen `dispatchScheduledPipelineJob` from feed-only to all families; move the dispatch door off the ScheduledAgent DO |
| A2 — pipeline-composed step families | #6797 | Options screen, options chain, screener steps onto R2 with verification |
| A3 — discrete scheduled jobs (14) | #6798 | Each of the 14 onto R2 with live proof |
| B — conditional candidates (8) | #6799 | Move to R2 once each condition is met |
| C — scheduled goals off the R1 DO | #6800 | Goal firing and goal operations execute on R2 |

### 15.7 Scope

Issue-only program at filing; the build was directed by the owner
2026-11-29 (docs first, then slices A1–C in order). Slice builds land as
their own PRs. Live verification is by the owner via a non-cloud browser
after the build lands.

### 15.8 Related

- Parent: #6704 (SupraLab/SupraHub architecture; the directive lives there)
- #3700 (generic workflow capability; SupraFlo is a shared runtime consumed
  by every platform)
- #4171 (feed R2), #6101 / #6103 / #6235 / #6609 (ledger unification),
  #6627 (DROP cleanup)
- #3121 (scheduling consolidation — SupraTik; separate program)

### 15.9 Ownership

Program: SupraFlo parity (#6783), coordinated under #6704.

## 16. Changelog

One entry per change to this document, newest first.

| Date | Change | Issue / PR |
|---|---|---|
| 2026-12-30 | Professional numbered structure (Option B): uniformly numbered headings and subheadings (§§1–16, x.y/x.y.z), table of contents and index, this changelog; every content line preserved verbatim, headings and internal cross-references renumbered only; pointer stubs and inbound anchors updated to §14/§15 | #9143 |
| 2026-12-30 | Folded `supraflo-exe.md` (295 lines) and `supraflo-r2-parity.md` (196 lines) whole and losslessly into this canonical document (492 → 1000 lines) as the execution-model and R2-parity sections; both former files retained as 7-line pointer stubs; generated index regenerated; SupraWay document kept separate with pointers both ways | #9140 / PR #9141 |

