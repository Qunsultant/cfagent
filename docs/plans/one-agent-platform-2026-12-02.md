# One Agent Platform — Plan

**Program:** One Agent Platform — Lifecycle, D1 shared state, routing, tools, queue, workflows, observability (program issue for CAIO, created after this plan lands on main; no sub-issues filed with it).
**Scope:** Adopt the Cloudflare Agents platform capabilities once — one Lifecycle, one D1-backed shared state, one routing, one delegation mechanism, one queue, one workflow surface, one observability — across all nine domain hubs. Design-first (S0: design issue + ADR 0043), then slices S1–S11.
**Status:** Plan filed 2026-12-02. Awaiting the owner's go on S0 (design issue + ADR 0043). No slice is started by this plan.
**Date:** 2026-12-02
**Base:** origin/main tip `0cb5a2c5b` (feat 7111). The gaps and code facts were grounded on `43c3e6b26`; the delta is 2 commits (docs 7110, feat 7111 suprahub conformance enforcement) — neither changes the gaps.

## Where this plan lives (per owner direction, verified against repo conventions)

| Artifact | Location | Status in repo today |
|---|---|---|
| Plan | `docs/plans/one-agent-platform-2026-12-02.md` (this file) | `docs/plans/` exists, ~50 entries; dated kebab-case naming (`strategy-catalog-2026-11-26.md`, `opportunity-hunt-api-mcp-pilot-2026-11-28.md`) |
| Design | S0 delivers the design issue + ADR 0043 + design doc under `docs/architecture/design/` | `design/` exists |
| Architecture changes | `docs/architecture/adr/` — ADR 0043 (this program's design ADR; 0041 and 0042 are taken — see Corrections) | `adr/` exists; ADR 0042 is the SupraTik one-scheduler ADR |
| Survey / research | The gap mapping is `~/workspace/cbo-agents-capabilities/open-tasks-mapping.md` (55 issues verified live; code grounded on `43c3e6b26`) | Not a repo doc — the mapping is the evidence base for S0 |
| Work tracking | Program issue (CAIO lane) + slices S0–S11 as sub-issues, filed at build start per the R-2 rule — NO sub-issues are filed with the program issue | Program issue created after this plan lands; slices filed when their build starts |

## 0. The decision this plan needs first

None of the slices is authorized by this plan. The one decision this plan asks for is the owner's go on **S0 (design issue + ADR 0043)** — the only slice this plan asks to start. S0 settles the five open design questions (the SupraStack home for the Lifecycle/State capabilities, the D1 state shape, the serialization mechanism for the audit chain, the queue substrate decision, the telemetry-vs-outbox line) and the firing-substrate dependency on the scheduling redesign. Everything else waits on S0.

Two standing facts govern the plan. First, the #6928 / #6935 fix lands first: the 33 deterministic route/service/code → agent sites are being fixed now, and this program builds on top of that fix, not beside it — no slice may re-introduce a DO call path the fix removes. Second, the scheduling redesign is a dependency, not a competitor: the firing substrate (Gap 8) and scheduling-on-the-Lifecycle (S9) ride it; if the redesign is not approved, this program's S0 re-plans those pieces — one build, two consumers, never two builds.

## 1. Executive summary

### Benefits delivered

- **Any agent can find, read, and resume any other agent's work.** Chat shows a schedule's or a job's real state instead of "I can't see that". A workflow that pauses for approval resumes with its full context. No more state locked inside one agent's Durable Object where no other agent — and no operator — can reach it.
- **Agents start reliably and stay up.** Jobs, scheduled tasks, and WebSocket connections survive restarts instead of silently dying when an instance is evicted. The platform can add or remove an agent without a code change to every caller.
- **Any agent can call any other agent by name** — as a tool, or agent-to-agent — and the call lands on the right instance. A new agent is addressable the moment it is registered.
- **Multi-agent work stops being a black box.** The model can delegate a sub-task to a child agent and get the result back inside the same conversation — recorded, replayable, inspectable.
- **Async work is never silently lost.** A screener run, a payment confirmation, or a scheduled job that can't run now is queued, retried with backoff, and visible in one place.
- **Multi-step work survives restarts and pauses for a human.** The paid-screener → trade saga can pause for approval and resume with its full context.
- **Every run has one trace.** The user — and the operator — can see what an agent did, why, and what it cost, in one place, per tenant.

### Risks eliminated

- State invisible to cross-agent queries and keyed by free-form strings with no foreign key (Gap 1) — eliminated by the D1-backed shared state.
- Per-agent hand-rolled lifecycles that die on eviction (Gap 2) — eliminated by the one Lifecycle.
- Raw `idFromName`/`.get()` addressing and direct binding stubs that land calls on the wrong instance (Gap 3) — eliminated by name-addressed routing.
- The Orchestrator calling itself as "delegation" (Gap 4) — eliminated by `agentTool()`.
- Duplicate queue substrates and alarm paths that lose work (Gap 5) — eliminated by the one queue.
- Workflows no agent can start or track (Gap 6) — eliminated by `runWorkflow()`.
- Traces per-surface instead of per-run, and an audit chain that covers writes but not reads (Gap 7) — eliminated by the Lifecycle observability wiring.
- A firing substrate that double-fires or misses fires when an instance is evicted (Gap 8) — eliminated by consuming the redesign's firing substrate, not by building a second one.

### Resources optimized

- Five hand-rolled agent lifecycles collapse into one Lifecycle; duplicate queue substrates collapse into one queue; duplicate delegation mechanisms collapse into one; per-agent state homes collapse into one D1 store. Each collapse is a retirement by deprecation, not deletion (ADR 0042 rule 21).
- The build concentrates in three hubs (TekHub, WisHub, RSIHub); the other six hubs consume the substrate and own only their cross-lane dependencies — no lane builds another lane's work.
- S0 is the one design cost: every slice after it builds against a contract that already exists, instead of each slice re-deciding the state shape, the queue, or the serialization mechanism.

### User-journey improvements

- **Chat:** a schedule or job question gets its real state in one round, from shared state — not a guess, not "I can't see that".
- **Scheduled work:** a goal that runs monthly runs monthly — not daily because a tick re-fired it, and not never because its alarm died with an evicted instance.
- **Money work:** the pay → screen → trade saga pauses for approval and resumes with full context; a payment workflow waits for confirmation without holding an agent instance open.
- **Operators:** one queue to watch, one trace per run to diagnose, one place to see async work — instead of five substrates and scattered logs.

### Measurable success criteria (KPIs)

- 0 direct `idFromName`/`.get()` call sites remaining (all routing by name).
- 0 DO SQLite `setState` writes remaining (all agent state in D1).
- 1 queue substrate; 1 workflow surface (`runWorkflow()`); 1 Lifecycle per agent.
- 1 trace per run, end to end, per tenant (REQ-8).
- State reads p95 < 1s.
- 0 duplicate implementations — the One-Way register (#7048) clean on the program's slices.
- Firing: 0 double-fires, 0 missed fires in the verification window (via the redesign).

---

# 2. WHAT SHOULD BE DONE — the work, gap by gap, in order

Order rationale: design first (S0), then the state the rest depends on (S1), then the Lifecycle that hosts everything (S2), then the three adoption surfaces (S3 routing, S4 tools, S5 queue), then the durable-work surface (S6 workflows), then observability (S7), then the two things that ride the scheduling redesign (S8 firing substrate — a dependency, not a build — and S9 scheduling on the Lifecycle).

## Gap 1 — D1-backed shared-state capability (the headline gap)

**What it enables for the user:** any agent can find, read, and resume any other agent's work (see §1).

**What it is:** the Cloudflare Agents SDK's State capability — the `State` interface installed as `lifecycle.use(state)`, storing state in D1 behind the one state port. Today state is DO SQLite `setState`/`onStateChanged`, per-agent, per-instance, invisible to cross-agent queries and keyed by free-form strings with no foreign key to any definition. The mapping found **0 uses** of `Lifecycle.install`/`use()` on main; `setState` is used directly everywhere. The D1 store for *schedules* exists (#6503, migration 0092, `unified_schedules`); there is no D1-backed shared-state capability for *agent state*.

**Builds on (reuse — name the entry):** ADR 0040, "D1 as the system of record for all durable application data. DO holds no system-of-record data." (accepted); the #6503 D1 store pattern (`D1UnifiedScheduleAdapter`, migration 0092, fail-closed on unbound `AGENT_DB`, no DO fallback); the #6101 run-ledger move (D1 `D1JobRunRecordStore` is the one writer); `src/data/schemaComponent/ormCatalogue.ts` — the single home for `mas_*` DDL.

**Depends on:** S0 (the design settles the state shape — tension T1 in §3: 3NF vs the literal-one-table ruling, and the serialization question); #5868 (CDO, open — why SessionStore can't be in D1; the audit-chain serialization question is the same class of problem as ADR 0040's promotion-unit problem); #6562 (open — schedule-path run records; S0 reconciles it against #6101).

**Owner lane:** RSIHub (CAIO) builds — agent lifecycle infrastructure is CAIO's provision per platforms.md §3 — with WisHub (CDO) owning the D1 data-foundation review. Not CBO's build.

## Gap 2 — Lifecycle / capability adoption

**What it enables for the user:** agents start reliably and stay up; jobs, scheduled tasks, and WebSocket connections survive restarts; the platform can add or remove an agent without a code change to every caller.

**What it is:** adopt the SDK's `Lifecycle` — `Lifecycle.install`/`use()` — on the agents: `onStart` runs the table-creation, seeding, and event registration; `jobs.push`/`onJob` dispatches jobs with their own queue and an optional `runJob` hook; `onRequest` runs the middleware chain; `onWebSocketUpgrade` handles the HibernatingWebSocket negotiation. Today **0 uses** on main. The agents hand-roll all of it (the Orchestrator's `onStart`/`onRequest`/`onError`/`onAlarm` in `src/agents/orchestrator.ts`, the alarm plane in queue.ts, the per-agent `onStart` tables).

**Builds on:** the #3708 lifecycle product ([Agentic Platform product] Agent lifecycle & scheduling — state, scheduling, observability, open, verified live) — this slice is the build half of #3708; the Orchestrator's existing `onStart`/`onRequest` structure (extracted once into the Lifecycle, not copied); ADR 0042's ruling "Keep in DO only what cannot be moved — and it must be justified as an exception" — the Lifecycle's DO-resident pieces (alarms, hibernated sockets) are the justified exceptions, named in S0.

**Depends on:** S0; Gap 1 (the Lifecycle's State capability is the D1 state from Gap 1); the #6928/#6935 fix in flight (the 33 deterministic route/service/code → agent sites being fixed — the Lifecycle must not re-introduce a DO call path the fix is removing).

**Owner lane:** RSIHub (CAIO) + TekHub (CTO, shared runtime). Not CBO's build.

## Gap 3 — `getAgentByName` adoption (routing)

**What it enables for the user:** any agent can call any other agent by name — as a tool, or agent-to-agent — and the call lands on the right instance. A new agent is addressable the moment it is registered; no caller needs a code change to reach it.

**What it is:** adopt the SDK's name-addressed RPC (`getAgentByName`, `AgentClient` for `agent.fetch`). Today **0 uses** in `src/`. Routing goes through `routeAgentRequest` and the `actorGateway.stub/dispatch`, plus raw namespace `idFromName`/`.get()` in four places (searchHub, dataLifecycle, adminTenantQueues, orchestratorMigration) and direct binding stubs (`env.X_AGENT`, meshDoors — the dominant mechanism). The A2A resolution layer (`src/a2a/resolution.ts`) resolves all 13 agent names, but the Orchestrator's five surface names all resolve to ONE shared OrchestratorAgent instance.

**Builds on:** `src/a2a/resolution.ts` (the existing name→agent resolution — enhanced, not replaced); the `actorGateway` typed RPC (re-pointed at name-addressed stubs); the SupraReg registry (suprahub.md §5 rule 2 — capabilities resolved through SupraReg, never by calling another hub's implementation directly); #3708's routing half.

**Depends on:** S0; #6667 (CISO, open — stable internal identity for the chat agent principal; the PDP half of G3) — name-addressed routing must carry the resolved principal or it re-creates the identity gap G3 exists to close; #6666 (open — chat turn derives a resolvable principal).

**Owner lane:** RSIHub (CAIO). CISO owns #6667 (separate issue, CISO lane — CBO files only, does not build).

## Gap 4 — `agentTool()` adoption (agent tools)

**What it enables for the user:** the model can delegate a sub-task to a child agent and get the result back inside the same conversation — with the delegation recorded, replayable, and inspectable. Multi-agent work stops being a black box.

**What it is:** adopt the SDK's `agentTool()` — the assistant can invoke an agent as a tool with a typed schema, detached runs, and a durable `onFinish` callback that persists the result. Today **0 uses** on main; the only delegation that exists is `runAgentTool` on the Orchestrator (`src/agents/orchestrator.ts:1502`, one call site). The Orchestrator's five surface names (orchestrator, search, tasks, memory, nlq) all resolve to one shared instance, so "delegation" today is the Orchestrator calling itself.

**Builds on:** the one existing `runAgentTool` delegation (the pattern, extracted once into `agentTool()` — not a second delegation mechanism); the `manage_agent_schedule` / `manage_tenants` MCP tools (the chat/MCP tool surface the delegation rides — agents call functions over MCP, per the agent-shape ruling); the run ledger (D1, #6101) — every delegation writes a run record, so it is replayable.

**Depends on:** S0; Gap 3 (delegation addresses the child by name); Gap 1 (the parent run registry lives in D1 shared state, so a detached run's result is visible to the parent even after a restart).

**Owner lane:** RSIHub (CAIO). Not CBO's build.

## Gap 5 — Agent `queue()` decision and build (the one queue)

**What it enables for the user:** async work is never silently lost. A screener run, a payment confirmation, or a scheduled job that can't run now is queued, retried with backoff, and visible in one place.

**What it is:** decide, once, the queue substrate — then build it once. The SDK offers Agent `queue()` (per-agent, per-job, with retry/backoff, `queueJob` on lifecycle). The platform already has Cloudflare Queues (the QueuePort consumer in queue.ts — screener events, job-pipeline events) and Workflows (durable execution). Today **0 uses** of Agent `queue()`; the mapping found no decision whether it is the right substrate. The #6928 slice 1–4 work already moved queue consumers off DO calls; the remaining question is which queue the agents themselves use.

**Builds on:** the Cloudflare Queues transport (#2869 — CLOSED, verified live — producer/consumer persisted stages + queue pub/sub + throttling is decided); the QueuePort consumer in queue.ts (re-pointed, not duplicated); the #6931 queue-consumer slice (closed — its consumers are the first tenants of the one queue).

**Depends on:** S0 — the decision is S0's, not this slice's: Agent `queue()` vs Cloudflare Queues vs Workflows, against DQ3 (firing substrate) and DQ8 (firing claims). The decision criteria: exactly-once claims (DQ8), retry/backoff policy, DLQ, visibility (one place to watch), and the DO rule (the queue must not run an agent in a DO unless the work is agentic). The scheduling redesign's DQ3/DQ8 are the same decision for the firing substrate — S0 settles both together so the platform does not end up with two queue decisions.

**Owner lane:** TekHub (CTO, substrate) + RSIHub (CAIO). OpsHub (COO) consumes (SupraExe). Not CBO's build.

## Gap 6 — `runWorkflow()` adoption (durable work)

**What it enables for the user:** multi-step work that survives restarts and pauses for a human. The paid-screener → trade saga (CAIO #2041) can pause for approval and resume with its full context; a payment workflow can wait for confirmation without holding an agent instance open; a job pipeline can be watched step by step.

**What it is:** adopt the SDK's `runWorkflow()` — start and track a Workflow from inside an Agent by name, `onWorkflowProgress`/`onWorkflowComplete` callbacks, `waitForApproval()` as a HITL stage type. Today **0 uses** on main. The five Workflow bindings exist and are wired (trading-trade, payment, saga, job-pipeline, discrete-job), the engine is LIVE in pipeline use (#3700 CLOSED), and the family adoptions #3550–#3555 are filed — but no agent starts or tracks a workflow through `runWorkflow()`.

**Builds on:** the five existing Workflow bindings (the engine — reused, not rebuilt); #2041 (CAIO, open — the cross-domain saga is the first consumer and the proof the adoption works); the family adoptions #3554/#3555 (open — payment and saga stages onto the one engine; this slice is the agent-side half they ride); HITL as a general SupraFlo stage type (#6844, open, filed only — the approval stage this slice consumes).

**Depends on:** S0; Gap 3 (workflows are addressed by name); Gap 1 (workflow progress lives in D1 shared state, so it survives restarts); Gap 5 (the queue decision — workflows and the queue must not become two competing durable-work substrates).

**Owner lane:** RSIHub (CAIO) + TekHub (CTO, SupraFlo). CAIO owns #2041. Not CBO's build.

## Gap 7 — Lifecycle observability wiring

**What it enables for the user:** every run has one trace. The user — and the operator — can see what an agent did, why, and what it cost, in one place, per tenant. A failed run can be diagnosed from its trace instead of reconstructed from scattered logs. Audit covers reads as well as writes.

**What it is:** wire the SDK's observability into the Lifecycle — `events.emit` / the `agents:*` channels, model-call tracing (`useAgentModelCallTrace`, `useAgentModelCallLog`), the `agent-run`/`agent-run-detail` traces, and the one-trace-per-run discipline (REQ-8). Today **0 uses** of `events.emit` / `agents:*` channels on main. The ledger/audit chain exists but lives inside the Orchestrator DO and SessionStore; the traces are per-surface, not per-run.

**Builds on:** #3499 (open — [Capability S15] Observability, every agent observes and emits its own) and #3715 (open — [Agentic Platform product] Agent observability, full self-observability) — this slice is the build half of both; the existing ledger/audit chain (the audit discipline, extracted into the observability wiring — not a second audit chain); SupraLin (the observability capability); the OTEL/AOP standards.

**Depends on:** S0 (the telemetry-vs-outbox line: is the observability surface the agent events, or an outbox table in D1, or both — S0 decides); Gap 1 (trace context rides the D1 shared state so a trace survives the agent that started it); #5868 (the audit chain's D1 home — the same CDO answer Gap 1 needs).

**Owner lane:** RSIHub (CAIO) + WisHub (CDO, SupraLin). Not CBO's build.

## Gap 8 — Firing substrate (DQ3) — a dependency, not a build slice

**What it enables for the user:** schedules fire exactly once, on time, even if the agent restarts. No double-fires, no missed fires, no silent drift. A goal that runs monthly runs monthly — not daily because a tick re-fired it, and not never because its alarm died with an evicted instance.

**What it is:** the replacement for the DO alarm plane. The design question (redesign DQ3) is unfiled as a build: Worker cron polling D1 vs Cloudflare Queues vs Workflows vs Agent `queue()`. The mapping found no firing-substrate build issue. The DO alarm plane is still the firing substrate today (the #6503 cutover kept it: "alarm plane stays DO alarms" was the cutover state, not the target — Mars ruled the no-DO target 2026-11-26).

**Builds on / depends on:** this is the scheduling redesign's build, not this program's. The redesign (S0–S12, draft delivered 2026-11-26, awaiting Mars's go) carries DQ3 and its S8 (one dispatch funnel) — **this program consumes the redesign's firing substrate and must not build a second one.** If the redesign is not approved, this program's S0 re-plans the firing substrate as a slice of this program instead — one build, two consumers, never two builds. ADR 0042 (accepted) already governs the scheduling half: "No KV, no DO — just D1", "Keep in DO only what cannot be moved — and it must be justified as an exception", "Deprecate code, not delete code".

**Owner lane:** the redesign's lane (CBO drafted it; the SupraTik program #3121 is the vehicle, owner CTO per #6928's lane). This program records the dependency; it does not own the build.

---

# 3. ALIGNMENT WITH suprahub.md

## The fit, in the doc's own words

**The platform definition.** suprahub.md §1.2:

> "The platform is a network of nine domain hubs, plus seven further functions."

This program is the agentic substrate of that network — the runtime the nine hubs' agents run on. It does not add a hub. It makes the existing hubs' agents run on one Lifecycle, one state, one routing, one queue, one workflow surface, one observability.

**Ownership.** suprahub.md §3 assigns all 28 ownable capabilities; the program's slices land inside existing ownership, not outside it:

> "SupraHub is not a capability. It is the platform, owned by the CEO as a whole (stewards the SupraWay catalogue, not a capability)."

TekHub (CTO) owns 8 — SupraFlo, SupraTik, SupraQue, SupraVia, SupraPub + substrate stewardship of SupraSet, SupraReg, SupraWho. WisHub (CDO) owns 4 — SupraTap, SupraKno, SupraLin, SupraRec. RSIHub (CAIO) owns SupraSyn and, per platforms.md §3, provides the shared agent lifecycle and evaluation infrastructure. The program's build lanes (§4) follow this table exactly — no slice is assigned to a hub that does not own the capability it touches.

**Composition — the rule the whole program obeys.** suprahub.md §5:

> Rule 2: "Hubs consume each other's capabilities through explicit contracts (HTTP API, MCP, events) resolved through SupraReg — never by calling another hub's implementation directly."
> Rule 3: "Every cross-hub call rides the substrate, with SupraWho identity and SupraLin trace context."
> Rule 5: "One engine, one scheduler, one ingress, one ledger, one delivery path."

Gap 3 (`getAgentByName`) is Rule 2 implemented for agents: name-addressed calls resolved through the registry, never a hardwired binding. Gap 7 (observability) is Rule 3: every call carries SupraWho identity and SupraLin trace context. Gaps 5 and 6 (one queue, one workflow surface) are Rule 5: one engine, one scheduler. The MCP-consumption rule (every service exposed as MCP and consumed via MCP; agents hold no service code) is the agent-side restatement of Rule 2 — and the program's S0 sequences the still-unfiled platform-wide MCP ADR so the consumption rule is recorded, not just remembered.

**Stateless services, state in named homes.** suprahub.md §10, REQ-10:

> "Services are stateless. State lives only in the named durable homes — D1 (SupraRec), R2, or a hub's own registered store — never inside a service's memory or local disk."

Gap 1 (D1-backed shared state) is REQ-10 for agents: agent state leaves the DO's memory and lands in the named durable home (D1). ADR 0040 is the same decision in ADR form ("D1 is the system of record for all durable application data. DO holds no system-of-record data."). The program implements REQ-10; it does not re-decide it.

**Observability from v1.** suprahub.md §10, REQ-8:

> "Observability is built in from the first version, per tenant, and covers logs, metrics, traces, and performance profiling… In SupraHub this is one trace per run across every hub worker it touches, the SupraWho traceId carried end to end (§8); SupraLin traces over SupraRec records (§3). Observability lives in the control plane (§7, decided 2026-12-02) — the live signals the control plane decides on — and it is built in from v1 either way."

Gap 7 is REQ-8 for the agent runtime: one trace per run, SupraWho traceId end to end, SupraLin over SupraRec records. The lifecycle doc §11 already rates the ledger/audit Live and traces Partial — Gap 7 closes the Partial.

**Tenancy below the application.** suprahub.md §10, REQ-3:

> "In SupraHub, SupraWho carries the validated tenant scope, SupraSec enforces policy at the data-access layer, and SupraRec's D1 home is the one ledger, partitioned by tenant."

Gap 3 depends on #6667/#6666 for exactly this reason: name-addressed routing must carry the validated tenant scope, or it re-creates the identity gap. Gap 1's D1 state tables are tenant-partitioned by the same rule — tenancy enforced by the data-access layer, never by developer convention.

**API-first.** suprahub.md §10, REQ-5:

> "Every interface starts as a contract (OpenAPI 3.1, AsyncAPI, SDL, or .proto) written before the implementation."

The program is design-first (S0: design issue + ADR 0043 + design doc, then slices) for the same reason: the capability contracts exist before the code, and the S0 design is the contract the slices build against.

**The agentic equivalent.** suprahub.md §16.2 defines how an agent runs on the platform: an agent discovers a capability in SupraReg, is decided by SupraSec, scoped by SupraWho context, runs in SupraBox where untrusted, and delivers through SupraPub. This program builds the substrate that equivalent runs on: SupraReg resolution is Gap 3; SupraSec decision is the #6667 dependency; SupraWho scoping is Gap 1's tenant partitioning and Gap 3's principal; SupraBox is the sandbox the agent's tools run in (already a system tool); SupraPub delivery is the existing channel surface. The program does not invent a new agentic model — it makes the §16.2 model real.

**The operating patterns.** supraway.md (SW-1…SW-16) — the program adopts the ways that fit and names the ones it does not: SW-7 (one trace per run) is Gap 7; SW-9 (stateless services, state in named homes) is Gap 1; SW-10 (event-driven, queue as the seam) is Gap 5; SW-13 (registered — every capability in SupraReg) is Gap 3 and the S10 register; SW-14 (configured — no hardcoded values) is the standing rule the slices obey; SW-15 (recorded — every run in the ledger) is Gaps 1, 4, and 6; SW-16 (attributed — every run carries its tenant, its agent, its cost) is Gap 7.

**The directory change is deferred — the program builds in place.** suprahub.md §4: the directory change (capabilities into `src/supra/<capability>/`, platforms into `src/platforms/`) was DEFERRED 2026-12-02 — build capabilities, dedupe, one-of-everything first; hub-by-hub migration later; which hub first still open. This program therefore builds the capabilities in the current single-Worker layout (`src/agents/`, `src/services/`, `src/data/`) and does NOT trigger a directory migration. The S10 slice records the `src/supra/` home each capability moves to at cutover, so the migration is planned, not improvised.

## Tensions, named honestly

**T1 — The State capability has no SupraStack home.** supralab.md names 29 entries and says:

> "These twenty-nine names are canonical. Alias variants — 'Flo', 'j-stack', 'SupraHub workflow', 'the scheduler agent' — are not used."

The Cloudflare Lifecycle and State capabilities are not among the 29. The program's S0 must decide: (a) a new named capability (supralab.md update + owner decision — a 30th name), or (b) the capabilities are registered as `lifecycle.use()` capabilities under the #3708 lifecycle product (RSIHub), implemented once, with no new Supra name. **Recommendation: (b).** Do not mint a new Supra name until the capability has proven itself in use; the naming question goes to the owner with the S0 design as evidence. If Mars wants it named, the name is decided then, not assumed now. The BUILT/OPTIMIZED/RETIRED table in §6 is written on that basis.

**T2 — ADR 0040's open problem is this program's hardest design question.** ADR 0040 accepts D1 as the system of record but records, as an open design problem, that the promotion unit (a DO `transactionSync` wrap) has no D1 equivalent and that "Catalog ↔ weights consistency is eventual, not atomic." The same class of problem blocks Gap 1 and Gap 7: the audit chain's serialized append (#5868) has no D1 equivalent today. S0 must design the serialization mechanism (versioned conditional writes, a saga with idempotency, or a named exception) — it must not assume D1 can serialize. If no mechanism exists, S0 names the exception and the DO remnant it justifies, per ADR 0042's rule: "Keep in DO only what cannot be moved — and it must be justified as an exception."

**T3 — The redesign overlap.** The scheduling redesign (S0–S12, draft delivered 2026-11-26, awaiting Mars's go) and this program overlap on three things: the D1 store, the dispatch funnel, and the firing substrate (DQ3/DQ8). The rule is one build, two consumers: the redesign builds the scheduling substrate; this program consumes it (Gap 8) and builds only the agent-platform half. If Mars approves only one of the two programs, the approved one's S0 re-plans the shared pieces. Neither program may build the firing substrate twice.

**T4 — The #6928 boundary.** The #6928 program (6/7 slices closed; #6935 open, discussion in progress) and the 33-site fix in flight set the boundary this program runs inside: no api/mcp/service/code calls agents or runs in a DO unless it is an RSI/ASI/agentic/reasoning/non-deterministic task; the only allowed channels are Chat, Email, Voice, Slack, Webhook. The Lifecycle adoption (Gap 2) and the queue decision (Gap 5) must not re-introduce a DO call path the #6935 fix is removing. The #6935 fix lands first; this program builds on top of it, not beside it.

**T5 — The MCP-consumption ADR is still unfiled.** Mars decided 2026-11-26 that every service is exposed as MCP and consumed via MCP, with its own ADR (separate from the scheduler redesign's ADR). That ADR does not exist yet. This program's S0 sequences it: the ADR is filed alongside the program's design issue, so the consumption rule governs the slices from the start.

---

# 4. THE PROGRAM

## Name

**Primary: [Enterprise Architecture] One Agent Platform: Lifecycle, D1 shared state, routing, tools, queue, workflows, observability**

Reason: it follows the #6928 naming pattern (`[Enterprise Architecture] …` + the outcome stated plainly) and names the whole scope in the title, so the program is findable by what it builds.

**Alternative: [Program] SupraHub Agentic Substrate: adopt the Cloudflare Agents capabilities once**

Reason: shorter, SupraHub-framed, and states the one-of-everything rule in the title ("once"). Weaker because it does not name the capabilities in the title, so a reader has to open the issue to know the scope.

## Structure — design-first, then slices

Following the #6928 pattern and the redesign draft: a design issue + ADR first, then slices in order, one PR per slice, debrief after each go/no-go, §18 verification on the landing SHA. Cross-lane items are separate issues for that lane — CBO does not build another lane's work. The program's parent issue carries the slice ledger (R-2 rule: the sub-issues are created in the same motion as the parent, with real links, before the filing is reported done — at build start for this program, per the owner's direction; no sub-issues are filed with the program issue itself).

**S0 — Design + ADR 0043 (blocks everything).**
Settles: the SupraStack home for the Lifecycle/State capabilities (tension T1 — recommendation (b), no new Supra name); the D1 state shape (3NF vs the literal-one-table ruling — the one-table ruling was made for *scheduling*; S0 states whether shared agent state shares the scheduling store or is its own D1 shape, and reconciles it with the 3NF directive or names the exception); the serialization mechanism for the audit chain (tension T2 — versioned writes, saga, or a named DO exception); the queue substrate decision (Gap 5 — Agent `queue()` vs Cloudflare Queues vs Workflows, against DQ3/DQ8); the firing-substrate dependency (Gap 8 — consume the redesign, or re-plan if unapproved); the telemetry-vs-outbox line (Gap 7); the `getAgentByName` / `agentTool` / `runWorkflow` adoption decisions; the MCP-consumption ADR sequencing (tension T5). Delivers: design issue + ADR 0043 + design doc + the slice ledger. Owner: RSIHub (CAIO) leads; CBO files. Depends on: Mars's go on this plan.

**S1 — D1-backed shared-state capability.** Closes Gap 1. Builds the State capability (`lifecycle.use(state)`, D1 store behind the one state port), migrates `setState`/`onStateChanged` off DO SQLite, registers the capability in SupraReg. Depends on: S0; #5868 (CDO — the audit-chain answer); #6562 (reconciled in S0 against #6101). Owner: RSIHub (CAIO) builds, WisHub (CDO) reviews the D1 foundation.

**S2 — Lifecycle adoption.** Closes Gap 2. Installs the Lifecycle on the agents (`onStart` tables/seeding/events, `jobs.push`/`onJob`, `onRequest` middleware, `onWebSocketUpgrade`), extracts the Orchestrator's hand-rolled lifecycle once into it, names the justified DO exceptions (alarms, hibernated sockets). Depends on: S0, S1. Owner: RSIHub (CAIO) + TekHub (CTO).

**S3 — `getAgentByName` routing adoption.** Closes Gap 3. Replaces raw `idFromName`/`.get()` and the direct binding stubs with name-addressed RPC; sub-agent URL routing; resolution through SupraReg. Depends on: S0, S2; #6667 (CISO) + #6666 (the identity/principal half — separate issues, CISO lane). Owner: RSIHub (CAIO).

**S4 — `agentTool()` adoption.** Closes Gap 4. Model-delegated child agents with typed schema, detached runs, durable `onFinish`, parent run registry in D1. Depends on: S0, S1, S3. Owner: RSIHub (CAIO).

**S5 — The one queue.** Closes Gap 5. Implements S0's queue decision once (the one queue + retry/backoff policy + DLQ + one place to watch); re-points the QueuePort consumer; retires the duplicate substrates. Depends on: S0 (the decision). Owner: TekHub (CTO) + RSIHub (CAIO); OpsHub (COO) consumes.

**S6 — `runWorkflow()` adoption.** Closes Gap 6. Agents start and track Workflows by name; `onWorkflowProgress`/`onWorkflowComplete`; `waitForApproval()` HITL stage; progress in D1 shared state. Depends on: S0, S1, S3, S5. Owner: RSIHub (CAIO) + TekHub (CTO, SupraFlo). First consumer: #2041 (CAIO saga).

**S7 — Lifecycle observability wiring.** Closes Gap 7. `events.emit` / `agents:*` channels, model-call tracing, one trace per run (REQ-8), audit of reads as well as writes. Depends on: S0 (telemetry-vs-outbox line), S1; #5868 (CDO). Owner: RSIHub (CAIO) + WisHub (CDO, SupraLin). Builds on #3499 + #3715 (open).

**S8 — Firing substrate: CONSUMED, not built.** Closes Gap 8 by dependency. The scheduling redesign builds the firing substrate (DQ3/DQ8); this program consumes it. If the redesign is not approved, S0 re-plans this as a build slice of this program. Owner: the redesign's lane (SupraTik program #3121, ADR 0042). This program records the dependency.

**S9 — Scheduling on the Lifecycle.** The agent-side scheduling API (`schedule`/`scheduleEvery`/`listSchedules`/`cancelSchedule`) on the Lifecycle; the six system schedules and the goals tick ride it; keepAlive discipline. Depends on: S0, S1, S2; the redesign's store (S1) and dispatch funnel (S8). Owner: RSIHub (CAIO), rides the redesign.

**S10 — Docs + register + platform entries.** SupraReg entries for every capability built; suprahub.md / supralab.md updates only if S0 named a new capability; platforms.md + the platform-plan doc updated; the #7048 One-Way register covers the one-way check (CPO owns #7048 — separate issue, CPO lane). Depends on: S1–S9. Owner: CBO files; CPO owns #7048/#7049.

**S11 — Verification + close-out.** Live proof in the deployed app (signed-in checks, one trace per run demonstrated end to end); KPI targets per enhancement (§1); §15 report; program close-out. Owner: CBO (verification, as with #6928 §18).

## Sequencing against the other programs in flight

- **#6928 / #6935 first.** The 33-site fix lands before S2 (Lifecycle adoption) — S2 must not re-introduce a DO call path the fix removes.
- **The scheduling redesign is a dependency, not a competitor.** Gap 8 (firing substrate) and S9 (scheduling on the Lifecycle) ride it. If Mars approves the redesign, this program's S0 takes its DQ3/DQ8 decisions as given. If he does not, this program's S0 re-plans them.
- **#7048 (CPO) is the machine check.** Until the One-Way census test lands, this program enforces one-way by hand (name the entry reused in every PR), as CBO already does.
- **#5386 / #5387 (one MCP server, one API server — CDO, open)** are the surfaces the capabilities are consumed through. The program does not re-decide them; S0 records the dependency.
- **#6532 (COO, open — holistic duplication control)** is the registry this program's retirements feed. S10 files the program's duplicates into it.

---

# 5. PLATFORMS — which platforms the program spans

From the platforms model (`docs/agentic-org/platforms.md` — exists on main, 316 lines) and the ownership table in suprahub.md §3. The program spans **all nine domain hubs** (every hub's agents run on the substrate) but **builds in three** and **consumes in the rest**. What each platform gets:

| Platform (hub) | Role in this program | What it gets |
|---|---|---|
| **TekHub (CTO)** | Builds S2, S5, S6 (runtime, queue, SupraFlo). Substrate steward (SupraSet, SupraReg, SupraWho). | One Lifecycle, one queue, one workflow surface — the runtime its 8 capabilities run on, instead of five hand-rolled lifecycles. |
| **WisHub (CDO)** | Builds S1 (D1 foundation review), S7 (SupraLin). Owns the D1 data foundation. | Agent state as queryable D1 data (SupraRec's ledger discipline extended to state); observability over records (SupraLin over SupraRec). |
| **RSIHub (CAIO)** | Leads S0; builds S1–S4, S6, S7, S9 (the lifecycle product #3708). | The agent platform product itself: Lifecycle, state, routing, tools, workflows, observability — built once, reused by every agent. |
| **SecHub (CISO)** | Owns the cross-lane dependencies #6667 (identity/PDP) and the SupraSec decision on every name-addressed call. | Name-addressed routing that carries a resolved, PDP-checked principal — the identity gap closed, not re-created. |
| **InvHub (CIO)** | Consumes. SupraRes (simulation), SupraSim, SupraBox, SupraCap run on the substrate. | Agents whose state and traces are inspectable — simulations can be replayed from the D1 run record instead of reconstructed. |
| **FinHub (CFO)** | Consumes. SupraPay, SupraRev, SupraSub. First consumer of S6: the #2041 saga (pay → screen → trade) rides `runWorkflow()`. | Durable, pausable, auditable money workflows — approval pauses that survive restarts. |
| **ExpHub (CPO)** | Consumes. SupraExp, SupraSku; owns #7048/#7049 (One-Way) and #3774 (Lifecycle Studio). | The One-Way register gets the program's retirements; the Lifecycle Studio (#3774) gets a real Lifecycle to visualise. |
| **BizHub (CBO)** | Consumes + verifies. The commercial surfaces (BizCopilot, chat, schedules) run on the substrate; CBO owns S11 verification. | Chat that can see a schedule's or a job's real state; BizCopilot tools that delegate to named agents; the #6935 fix's boundary held. |
| **OpsHub (COO)** | Consumes. SupraExe; owns #6532 (duplication control) and the queue consumers (#6931 closed). | One queue to operate, one place to watch async work; the duplication registry fed by the program's retirements. |
| **GRCHub (CLO)** | Consumes. SupraPre. | Audit of reads as well as writes (Gap 7) — the compliance surface the program builds. |
| **OrgHub (CEO)** | Stewards the SupraWay catalogue; owns the program decision. | The §16.2 agentic equivalent made real — agents that discover in SupraReg, are decided by SupraSec, scoped by SupraWho, run in SupraBox, deliver through SupraPub. |

**Platforms the program does NOT span:** none of the nine hubs is untouched — every hub's agents run on the substrate. The build is concentrated in TekHub, WisHub, and RSIHub; the other six consume and own their cross-lane dependencies.

---

# 6. SUPRASTACK CAPABILITIES — BUILT / OPTIMIZED / RETIRED

Authoritative list: supralab.md on current main names **29 entries — 28 ownable capabilities** (SupraWay is the catalogue, not a capability; SupraHub is not a capability). Ownership per suprahub.md §3.

## BUILT (new)

| Capability | What is built | Home / owner | Mechanism |
|---|---|---|---|
| **D1-backed shared-state capability** (no new Supra name — see T1) | The State capability (`lifecycle.use(state)`, D1 store behind the one state port); `setState`/`onStateChanged` migrated off DO SQLite. | #3708 lifecycle product, RSIHub (CAIO); D1 foundation WisHub (CDO). | S1. Registered in SupraReg as a lifecycle capability. S0 decides the SupraStack home; recommendation is no new Supra name until the capability proves itself. If Mars wants it named, the name is decided then. |

One thing is BUILT. Everything else is an optimization of an existing capability or a retirement of a duplicate implementation. No new SupraStack capability is minted by this program.

## OPTIMIZED (enhanced / consolidated — the entry reused is named)

| Capability | Owner | What changes | Entry reused |
|---|---|---|---|
| **SupraTik** (scheduling) | TekHub (CTO) | Schedule-tasks via the Lifecycle (`schedule`/`scheduleEvery`/`listSchedules`/`cancelSchedule`); the agent-side scheduling API (S9); the firing substrate consumed from the redesign (S8). | ADR 0042 (SupraTik one-scheduler, accepted); the #6503 D1 store (`unified_schedules`); the six system schedules as stored D1 rows. |
| **SupraQue** (queues/events) | TekHub (CTO) | The one queue (S5): the queue decision implemented once, retry/backoff + DLQ + one place to watch. | #2869 (CLOSED — queue transport decided); the QueuePort consumer in queue.ts (re-pointed, not duplicated); #6931 queue consumers (closed). |
| **SupraFlo** (workflows/execution) | TekHub (CTO) | `runWorkflow()` adoption (S6): agents start/track workflows by name; `waitForApproval()` HITL stage; progress in D1 state. | The five existing Workflow bindings (trading-trade, payment, saga, job-pipeline, discrete-job); #3700 (CLOSED — the one engine); #2041 saga (first consumer). |
| **SupraVia** (ingress/routing) | TekHub (CTO) | `getAgentByName` adoption (S3): name-addressed RPC; sub-agent URL routing; resolution through SupraReg. | `src/a2a/resolution.ts` (enhanced, not replaced); the `actorGateway` typed RPC (re-pointed). |
| **SupraRec** (records/ledger) | WisHub (CDO) | The D1 run ledger extended to agent state and delegations (S1, S4, S6): every delegation and workflow writes a run record; universal recording rides the shared state. | #6101 (run ledger in D1 — the one writer `D1JobRunRecordStore`); ADR 0040 (D1 as system of record). |
| **SupraLin** (observability) | WisHub (CDO) | Observability wiring (S7): `events.emit` / `agents:*` channels, model-call tracing, one trace per run (REQ-8), audit of reads. | #3499 + #3715 (open — the observability product); the existing ledger/audit chain (the discipline, extracted — not a second chain). |
| **SupraReg** (registry) | TekHub (CTO, steward) | Every capability this program builds is registered (S10); name-addressed routing resolves through it (S3). | The SupraReg registry itself; suprahub.md §5 rule 2. |
| **SupraWho** (identity/context) | TekHub (CTO, steward) | The validated tenant scope rides every name-addressed call (S3) and every state read (S1); the SupraWho traceId is carried end to end (S7). | #6666 + #6667 (the identity/principal half — CISO lane, separate issues). |
| **SupraSec** (security/policy) | SecHub (CISO, substrate steward) | Policy decided at the data-access layer for state reads (S1) and name-addressed calls (S3); the PDP seam (#6667) is the enforcement point. | The IAAA PDP seam; #6667 (CISO). |
| **SupraSet** (configuration) | TekHub (CTO, steward) | The program's knobs (queue policy, retry/backoff, state shape) are externalized settings, manageable through UX — no hardcoded values (the standing rule). | The existing settings surface (`src/config/scheduleFrequencyFloor.ts` pattern — externalized, configurable). |
| **SupraSyn** (tool/code synthesis) | RSIHub (CAIO) | The agent-tool surface (`agentTool()`, S4) is the delegation mechanism the synthesis capability's agents call through. | The one existing `runAgentTool` delegation (extracted once into `agentTool()`). |
| **SupraBox** (sandbox) | InvHub (CIO) | Unchanged in scope, but the agents' tools now run in it through the MCP surface (the agent-shape ruling: agents call functions over MCP). | The existing sandbox agent / `run_sandbox_command` tool. |
| **SupraPub** (delivery) | TekHub (CTO) | Unchanged in scope; the five allowed channels (Chat, Email, Voice, Slack, Webhook) are the only ingress to the agents on the new substrate. | The existing channel surfaces (the #6935 CHANNEL 13 sites, which the program does not touch). |

## RETIRED (what it replaces + the retirement mechanism)

No SupraStack capability is retired as a whole. What is retired is **duplicate implementations inside capabilities** — the one-way rule applied to code, not to names. Each retirement is by deprecation, not deletion (ADR 0042 rule 21: "Deprecate code, not delete code"):

| Retired (implementation) | Replaced by | Mechanism |
|---|---|---|
| Per-agent hand-rolled lifecycle (`onStart`/`onRequest`/`onAlarm` scattered across agents) | The one Lifecycle (S2) | Extract once into the Lifecycle; the old handlers deprecated in the same PR. |
| DO SQLite `setState` / per-agent state homes | D1-backed shared state (S1) | Migrate per consumer with pin tests; old homes retained as read-through until the last consumer migrates, then deprecated (ADR 0040's per-table migration discipline). |
| Raw `idFromName`/`.get()` addressing + direct `env.X_AGENT` binding stubs | `getAgentByName` (S3) | Re-point per call site; the stubs deprecated when their last caller moves (the #6935 fix list is the call-site inventory). |
| The one existing `runAgentTool` delegation as a second mechanism | `agentTool()` (S4) | Extracted once; the old path deprecated, not duplicated. |
| Duplicate queue substrates (DO `mas_async_jobs` queue, `executeAsyncJob` alarm paths) | The one queue (S5) | Retire into the one queue; the DO queue's consumers moved first (#6931 pattern). |
| The DO alarm plane as the firing substrate | The redesign's firing substrate (S8) | Consumed from the redesign; the alarm plane deprecated when the redesign's substrate lands (ADR 0042: keep in DO only what cannot be moved, with a named justification). |
| Per-surface agent state stores (the Orchestrator DO ledger, SessionStore state) | D1 shared state + the D1 run ledger (S1, S7) | Gated on #5868 (CDO); the SessionStore mechanism group is the #6935 inventory's one mechanism group. |
| The Orchestrator's five surface names resolving to one shared instance | Named agents, each addressable (S3, S4) | The A2A resolution table updated; the shared-instance alias deprecated when its last caller moves. |

## NOT TOUCHED

- **SupraTap** (ingestion), **SupraKno** (knowledge), **SupraCap** (capital), **SupraRes** (research/simulation), **SupraSim** (simulation), **SupraPay** (payments), **SupraRev** (revenue), **SupraSub** (subscriptions), **SupraExp** (experience), **SupraSku** (catalog), **SupraSoc** (social), **SupraMkt** (marketing), **SupraExe** (execution/operations), **SupraPre** (governance), **SupraAud** (audit) — none of these capabilities is built, optimized, or retired by this program. They **consume** the substrate (their agents run on it) but their capability definitions do not change. SupraAud is the one exception to watch: Gap 7's audit-of-reads work may extend it, and S0 records whether that extension belongs to this program or to a CISO-owned follow-up — it is not assumed here.
- **SupraWay** — the catalogue of operating patterns, not a capability; the program adopts its ways (SW-7, SW-9, SW-10, SW-13, SW-14, SW-15, SW-16) and does not change it.
- **SupraHub itself** — not a capability; the program does not rename, split, or re-own it.
- **The five allowed channels** (Chat, Email, Voice, Slack, Webhook) and the **#6935 CHANNEL 13 sites** — the program does not touch them. The #6935 fix in flight owns that boundary.
- **The 2 AGENTIC sites** (the non-deterministic AI search endpoints) — not touched; they are agentic work by the DO rule.
- **The BizCopilot slices 4–8 (#4518–#4522)** — still on hold pending the discussion Mars asked for 2026-11-15. This program does not build them and does not assume their outcome.

## The one-way rule, applied

supralab.md §1.1:

> "Every capability change is full-stack and platform-wide, defined once, implemented once, reused — a second implementation is drift."

This program's compliance: one Lifecycle (S2), one state store (S1), one routing (S3), one delegation mechanism (S4), one queue (S5), one workflow surface (S6), one observability (S7), one firing substrate (S8, via the redesign). Every slice names the entry it reuses. Every retirement names the mechanism. Until the #7048 One-Way census test lands (CPO), the program enforces one-way by hand — the entry reused is named in every PR body.

---

# Appendix A — Corrections to stale records (found while drafting — read these first)

1. **Capability count: 29, not 23.** supralab.md on current main names **29 entries — 28 ownable capabilities** (SupraWay is the catalogue of operating patterns, not an ownable capability; SupraHub itself is not a capability). The count grew via #6947, #7013, #7033 (SupraExp, SupraRec, SupraSet, SupraReg, SupraPub, SupraWho, SupraPay, SupraVia, SupraWay, SupraRes, SupraRev, SupraSoc, SupraSub, SupraMkt, SupraSku added).
2. **ADR numbers: 0041 and 0042 are taken.** The redesign draft says its design ADR is "ADR 0041 (next number after 0040)". On current main, **ADR 0041 is `docs/architecture/adr/data/0012-catalog-definitions-json-files-first.md`** (accepted) and **ADR 0042 is `docs/architecture/adr/scheduling/0003-supratik-one-scheduler.md`** (accepted, approved as-is by the owner 2026-11-28, phase 1 merged as #6754 on 2026-11-29). The next free ADR number is **0043**. This program's design ADR is therefore **ADR 0043**. The redesign's ADR, if it is filed after this program's, takes the next number after that.
3. **Three issues the lifecycle doc treats as open are CLOSED (verified live 2026-12-02 ~21:00 EST):** #3700 (Generic workflow capability — the one workflow engine), #3741 (per-agent capability and choice configuration), #2869 (producer/consumer persisted stages + queue pub/sub + throttling). The workflow engine and the queue transport are decided/built; what is missing is the *agent-side adoption* (runWorkflow(), Agent queue()), not the engine.
4. **The run ledger already moved to D1.** ADR 0042 §Changes item 17: "the run ledger already moved to D1 (#6101, 2026-11-26). The DO adapter is a frozen stub, `D1JobRunRecordStore` is the one writer." #6562 (move schedule-path run-record writes to D1) is still OPEN (verified live) — S0 must reconcile whether #6562's scope is already covered by #6101 or still open, and must not re-build #6101.

# Appendix B — verification log

**Sources read (all on current origin/main, tip `0cb5a2c5b`):** `docs/supra/suprahub.md` (1341 lines), `docs/supra/supralab.md` (29 entries), `docs/supra/supraway.md` (SW-1…SW-16), `docs/agentic-org/platforms.md` (316 lines), `docs/architecture/agentic/agents-workflows-schedules-queues-platforms-lifecycle.md` (2129 lines), `docs/architecture/adr/data/0011-d1-system-of-record.md`, `docs/architecture/adr/data/0012-catalog-definitions-json-files-first.md`, `docs/architecture/adr/scheduling/0003-supratik-one-scheduler.md`, the gap mapping (`~/workspace/cbo-agents-capabilities/open-tasks-mapping.md`, 55 issues verified live via `issue_read`; code grounded on `43c3e6b26`), the scheduling redesign draft (`~/workspace/cbo-schedules-redesign/program-draft.md`).

**Issues verified live via connector `issue_read`, 2026-12-02 ~20:50–21:00 EST (all states as read then):**
Open: #3708, #6532, #7048, #7049, #5868, #6562, #6504, #6935, #6928, #5386, #5387, #6667, #2041, #7047, #3121, #6489, #6542, #4742, #4743, #6666, #3709, #3499, #3715, #3774, #3488, #3554, #3555, #3687.
Closed: #3700, #3741, #2869.
**Not verified live in this draft** (cited from the mapping / lifecycle doc — re-verify at filing): #6664, #6665, #6668–#6674, #6648–#6658, #3550–#3553, #6844, #6888, #6754, #6101, #6627, #6593, #6604.

**Open questions for Mars (not decisions in this plan):**
1. Program name — primary or alternative (§4)?
2. The SupraStack home for the Lifecycle/State capabilities — recommendation (b), no new Supra name; or mint a name (tension T1)?
3. Go on S0 (design issue + ADR 0043) — the only slice this plan asks to start?
4. The redesign overlap (tension T3) — approve the redesign alongside this program, or re-plan Gap 8 inside this program's S0?
5. The #6935 discussion — the §15 correction comment is still unposted (awaiting Mars's yes); the plan assumes the #6935 fix lands first.
