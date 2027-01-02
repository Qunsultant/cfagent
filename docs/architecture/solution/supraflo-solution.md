# SupraFlo design

Design and operational design record for the SupraFlo capability. The
capability account is [`../../supra/supraflo.md`](../../supra/supraflo.md);
programme and status tracking is
[`../../plans/supraflo-plan.md`](../../plans/supraflo-plan.md); decisions
are recorded in
[`../adr/application/0040-supraflo-execution-residency-and-identity-decisions.md`](../adr/application/0040-supraflo-execution-residency-and-identity-decisions.md);
the governed way document is
[`../../supra/supraways/supraflo-supraway.md`](../../supra/supraways/supraflo-supraway.md).

Sections 3–5 were moved losslessly from the capability document on
2026-12-30; headings were renumbered only.

## Contents

| § | Section |
|---|---|
| 1 | [1. Context and constraints](#1-context-and-constraints) |
| 2 | [2. Design record](#2-design-record) |
| 3 | [3. Execution model](#3-execution-model-one-tree-one-id-convention) |
| 4 | [4. Operational design record](#4-operational-design-record) |
| 5 | [5. Composition notes carried from the capability document](#5-composition-notes-carried-from-the-capability-document) |
| 6 | [6. Alternatives](#6-alternatives) |
| 7 | [7. Verification](#7-verification) |
| 8 | [8. Changelog](#8-changelog) |

**Index:** this table of contents indexes the design; the generated folder index is [`index.md`](index.md).

## 1. Context and constraints

SupraFlo is the one executor for every job family — feeds,
screening, research, payments, publishing and platform
housekeeping — so the design is constrained by singularity: one
engine, one stage contract, one run ledger, one definition per
operation, one gateway. The constraints the design record (§§2–5)
was built under, and still answers to:

- **Workflow residency first.** R2 is built fully end-to-end to
  parity before other residencies count; the sync host is low
  priority and no capability counts as done on sync-host evidence.
  Anything started on R2 computes on R2; a stage boundary inside a
  workflow step is not compliance if computation runs behind an
  agent stub.
- **No deterministic work in agent hosts.** Agents are thin wrappers
  over deterministic services; a workflow step calls an agent only
  when the stage itself is agent-backed. Record-only and stateless
  host classes are not design surfaces (§2.3).
- **Durable data in the database.** Checkpoint, run and stage
  records live in the database under the one-ledger contract;
  object storage holds report and format bodies only. Adapters are
  portable, with no runtime DDL (§2.1).
- **Zero configuration in code.** Every constant, default and
  parameter is externalized, seeded and operator-manageable;
  missing configuration refuses by name, never by code fallback.
- **Generated surfaces, no hand-built doors.** Operations are
  declared once and generated to every surface through the one
  gateway, with identical names and no alias (§§2.9, 4.8).
- **Health never triggers work.** Migration and seeding run once as
  startup jobs; liveness and readiness only read recorded state
  (§4.1).
- **Fail closed, by name.** Unbound stores, missing configuration
  and unresolved symbols refuse by name; non-running states are
  named and visible, never silent.

## 2. Design record

Pipeline doors design: GoF Facade + Adapter, SOLID —
`createPipelineDoDoors` has one responsibility (composition),
adapting existing env-only SupraPub services
(`buildWorkflowStoreService`/`buildWorkflowDeliverService`,
`recordPipelineGenerateReportFromEnv`,
`persistOptionsServeReportFromEnv`,
`createWorkflowScreenDeliverService`) to the `PipelineDoDoors`
port. No hand-built door, no parallel gateway, no DO stub;
behaviour stays in SupraPub, stage wiring in SupraFlo adapters.

Capability: SupraFlo (`docs/supra/supraflo.md`). Ways: `docs/supra/supraways/supraflo-supraway.md`.

### 2.1 DO-exit D1 adapters

Slice: the SupraFlo share of the 23-adapter DO-exit build (census `docs/architecture/domains/data/do-adapter-census-7530.md`), all adapters in one PR per owner directive 2026-12-16.

Files: `src/supra/supraflo/adapters/d1CancelPreviewAdapter.ts`, exported from `src/supra/supraflo/adapters/index.ts`.

Design: each adapter is the D1 twin of its DO SQLite predecessor, same port shape made async, portable ANSI/ISO SQL (`ON CONFLICT` upserts, `CURRENT_TIMESTAMP`), no runtime DDL or ensure-hooks, dialect confined to the adapter seam so the store can move to Postgres without application-code change. Tables keep their current names (rename is a later per-domain pass); no historical rows migrate — history restarts in D1, canonical seed data reseeds idempotently (S7).

Strangler plan: adapters land first (this slice), consumers async-ify onto them next, then the follow-on slices deprecate/archive the DO adapters and pin zero DO data/logic. Until consumers move, this is landed-but-not-consumed and must not be reported as a completed migration.

### 2.2 Remaining MOVE + seeds/config shape (2026-12-23)

Design: pure relocation into the directed shape {core,ports,adapters,doors,seeds}.
Mechanism/catalogue/record modules to `core/`, stage-family pipeline-job
executors and workflow hosts/seams to `adapters/`, seed-row definitions to
`seeds/` (registered `SEED_SET`, generated SupraReg index regenerated by
script, never hand-edited). No parallel config/seeding home; SupraReg owns
the seeding engine/index, SupraSet owns settings, SupraFlo executes.

### 2.3 SupraPub one-job wiring

Delivery claims in D1 (`mas_delivery_claims`) in both residencies; delivery-claims DO door deleted. Scheduling SupraTik, execution SupraFlo.
DO extraction design: a record-only DO is not a design surface —
the one D1 record is read/written by deterministic helpers at the door,
the socket is a Worker accept, and the class/binding/registry entries are
removed in the same change that cuts callers over (zero callers both ways).

Legacy remainder: the retired Schedules run ledger archives only after its test coverage migrates to WorkflowRunsPanel (equivalence + named differences in the census §10 record); pin ratchets 21 -> 20, never weakened.

DO batch extraction design: a stateless shell class is not a
design surface — its dispatch module gains the Worker executor over
the same service, A2A resolution becomes a workerHandler surface,
mesh doors return the executor, HTTP surfaces intercept at the same
SDK-routed path behind the same session gate, and binding/Env/
exports/registry-live entries are removed in the same change.
Legacy batch: live code under a deprecated name cuts over to its canonical home first (body unchanged, importers rewired, parity by construction), then the deprecated copy archives path-mirrored with superseded-by marker and §10 record; pin ratchets 20 -> 0, never weakened.

DO4 remainder design: ResearchAgent latest/history are
derived on read from D1 research*runs.report_json filtered by
user_login (newest first, history capped 20, summary shape
unchanged); persistRun writes only the D1 row. Orchestrator chat
history migrates to D1 mas*\* (not abandoned), sub-agent root
resolves via Worker explicit routes/SupraReg, Trading cutover
requires draft->approve->settle proof, Scheduled/Orchestrator
alarms wait on SupraTik due-dispatch. No class unbinds
before its successor executes the real path.

### 2.4 Research stage deps ledger wiring

`src/supra/supraflo/adapters/researchWorkflowStageDeps.ts` composes
the D1 research task ledger (`createResearchTaskLedgerFromD1`)
alongside the research store ports and fails closed when either is
unbound; SupraFlo executes, SupraRec owns the ledger record.

Snap doors: the SupraExe approval ticket is synchronous
(isSynchronousMcpTool), replacing the retired pub approval name.
DO exit batch design: Trading successor is the Worker
free-function executor over D1 drafts/audit + TRADE_WORKFLOW
binding seam; ResearchAgent excluded (COO owns
its full exit); IdP config reads/writes
D1 via resolveSupraSec. Census pin ratchets 4 -> 3, v22 deletes
TradingAgent only; Scheduled stays bound (alarm plane).

### 2.5 Conformance completion — import-path/consumption only, semantics unchanged.

Research DO exit: consumption/import-path only for this capability — SupraRes executor successor, semantics unchanged.
Payments leg design: one handler, two transports retired —
clients build the same internal Request the stub carried (service
login header, context header) and invoke handleAgenticPaymentsRoutes
in-process via paymentsLedgerDispatch (dynamic import breaks the
builder cycle); AGENT_DB unbound fails loud before dispatch so the
handler's empty-ORM stub can never absorb a payment. Saga/cfpay
audit uses recordSupraLinAudit directly (saga blocking, cfpay
best-effort at its call site); meter uses handleMeterRoutes
in-process behind the service-identity check. Budget-state reads
getWorkerSafeOrm (D1) like sibling ledger routes — deps.getOrm is
absent under Worker invocation and derived empty state.

### 2.6 Clean+reseed chain (2026-12-24)

`clean.run`/`verify.run` register in `registerSeedingStep`
beside `seed.run` (`migrate.run` removed); `ensureCleanReseedJobDefinition`
runs at both ensure sites (host + workflow file-first).
`runParams` (door-stamped, string map) threads
runPipelineJob -> dispatch options -> workflow payload / host
runJob -> engine runInputs.params -> ctx.params, reusing the
existing parameter merge; screen params win on overlap. The clean census
hand-off (`cleanReseed` in step outputs) survives residency
because it rides the persisted step artifact, not host memory.

### 2.7 Screener old-naming/door removal

Async job modes derive screener operation names via SCREENER_OPERATION_NAMES / screenerMcpToolName from the one SupraRes definition (old-naming door removal); no hand-carried screener tool names.

### 2.8 Seeding conformance delta (successor slice)

Touched in this slice: 49 file(s) under `src/supra/supraflo/`
(adapters/chainPipelineJobs.ts, adapters/inMemoryWorkflowAdapter.ts, adapters/optionsChainPipelineJobs.ts, adapters/optionsPipelineJobs.ts, adapters/optionsWorkflowHost.ts, adapters/researchPipelineJobs.ts, adapters/researchWorkflowHost.ts, adapters/screenerPipelineJobs.ts). Seed definitions live in `src/supra/supraflo/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before the seeding programme closes.

SupraSoc tenant administration is synchronous as `mcp_soc_manage_tenants`; the legacy `manage_tenants` name is retired from the synchronous classification.

### 2.9 JOB operation definitions

Design: service handlers live in `core/jobOperations/` as plain descriptors
(operation remainder, scope, execution mode, Zod schema, handler); only
`operations.ts` calls `defineOperation`, so canonical API/MCP naming,
permission, audit event, and source attribution exist in exactly one place
and the generator's parity proof covers both surfaces. The definitions
entry is server-only (`@supra/flo/operations`, never the client-safe
barrel) because handlers reach the mesh-door graph. Execution mode is
declared per operation: run/trigger operations execute through SupraFlo,
reads and controls synchronously; registration passes no queue port, so
declared mode never double-queues. Gateway limits stay config-owned
defaults rather than per-operation literals.

Solution delta: catalogue surface is one defineOperation definition generating API, MCP, OpenAPI, client and SupraReg projections; no hand registrar remains for it.

## 3. Execution model (one tree, one id convention)

Moved 2026-12-30 from the capability document `docs/supra/supraflo.md`, where it had earlier been folded; the execution-model definition lives in this design document (§3), and the capability document states the invariants and links here — one definition, not two. The former `docs/supra/supraflo-exe.md` pointer stub was archived path-mirrored 2026-12-30; this section is its successor.

### 3.1 SupraFlo execution model: one tree, one id convention

**Location:** this design document, §3 (formerly `docs/supra/supraflo-exe.md`, renamed from `docs/architecture/domains/application/execution-model.md`)
**Capability:** SupraFlo — this section covers the execution-tree and id-convention design; the full capability account is [`../../supra/supraflo.md`](../../supra/supraflo.md).
**Status:** PROPOSED — the terminology collapse (§3.2) remains proposed; the uniform id convention (§3.6) was ADOPTED 2026-11-17. Verified facts (code on main, ruled short ids) are marked as such; everything else is proposed.
**Related:** standardize run/transaction ids (the design record), chain short ids (pre-uniform shapes implemented), research onto the engine, per-node execution tree, `docs/architecture/domains/data/data-model.md` (the data model), `docs/architecture/domains/application/screener.md` (the screener capability), `docs/architecture/domains/application/api-mcp.md` (the API/MCP surface).

---

### 3.2 Why so many terms — and the collapse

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
| Task | An invocation that *causes* a run: a scheduled tick, a manual Run now, a Copilot call, a goal-leg invocation. | Yes | — (it sits outside the tree, see §3.3) |
| Generation | A report generation produced by a run. | Yes, as an output | — (not a phase, see §3.4) |
| Transaction | A payment / ledger entry caused by a run. | Yes, as a record | — (not a phase, see §3.4) |
| Evaluation | The word names two things: the `evaluate-later` stage AND the evaluation record it produces. | Split | Stage: `evaluate-later`. Artifact: "evaluation record" |
| Event | A CloudEvents record of a stage action (start / end). The trail, not the work. | Yes | — |
| Trace entry | One iteration of a loop (e.g. OODA per candidate) inside a stage. | Yes | — |
| Delivery | One delivery of a run's output to a destination. | Yes | — |
| Unit | One shard of a sharded stage (one symbol). | Yes, as a coordinate | Not a minted id — it is a segment of a stage id |
| Level | A node kind in the tree (`chain`, `pipe`, `wf`, `job`, `stage`, `unit`, `task`, `run`, `txn`). | Yes, as the taxonomy | — |

**Rule: never say "workflow" bare.** Always "ThinkWorkflow host", "job", or "family". The word has three historical meanings and every bare use is ambiguous.

**Stage vs step vs task, in one line:** a stage is a *phase* (coarse), a step is a *journaled work unit* inside a stage (fine), a task is the *cause* of a run (outside the tree). They are three different levels, not three words for one thing.

---

### 3.3 The model — one execution tree per run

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
    STEP -. "a chain step IS a nested job".-> JOB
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

- **OODA is one type of research.** The research family's short id is `resrch` (ruled 2026-11-17). OODA is one *type* of research within the family — not the family itself. The research family contains research types; OODA (the nightly run) is one of them for now; Holly and others come later. Its stages are the 8 pipeline stages. The OODA *loop* (observe/orient/decide/act) is a cycle *inside* the analyze stage (`analyze.ooda`), one iteration per candidate — its instances are trace entries, not stage executions. That is why the same words appeared at two levels: the run-level stage `stage:<runBody>:observe:-` vs the candidate-level iteration `trace:<runBody>:ooda:observe:2`. The hierarchy scopes them, so the separate `respipe:` namespace retires (confirmed 2026-11-17; it was the workaround for a flat namespace).
- **Trading (order execution) is one family** (`tradrun`, ruled 2026-11-17): one catalog family, one `TradingTradeWorkflow` host, one shared stage vocabulary. Stocks and options are screening families, not trading — they are not part of the trading family, and there is no "stock trading" vs "options trading" split.
- **A unit is a coordinate, not an id.** A sharded stage has one stage-execution id per unit (`stage:m9x2k-2:feed:AAPL`, `stage:m9x2k-2:feed:MSFT`); no separate `unit:` id is minted.
- **A chain is a job whose steps are jobs.** That is the recursion in the diagram: the options chain job's feed/assemble/generate/store/serve/deliver nodes are themselves jobs. A **pipe** is a feed-pipeline job inside the feed chain.

---

### 3.4 Why generation, transaction, and evaluation are not stages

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

### 3.5 Relationship table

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

**Linking rules (how ids correlate):** every derived id embeds its ancestors' bodies — a stage id contains the run body, a step id contains the run body + node path, an event id contains the run body + stage + unit. Given any id, parse the segments → the run body → resolve the run → its job, family, and task. Given a run id, the registry (`mas_runs` + child links) lists its stages, steps, generations, transactions, and deliveries. Correlation is by construction (substring) *and* by query (the resolver API/MCP `resolve_id`).

---

### 3.6 The id convention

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
| Goal record | `goal:<time>-<rand6>` | `goal:m9x2k-ab12cd` | Minted (prefix unverified — gap G12) | Which goal record |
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

**Provider instance ids** are never a raw colon-segment job or run
id: every start derives through the one `workflowInstanceIdForJob`
derivation (`screen-` for screener jobs, `pay-` for payment runs;
already-safe payment run ids address themselves), and delivery,
status and ownership reads map through the same derivation. Tracing
ids keep their standard form; storage surrogate keys never leak out
as platform ids.

**What the convention renames (the cost):** `run-…` → `run:…`; `job-stage:` → `stage:`; `job-step:` → `step:`; stage-action events → `event:`; `pay_` / `task_` / `ord_` / `rsr_` separators unify to `:`The pre-uniform shapes were implemented first — the rework to the uniform convention is in flight (ruled 2026-11-17: rework now).

---

### 3.7 Worked example — one stockscreen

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

## 4. Operational design record

### 4.1 Startup gate liveness/readiness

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

### 4.2 Per-hub Docker image (Dockerfile.hub)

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

### 4.3 onStart evacuation

Research stage deps: `researchWorkflowStageDeps` composes
the D1 research task ledger alongside the research store ports and
fails closed when either is unbound; SupraFlo executes the stages,
the ledger record lives in D1 under SupraRec.

Async-job queued recovery and stale-running recovery ride the
stored-schedule stale sweep (`sweepStaleAsyncJobs`) — the
SupraFlo service trigger. They no longer run as agent onStart wake
legs (Orchestrator, ScheduledAgent and ResearchAgent evacuated). Nothing recovers on wake; the pin
`tests/agent_onstart_empty_7893.test.ts` keeps agent lifecycle
empty. Each recovery leg is best-effort inside the sweep; the next
scheduled tick retries.

### 4.4 Direct generated gateway operations (2026-12-17)

Caller -> generated gateway operation -> service, per suprahub-SW-22. The screener
registry (`src/supra/suprares/doors/screenerRoutes.ts`) generates
`/api/v2/screener/<operation>`, `api_screener_<operation>`,
`mcp_screener_<operation>`, OpenAPI, catalogue registration, and the
generated EquityHub sections from one field-level Zod schema per
operation. Execution is SupraFlo workflow consumed directly; DO-free
everywhere else; no legacy path, platform command, fallback, alias, or
intermediary. RJSF core with native Fluent v9 widgets/templates in the
seam: no `@rjsf/fluentui-rc` theme, no migration/northstar peer
chain, no `.npmrc` legacy-peer-deps exception — clean `npm ci` and
Docker `npm ci --omit=dev` resolve on React 19 with explicit deps.

**DO-exit D1 adapters:** `src/supra/supraflo/adapters/d1CancelPreviewAdapter.ts` landed in the capability home as portable ANSI SQL D1 adapters (no runtime DDL, no SQLite-specific SQL; census `docs/architecture/domains/data/do-adapter-census-7530.md`). Consumers move off the DO adapters in the consumer async-ification slice; until then these adapters are landed-but-not-yet-consumed, not a completed migration.

**Screener legacy exit:** Startup-gate paths are reconformed to the conforming screener doors (legacy exit); retired screener spellings are no longer gated because they no longer exist.

### 4.5 Login OOM bounding, minimal

Startup gate switch reads one setting key (`getSetting`), never load-all; seeding definitions count is COUNT(\*) via `countDefinitions`.

### 4.6 Conformance completion — import-path/consumption only, semantics unchanged.

Research DO exit: research execution is the SupraRes Worker executor; this capability consumes it through doors/ports only, no ResearchAgent DO/binding/Think turn.
Payments ledger/audit/meter/saga leg (partial): saga audit
writes through the SupraLin audit door in-process over D1, blocking
(awaited, throws on failure — never fire-and-forget); cfpay ledger
and PaymentsAgent ledger clients dispatch in-process to the existing
agentic-payments handler over D1 under the service identity (ledger
gate unchanged); meter usage invokes the meter handler in-process.
Zero OrchestratorAgent stub references in the touched files. Binding
stays: privacy/queue/platform/payments.ts stub legs remain.

### 4.7 Clean+reseed chain execution (2026-12-24)

SupraFlo executes the SupraReg `suprareg-clean-reseed` chain
(R2) through the one step registry: `clean.run` and
`verify.run` register beside the existing `seed.run` in
`registerSeedingStep` (`migrate.run` removed); the definition is seeded
in the catalogue (53 definitions) and ensured on both host
ensure paths like migration/seeding, schedule disabled.
Door-stamped run params (confirmation + role, stamped by the
run door after its platform-admin check) ride the existing
runInputs.params carrier through dispatch and the workflow
payload into each step's ctx.params; the pre-clean census
rides the step hand-off to verify. No new engine, scheduler,
or residency: SupraTik never fires it.

### 4.8 JOB operations through the one gateway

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

## 5. Composition notes carried from the capability document

Pipeline doors Worker-resident: `createPipelineDoDoors`
(`src/supra/supraflo/doors/scheduledTasksPipelineDoors.ts`) is a
Facade composing the one env-only SupraPub store/deliver services
(workflowScreenDelivery over D1/R2) and env-only report persists
behind the `PipelineDoDoors` port. The six former Orchestrator
stub RPCs (workflow/goal screen store + deliver, pipeline
generate report, options serve summary) no longer read any DO
namespace in this file; Worker, workflow, and ScheduledAgent
hosts run the same D1/R2 path. OrchestratorAgent binding itself
stays for Think chat — this slice exits only the pipeline doors.

Residency (owner SupraFlo-first 2026-12-30): the async-jobs catalogue hand route (`src/api/v2/routes/suprafloRoutes.ts`, archived path-mirrored) and hand MCP tool `flo_async_jobs_catalogue` are the generated `async_jobs_catalogue` operation in `src/supra/supraflo/operations.ts` — GET `/api/v2/flo/async-jobs` and catalogue body preserved, MCP name `mcp_flo_async_jobs_catalogue`. Generate-not-delete; served surface preserved.

### 5.1 Directory mapping record

Current mapping (migration is per-slice; new SupraFlo code lands in this structure, existing code moves as its slice lands): `config/` is populated (pipeline policy, job-pipeline config, feed timeouts/residency, screener execution mode, quota policy). `adapters/` holds the stage transport/consumers since slice 3 (stageQueueTransport, stageBoundaryEmitter, stageReportConsumer/Production, stageTabularConsumer, stageRunnerCheckpointAdapter), since slice 4 the workflow classes (jobPipelineWorkflow, paymentWorkflow, sagaWorkflow, discreteJobWorkflow, portThinkWorkflow; bindings/class_names unchanged, `src/server/exports.ts` re-exports same names, no barrel re-export of the classes), and since slice 5 the workflow residency adapters (cfWorkflowAdapter, createWorkflowPorts, inMemoryWorkflowAdapter, workflowInstanceSeam, runBridge); slices 1-2 put the pure stage engine and stage contract in `core/`+`ports/`, slice 5 adds pipeline/scheduledTasksPipeline/workflowCatalog/envStrings/blocks to `core/`, pipelineTick/scheduledTasksPipelineDoors to `doors/` (pipelineDispatcher moved `doors/` → `core/` in architecture conformance: deterministic dispatch body, consumers via `@supra/flo/gateway-operations`), and legRegistry/plannerPort/workflowCommandEnvelope to `ports/`; since slice 6, `core/` also holds shardJobs (shard.execute planning/advance), `adapters/` storePipelineJobs (generic store.apply engine stage), and `doors/` supraFloJobs (unified submit/ID door), moved from `src/services/`; the 11 product-owned `src/services/*Jobs.ts` families stay with their owning lanes. Legacy sweep (slice 7): zero-caller screenerWorkflow/screenerWorkflowFlow deprecated workflows archived path-mirrored under `archive/src/workflows/`; 10 DO classes remain bound with production callers (none zero-caller), slice 8 archives the zero-prod-importer deprecated set (remainder filed). Since slice 8, `engine/` is `core/jobPipelineEngine.ts` + `jobPipelineControlFactory.ts` and `stages/` is `core/jobPipelineSteps.ts` + analyze/chain/generate/options `*PipelineJobs` in `adapters/` (enrich/research/screener/optionsChain families remain, filed); `residency/` remainder is product workflow semantics in `src/supra/supraflo/workflows/` and the ScheduledAgent host; `records/` to the run-ledger and checkpoint stores in `src/data/`. Job specifications are job configuration, not capability code: they stay in the catalogue (`src/supra/supraflo/core/jobDefinitionCatalog.ts`) under SupraReg discipline.

## 6. Alternatives

Alternatives considered and rejected, with the reason each loses.
The chosen design is the one recorded in §§2–5.

| Alternative | Why rejected |
|---|---|
| Per-family engines or dispatch paths | Duplicates execution semantics per family; improvements land N times and drift. One engine, jobs as data |
| Deterministic execution in agent hosts | Agent hosts are for agent work; residency becomes unprovable and records split. Execution moves to the workflow runtime |
| Hand-built doors beside the gateway | Validation, identity, limits and audit re-implemented per door and drift. One declaration generates every surface |
| Generation, transaction and evaluation as stages | Mixes output, commercial and execution planes (§3.4). They are artifacts and records a run produces or causes |
| Bare "workflow" terminology | Three historical meanings, every bare use ambiguous (§3.2). Say job, family, or workflow host |
| Per-feed job definitions | One job per catalog entry multiplies definitions. One pipeline job parameterized by feed |
| Health-triggered migration and seeding | Polling reruns startup work and couples serving to job execution. Startup jobs run once; health reads state (§4.1) |
| Code defaults as configuration fallback | Duplicated defaults and parallel knobs. Missing configuration refuses by name |
| Deleting served surfaces during convergence | Breaks consumers to prove cleanliness. Generate the successor, prove it consumed, then archive the predecessor |

## 7. Verification

Verification proves the design at the surface an operator checks,
with expected-versus-actual counts — a success banner, a merged
change or a deployed build is not proof.

- **Per family, on R2:** definition, dispatch, execution, journal
  and checkpoints, lifecycle controls, records and ledger,
  observability, operator surfaces and live proof all hold before
  the family counts as done. Feed has live proof; the on-demand
  families owe it.
- **Records prove runs:** every stage records inputs, outputs,
  counts, artifact references, timing and status; a run whose stage
  records lack counts, or whose checkpoint does not point at stored
  output, has not proven itself.
- **Counts, not claims:** catalogue, provider, route, stage and
  record counts are compared expected versus actual after seeding
  and after each run; a count mismatch fails by name. Startup proof
  includes run count exactly once across health polls.
- **Generated proof:** operation definitions generate their contract
  tests and surface parity proof; census pins ratchet and are never
  weakened to pass.
- **Live proof:** owner-browser and local-container proof at the
  production surface, signed in, before delivered or usable is
  claimed. Merged is not delivered.

## 8. Changelog

| Date | Change |
|---|---|
| 2027-01-01 | Sections renumbered into template order: §1 Context and constraints, §2 Design record, §3 Execution model, §4 Operational design record, §5 Composition notes, §6 Alternatives, §7 Verification, §8 Changelog; table of contents, anchors and internal and cross-document references updated, content preserved losslessly |
| 2027-01-01 | §4.4 renamed to direct generated gateway operations (doors abolished; generated gateway operations are the surface); SupraSoc tenant-administration synchronous classification (§2.8) is the one home, plan restatements replaced with pointers |
| 2026-12-31 | Interim-template defects fixed: §1 Context and constraints, §6 Alternatives and §7 Verification added, changelog renumbered §8; inline programme-item references removed throughout (90 to 0); stale §14.x cross-references corrected to §3.x; execution model defined once here (§3), capability document links to it |
| 2026-12-30 | Execution-model design, operational design record and composition notes moved losslessly from the capability document; existing design record numbered as §2 |
