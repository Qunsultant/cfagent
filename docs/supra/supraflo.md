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
**Ways of working:** [`supraway.md`](supraway.md). **Execution-tree slice:**
[`supraflo-exe.md`](supraflo-exe.md) (one execution tree per run, the id convention).
**Program tracking:** [`supraflo-r2-parity.md`](supraflo-r2-parity.md) (#6783).
**Engine account (linked neighbour):**
[`../architecture/agentic/j-stack-workflow-engine.md`](../architecture/domains/agentic/j-stack-workflow-engine.md).

This document is the full account of SupraFlo promoted from the Execution Model
Diagram report. Claims are verified against main as of 2026-11-30; anything not
landed is marked with its issue.


Residency (#8141, owner SupraFlo-first 2026-12-30): the async-jobs catalogue hand route (`src/api/v2/routes/suprafloRoutes.ts`, archived path-mirrored) and hand MCP tool `flo_async_jobs_catalogue` are the generated `async_jobs_catalogue` operation in `src/supra/supraflo/operations.ts` — GET `/api/v2/flo/async-jobs` and catalogue body preserved, MCP name `mcp_flo_async_jobs_catalogue`. Generate-not-delete; served surface preserved.

## Ownership (owner decision 2026-12-22)

| Owns                                               | Does not own                                        |
| -------------------------------------------------- | --------------------------------------------------- |
| Workflow execution: runs, stages, retry, lifecycle | Data adapters, research logic, scheduling decisions |

Consumption flow: [`../architecture/enterprise/capability-flow.md`](../architecture/enterprise/capability-flow.md). Provider/broker homes and data modes: [`../architecture/solution/supratap-solution.md`](../architecture/solution/supratap-solution.md).

## 1. What SupraFlo is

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

## 2. Residency — where a run executes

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

## 3. Definitions, stages, records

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
- **Execution tree and ids:** [`supraflo-exe.md`](supraflo-exe.md) — one tree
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

## 4. Delivery

Delivery is SupraPub's one publishing path ([`suprapub.md`](suprapub.md)).
SupraFlo runs the deliver stage; SupraPub owns channel outcomes, duplicate
suppression, deliver→store evidence, and named skips. Delivery resolves per
run by precedence — envelope (door/schedule payload) > settings > env >
default, first set wins — for one email recipient and one Slack channel under
independent toggles (`resolveManualDelivery`, `src/supra/supraflo/config/pipelinePolicy.ts`).
Job definitions cannot carry their own channel enables. Absent configuration
produces a named skip state (`deliverSkipReason`), never silence. Per-stage
delivery notifications are #6896 (open).

## 5. Configuration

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

## 6. Reference implementation and coverage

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

## 7. Standalone boundary

SupraFlo code is converging into the home (slices 1-4, 6-8 #7948;
remainder itemized in `docs/plans/supraflo-migration-7948-census.md`) and deploys only inside the
single Worker. One codebase boundary with SupraHub-common dependencies only,
proven by a standalone Worker deployment of the stock screener, is #6900
(open; blocked on #6899 and #5828).

## 8. Diagrams

The seven report diagrams are indexed in `supralab.md` §6 (component, nesting,
BPMN process, UML sequence, SupraFlo capability, Orchestration Core
relationship, SupraHub capability map). The two diagrams in §1–§2 above are
the capability and sequence views in durable form.

## 9. Competitor-parity priorities (W1–W10, workflow-runtime first)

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

Each item's done test is end-to-end on R2 under the §2 directive.

## 10. Grouping and planes

SupraFlo improvements group as: **core** (engine semantics — execution, stage control, exec modes), **foundations** (substrate the core depends on — configuration, execution context, ledger), **surfaces** (where operators touch it — catalogue/UX editing, delivery, HITL), and **boundary** (codebase/deployability limits).

SupraFlo planes: the **control plane** defines, dispatches, claims, settles, and controls stages; the **management plane** administers configuration, catalogue, policy, and UX; the **data plane** executes stages moving datasets and reports through feed → enrich → analyze → generate → store → deliver.

End state: jobs declare specs and parameters; SupraFlo owns execution, control, sharding, journaling, and stage records uniformly for current and future jobs.

## 11. Directory structure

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

## Startup gate liveness/readiness (#7654/#7857/#7882)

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

## Per-hub Docker image (Dockerfile.hub, #7879)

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

## onStart evacuation (#7893)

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

## Direct generated doors (#7838, 2026-12-17)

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

## Login OOM bounding, minimal (#7916)

Startup gate switch reads one setting key (`getSetting`), never load-all; seeding definitions count is COUNT(\*) via `countDefinitions`.

## Remaining MOVE census + seeds/config shape (#7948/#8208, 2026-12-23)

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

## Conformance completion (#8446) — import-path/consumption only, semantics unchanged.

Research DO exit (#8468): research execution is the SupraRes Worker executor; this capability consumes it through doors/ports only, no ResearchAgent DO/binding/Think turn.
Payments ledger/audit/meter/saga leg (#8482, partial): saga audit
writes through the SupraLin audit door in-process over D1, blocking
(awaited, throws on failure — never fire-and-forget); cfpay ledger
and PaymentsAgent ledger clients dispatch in-process to the existing
agentic-payments handler over D1 under the service identity (ledger
gate unchanged); meter usage invokes the meter handler in-process.
Zero OrchestratorAgent stub references in the touched files. Binding
stays: privacy/queue/platform/payments.ts stub legs of #8482 remain.

## #8436 Clean+reseed chain execution (2026-12-24)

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

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 49 file(s) under `src/supra/supraflo/`
(adapters/chainPipelineJobs.ts, adapters/inMemoryWorkflowAdapter.ts, adapters/optionsChainPipelineJobs.ts, adapters/optionsPipelineJobs.ts, adapters/optionsWorkflowHost.ts, adapters/researchPipelineJobs.ts, adapters/researchWorkflowHost.ts, adapters/screenerPipelineJobs.ts). Seed definitions live in `src/supra/supraflo/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

SupraSoc tenant administration is synchronous as `mcp_soc_manage_tenants` (#7793); the legacy `manage_tenants` name is retired from the synchronous classification.

## JOB operations through the one gateway (#7793, PR #8027)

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
