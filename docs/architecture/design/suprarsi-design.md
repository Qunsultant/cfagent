# SupraRSI agentic design

Program: #7591. Capability: SupraRSI (RSIHub-owned, `docs/supra/suprahub.md`;
owner rulings 2026-12-11 and 2026-12-12). This document is the living design record for the
agentic capability. Every slice PR updates the status table below in the
same PR that moves code; a slice that changes the design updates this
document first, in that PR. The consumption contract is
[`docs/supra/supraways/suprarsi-supraway.md`](../../supra/supraways/suprarsi-supraway.md)
(suprarsi-SW-1 build, suprarsi-SW-2 optimize, suprarsi-SW-3 consume, suprarsi-SW-4 thin agent). Owner ruling 2026-12-13: this document is the ONE agent-design source of truth; thin-agent design folds in below, no separate document; Section 11 fold-list consolidation targets this document (sub-issue #7715).

## Problem

The agentic capability was deliberately decomposed — substrate five
(SupraSec, SupraReg, SupraSet, SupraRec, SupraWho), TekHub runtime
(SupraFlo, SupraTik, SupraQue, SupraVia, SupraPub, SupraDoc), SupraSyn under
RSIHub, skill catalogue stewarded by RSIHub but owned by no capability —
so no capability owned the agentic lifecycle itself. Model access, plug-in ownership (suprahub.md §12,
open), and agent lifecycle had no named home: the model provider port
(#7580) landed beside its seam in `src/agents/model/` instead of a
capability folder because inventing a capability name unilaterally would
break the programme's own rule. Owner ruling 2026-12-11: SupraRSI owns the
agentic lifecycle, architecture, capabilities, tools, runtime, channels,
and MCP client. Owner ruling 2026-12-12: the agent-skills capability —
skills about the platform and any skill an agent needs to acquire — also
belongs to RSIHub under SupraRSI, owned, not stewardship-only; recursive
self-improvement creates skills (see Agentic-Skills below). Agents stay thin reasoning over deterministic capabilities
(off-DO ruling); SupraRSI owns the agentic layer around them, never the
deterministic work inside them.

## Design principles

1. One of everything: one agentic lifecycle, one model port, one tool
   registry, one channel registry, one skill catalogue, one MCP client,
   one barrel
   (`@supra/rsi` + lint, to be added — no alias exists yet).
2. Move, never copy: a slice is done only when the old path is retired and
   grep proves zero remaining imports of it. The model port (#7580) moves
   into `src/supra/suprarsi/` by rename; its structure is already standard.
3. No behaviour change in move slices: same turns, same tool calls, same
   records. Restructuring only; existing tests move with the code.
4. Provider- and model-neutral: provider, model, context window, and
   per-task models are configuration, never code. One OpenAI-compatible
   adapter covers Ollama local/cloud, OpenAI, and LiteLLM; the Workers AI
   adapter covers Cloudflare. A model id for one provider never reaches
   another provider's adapter; misconfiguration refuses by name (SW-54).
5. Thin agents, deterministic substrate: agent code is multi-modal,
   multi-model, multi-turn, multi-agent reasoning only. Business/domain
   logic and data live in deterministic capabilities on Workers/D1; no
   application data in a DO, no DO fallbacks, no DO-to-D1 data migration.
6. Channels are inbound doors, reused not rebuilt: email, Slack, and
   webhook ingress reuse TekHub's doors (SupraVia); SupraRSI owns the
   agentic task each inbound message starts, not the transport. Outbound
   delivery is SupraPub's, never a channel's.
7. Tools are registered capabilities, not agent-local code: every tool an
   agent can call is registered (SupraReg), schema-defined once, and
   consumed through the port. Where a tool overlaps an existing capability
   (Sandbox/SupraBox, Scheduler/SupraTik, Payments/SupraPay), SupraRSI
   consumes that capability — it never duplicates it.
8. Define once: the Drizzle schema is the single definition of agentic
   records (lifecycle state, budgets, tool/channel registries); door
   schemas derive via Drizzle-Zod. All defaults externalized (SupraSet)
   and UX-managed. Metering is a real gate (ADR 0045): no coverage, no
   model call.
9. Consumers call the port; nothing agentic runs except through SupraRSI.
   Hubs and products start agentic tasks through the lifecycle port and
   acquire skills through the skill port; SupraSyn (sibling under RSIHub)
   synthesizes tools, SupraRSI owns the skills that compose tools into
   behaviour and runs the agents that use them. Skills are distinct from
   tools (suprahub.md §17.2): a tool does a step, a skill decides which
   steps, in which way, to which standard.
10. Basic guidelines (owner, 2026-12-11): conformance, compliance, alignment;
    SupraHub homes with barrel/alias/registry, ports-only, structure flexible
    for renaming/reorg, all SupraHub folders created/used; libraries and
    frameworks over custom code; V2 API/MCP/services with field-level Zod, one
    schema → API + MCP; Drizzle schema the single source of truth,
    drizzle-kit generate only, never hand-written migrations, no row copies;
    no DO dependence, no deterministic code in agents or DOs; full-stack,
    platform-wide, permanent; deprecation in place (`.deprecated.ts`, zero
    implementation left behind); ADD.md compliance (AOP, OTEL); no hardcoded
    values — externalized/configurable + UX-managed; SupraTik is the only
    scheduling capability and it is a service — never SupraFlo, never an
    agent/DO; capabilities learned from `docs/supra/` and optimized as
    touched. Fleet first. Regression first.

## Agentic-Tools

Tools an agent can call, registered and consumed through the tool port:

- **Workspace** — the agent's working files and artifacts, owner-scoped.
- **Sandbox** — isolated execution for untrusted code; consumes SupraBox
  (InvHub-owned), never a second sandbox.
- **Browser** — web navigation and page interaction as a tool.
- **Web fetch** — fetch a known URL's content.
- **Web search** — search the web by query.
- **MCP servers** — external MCP servers consumed through the one MCP
  client; each server registered with its tool catalogue.
- **AI Search** — retrieval over indexed knowledge; local replacement is
  composed from local Vectorize + embedding model + local model (no
  Miniflare emulation exists); until then it refuses by name locally.
- **Payments** — agents own a budget and make transactions, goal-oriented.
  Not SupraPay (the platform payments path: gating, charging, receipts,
  reconciliation) and not SupraPub (delivery). Agent budgets are metered
  (ADR 0045) and every transaction is SupraRec evidence.

## Agentic-Skills

Agent skills are an owned area of SupraRSI (owner ruling 2026-12-12):
skills about the platform and any skill an agent needs to acquire belong
to RSIHub under SupraRSI. This replaces the earlier stewardship-only
framing of the skill catalogue (suprahub.md §17.2) — the catalogue is
owned here, registered through SupraReg's registry discipline, never a
second registry and never a separate ownable capability (the count stays
30). Scope:

- **Skill catalogue** — the one catalogue of named, versioned skills; a
  skill carries a version, an owner, and a change history, and a change
  is a new version, never a silent edit. The skill version a run used is
  SupraRec provenance (suprahub.md §17.2).
- **Acquisition** — an agent acquires a skill by registration through the
  skill port, never by copying skill text into agent-local code or
  prompts. An agent whose core feature has no registered skill does not
  run (suprahub.md §17.2).
- **Creation** — recursive self-improvement creates skills. Through the
  sandbox agent (the Sandbox tool above, consuming SupraBox), the agent
  experiments and learns; what it learns is distilled into a candidate
  skill — new, or an upgrade of an existing skill — based on what it is
  learning. The sandbox is where improvement is tried; the catalogue is
  where the result lives.
- **Upgrade lifecycle** — candidate → evaluated against evidence
  (SupraRec records, SupraAud judgement where it applies) → governed
  promotion with human approval → registered new version → acquired by
  agents → retired by deprecation in place when superseded. No automatic
  promotion: a learned skill or upgrade never promotes itself, however
  good its sandbox evidence looks. Self-improvement proposes; the
  governed loop, with human approval, disposes.

## Agentic-Channels

Inbound channels that start agentic tasks:

- **Chat** — the conversational surface; WebSocket transport.
- **Email** — inbound email starts an agentic task; ingress reuses
  TekHub's doors (SupraVia).
- **Voice** — spoken turns; STT/TTS refuse by name where no provider is
  configured.
- **Slack** — inbound Slack messages start agentic tasks; ingress reuses
  TekHub's doors.
- **Webhook** — inbound webhooks start agentic tasks; ingress reuses
  TekHub's doors; signing/replay is SupraSec, consumed via port.

## Agentic-runtime

- **Lifecycle** — create, run, pause, resume, cancel, retire an agent/task;
  one lifecycle state machine for every agent.
- **State** — durable agentic state in D1 (ACID); conversational runtime
  state only where ADR 0044's exception applies.
- **WebSockets** — live turn streaming to surfaces.
- **Scheduler** — agent wake-ups and recurring tasks are scheduled by
  SupraTik, the only scheduling capability, a service — SupraRSI consumes
  it, never a second scheduler, never an agent/DO alarm as the system of
  record.
- **MCP client** — the one client through which agents consume MCP
  servers; discovery, catalogue, and calls in one place.
- **Observability** — OTEL spans per turn/tool call, SupraLin traces over
  SupraRec records; every model call, tool call, and transaction is
  evidence.

## Structure

Target layout (today: no `src/supra/suprarsi/` home; the model port sits in
`src/agents/model/` pending its move):

```
src/supra/suprarsi/
  index.ts                  barrel — only import surface (@supra/rsi, to be added)
  core/
    lifecycle.ts            agentic lifecycle state machine
    modelPort.ts            model selection from configuration
    toolRegistry.ts         registered tools (SupraReg)
    skillRegistry.ts        skill catalogue + acquisition/upgrade lifecycle
    channelRegistry.ts      inbound channels (SupraReg)
    mcpClient.ts            the one MCP client
    config.ts               externalized defaults (SupraSet)
  ports/
    modelPorts.ts           provider port (Workers AI / OpenAI-compatible)
    toolPorts.ts            tool invocation port
    skillPorts.ts           skill acquisition + promotion port
    channelPorts.ts         inbound channel port (SupraVia doors)
    budgetPorts.ts          agent budget + transaction port (metered)
    statePorts.ts           lifecycle state store port
  adapters/
    workersAiAdapter.ts     Cloudflare binding (from #7580)
    openAiCompatibleAdapter.ts  Ollama local/cloud, OpenAI, LiteLLM (from #7580)
    d1LifecycleAdapter.ts
    d1SkillAdapter.ts       skill catalogue + version records (D1)
    d1BudgetAdapter.ts
  doors/
    agentDoors.ts           API v2 (OpenAPIHono) + MCP, Drizzle-Zod schemas
    channelDoors.ts         chat/voice inbound; email/Slack/webhook via SupraVia
```

## Capabilities used / not used

Used: SupraSec (identity, policy, webhook signing), SupraReg (tool/skill/
channel/MCP registries), SupraSet (configuration), SupraRec (evidence), SupraWho
(execution context), SupraFlo (deterministic stages around turns),
SupraTik (scheduling), SupraQue (triggers/retry), SupraVia (door ingress),
SupraPub (outbound delivery), SupraDoc (report outputs), SupraBox (sandbox
tool and sandbox-agent skill experimentation), SupraKno (memory/search),
SupraLin (traces), SupraAud (skill evaluation evidence), SupraSyn
(synthesized tools skills compose, sibling under RSIHub).
Not used: SupraPay (platform payments path — agent budgets are SupraRSI's,
settlement stays FinHub's), SupraTap (ingest — opposite direction),
SupraRes (screening — consumer only).

## Decisions on record

Owner ruling 2026-12-11: SupraRSI is created under RSIHub and owns the
agentic lifecycle, architecture, capabilities, tools, runtime, channels,
and MCP client, with the Agentic-Tools / Agentic-Channels / Agentic-runtime
groups as listed above. This closes suprahub.md §12's open plug-in
ownership question for agentic add-ons and gives model access (#7580) its
home. Ownable capability count goes 29 → 30. Overlaps are reuse, never
duplication: Sandbox consumes SupraBox, Scheduler consumes SupraTik,
inbound email/Slack/webhook reuse TekHub doors, agent Payments are
budget/transactions distinct from SupraPay and SupraPub. LiteLLM as model
router/AI gateway is the intended later step behind the same model port —
a configuration change, not a refactor.

Owner ruling 2026-12-12: the agent-skills capability belongs to RSIHub
under SupraRSI — skills about the platform and any skill an agent needs
to acquire. The skill catalogue is owned, not stewardship-only, and is
part of SupraRSI rather than a separate ownable capability. Recursive
self-improvement creates skills: through the sandbox agent the agent
improves itself, upgrades existing skills, and acquires new skills based
on what it is learning, with promotion governed and human-approved, never
automatic.

## Slice status (updated by every slice PR)

| Slice | Scope | State |
|---|---|---|
| 1 | Capability definition + design record (this doc, suprahub.md registration) | in this PR (#7592) |
| 2 | Model port home: #7580 lands, then moves `src/agents/model/` → `src/supra/suprarsi/` by rename + `@supra/rsi` alias | #7580 built/verified, landing queued; move not started |
| 3 | Agentic lifecycle state machine + D1 state | not started |
| 4 | Tool registry + registered tools (Workspace, Browser, Web fetch/search) | not started |
| 5 | MCP client consolidation (one client, registered servers) | not started |
| 6 | Channels: chat/voice doors; email/Slack/webhook inbound via SupraVia | not started |
| 7 | Agent budgets + transactions (metered, SupraRec evidence) | not started |
| 8 | AI Search local replacement (Vectorize + embeddings + local model) | not started; refuses by name locally today |
| 9 | LiteLLM model router behind the model port | not started; configuration change when it lands |
| 10 | Agent skills: catalogue, acquisition, sandbox-agent creation/upgrade loop, governed promotion | definition in this PR (#7592, owner ruling 2026-12-12); build not started |

Live verification is blocked while deploy is held by the owner; a merge is
not a deploy and no live proof is claimed until then. Slice states above
reflect only what was verified on main at writing (2026-12-11); a slice PR
that changes a state updates this table in the same PR.


## Thin agents (folded 2026-12-13, #5828)

Scope: how agents are built, thinned, deprecated, and optimized —
one model, one end state.

### 1. Purpose

Agents provide judgment under uncertainty. Deterministic systems
provide authority: state, flow, execution, evaluation criteria,
money, permissions. This design separates the two, defines the
delegation boundary between them, and defines how agents debate,
learn from each other and their environment, and continuously
improve without ever owning deterministic capability.

### 2. Principles

P1. Agent is thin. Tens of lines, agentic code only. It owns no
data, logic, config, or doors. Nothing depends on it owning
anything. It thins with every slice, never gains deterministic code.
P2. Deterministic core is authority. It decides, validates,
authorizes, accounts. Same input, same output, auditable, tested
without any agent.
P3. Delegation only. Agents reach capability exclusively through
API/MCP/A2A doors. No shortcuts, no direct DB/provider/env access.
P4. Agent-independence. Anything an agent can do is doable without
it through the same doors (UI, API, MCP, schedule), identically.
P5. Model proposes, deterministic code decides. Proposals are
validated at doors; identity, authorization, quota enforced there.
P6. Independent evaluation. No candidate judges itself. Promotion
only on verified net benefit against criteria the candidate did
not change.
P7. Memory is capability-owned. Inspectable, erasable, provenance
on every entry. Agents hold no private state.
P8. Standards over invention. Hexagonal ports/adapters, MCP tool
contracts, A2A agent cards, one schema source to API+MCP doors,
policy-as-code, OTEL across the boundary.
P9. Never-list absolute. No agent expands permissions, removes
approvals, raises spend, rewrites evaluation criteria, changes
production config, deploys, or takes unauthorized financial action.
P10. Deprecate means move out first. Needed code moves to its
capability home; dead remainder renamed `.deprecated.ts`, zero
consumers, archived out of `src/`. Files are not deleted.

### 3. Architecture

```mermaid
flowchart TB
  Owner[Human owner] -->|approves consequential actions| Doors
  subgraph Agentic[Agentic layer - judgment]
    Orch[Orchestrator agent]
    Spec[Specialist agents]
    Eval[Evaluator agent]
    Orch -->|delegate / debate| Spec
    Spec -->|proposals| Eval
    Eval -->|scores / dissent| Orch
  end
  Orch -->|A2A / MCP / API doors only| Doors
  Spec -->|doors only| Doors
  subgraph Deterministic[Deterministic core - authority]
    Doors[Doors: API / MCP / A2A<br/>auth, quota, validation, guardrails]
    Svc[Capability services / handlers]
    Ports[Ports] --> Adapters[Adapters]
    Doors --> Svc --> Ports
    Flo[SupraFlo: flow, jobs, state]
    Rec[SupraRec/Kno: records, memory, provenance]
    Svc --> Flo
    Svc --> Rec
  end
  Adapters --> Data[(D1 / R2 / providers)]
  Rec -->|reflection, lessons, feedback| Spec
```

```mermaid
sequenceDiagram
  participant O as Orchestrator
  participant S as Specialist
  participant E as Evaluator
  participant D as Door (deterministic)
  participant F as SupraFlo / Records
  O->>S: task + context reference
  S->>D: tool call (proposal)
  D->>D: auth, quota, validation, guardrails
  D->>F: execute / record with provenance
  F-->>S: typed result or typed error
  S->>E: proposal + evidence
  E-->>O: score, dissent, rubric result
  O->>D: accepted action (if consequential: owner approval first)
  D-->>O: outcome record
  O->>F: reflection lesson via door
```

### 4. Responsibility matrix

| Concern | Agent | Door | Capability service | SupraFlo/Rec |
|---|---|---|---|---|
| Reasoning, planning | Owns | - | - | - |
| Debate, critique | Owns | - | - | Records dissent |
| Tool selection | Proposes | Validates | Executes | Records |
| Validation, auth, quota | Never | Owns | Supports | - |
| State, flow, scheduling | Never | - | Requests | Owns |
| Data, schema, config | Never | - | Owns | Stores |
| Memory, lessons | Reads/writes via door | Mediates | Owns | Stores + provenance |
| Evaluation criteria | Never | Enforces | Owns | Records scores |
| Money, permissions | Never | Enforces | Owns | Records |
| Code changes | Proposes PR | Gates | Reviewed | - |

### 5. Industry approaches and adoption

| Approach (source) | What it proves | Adoption here | Rejected part |
|---|---|---|---|
| Orchestrator-workers (Anthropic) | Decomposition + isolated specialists beats monolith | Orchestrator routes, capability specialists propose, doors execute | Lead holding state |
| Evaluator-optimizer (Anthropic) | Independent scoring loop improves output | RSI core loop, rubric in capability, evaluator separate lane | Self-scoring |
| Multi-agent debate (Du et al.) | Argument rounds improve reasoning/factuality | Consequential proposals challenged by >=2 independent lanes, dissent recorded | Averaging away dissent |
| Reflexion / Self-Refine | Verbal reflection + episodic lessons improve retries | Post-run reflection via doors to capability memory, retrieved next run | Private agent memory |
| Voyager skill library | Verified reusable skills compound capability | Skills land as tested doors; catalogue grows, agent file does not | Unverified self-added tools |
| Handoffs + guardrails (OpenAI Agents SDK) | Explicit control transfer, deterministic checks | A2A handoffs via SupraReg, guardrails at doors | Implicit control flow |
| Graph orchestration (LangGraph) | Deterministic graph owns flow/state, agents are nodes | SupraFlo owns flow/state/checkpoints | Agent-owned checkpoints |
| Role crews (CrewAI/AutoGen) | Role/goal/tool clarity per agent | Role charters per lane, tools by reference | Conversation as state |
| DSPy optimization | Prompts compiled against metrics beat hand-tuning | Prompt/policy changes as measured experiments, promotion gates | Unmeasured prompt edits |
| AlphaEvolve / Darwin Godel Machine | Population + automated evaluation improves code | Bounded: candidates are PRs, independent evaluation, governance merge gate | Self-modifying runtime |
| Constitutional / RLAIF | Principles + AI feedback scale critique | SupraWays as constitution, violations recorded and fed back | Agent rewriting principles |
| Environment learning | Tool/run/user feedback loops compound | Feedback with provenance + decay, capability-owned | Unprovenanced learning |

### 6. Learning and continuous improvement

```mermaid
flowchart LR
  Run[Run via doors] --> Record[Outcome record + provenance]
  Record --> Reflect[Agent reflection]
  Reflect --> Memory[Capability memory]
  Memory --> Next[Next run context]
  Record --> Eval[Independent evaluation]
  Eval -->|verified net benefit| Promote[Promote: prompt / policy / door / PR]
  Eval -->|no benefit| Reject[Reject, lesson recorded]
  Promote --> Run
```

Improvement order, each step independently evaluated:
prompts/instructions, tool and planning policy, memory quality,
model routing policy, new doors/skills, deterministic code PRs.
Debate and reflection feed proposals; evaluation gates promotion;
governance gates merge. Agents learn from each other through
recorded debate and shared capability memory, never private
channels.

### 7. Agent file contract

In: Think host, model binding by reference, tool names by
reference, prompt reference, delegation wiring, proposal logic.
Out: everything deterministic (Section 4, Never rows).
Conformance per PR: line count, zero deterministic imports
(DB/env/provider/schema), doors-only delegation, census pin
ratcheting down.

### 8. Lifecycle

New agent: capability and doors first, tested agent-free; agent
born thin. Existing agent: inventory, regression analysis, move
code out first, doors tested before delegation, dead remainder
deprecated and archived, shell last. Optimize: same slices.
One end state for all paths.

### 9. Boundary cases

Streaming/long turns: async door jobs, run records, agent
subscribes. Memory/context: capability-owned, deterministic
context assembly. Tool errors: typed door errors, deterministic
retry policy, agent may replan. Cost/latency: measured per door
call, budget at door, routing by policy. Multi-agent: A2A via
registry, no private channels.

### 10. Feedback requested

Fleet: where does delegation break? What must an agent own that
this design assigns to capabilities? Adoption table gaps?
Line budget ratchet vs cap, archive timing, census pin timing?

### 11. Single source of truth and consolidation

This document is the single source of truth for agent design.
Lossless and additive: every folded document's content is
incorporated or explicitly superseded with reason, then the
original is deprecated and archived out of docs/ to archive/
(paths mirrored). No deletions.

Fold into this document (agent design duplicates):
- docs/architecture/agentic/agent-as-a-service.md
- docs/architecture/agentic/agent-capabilities.md
- docs/architecture/agentic/agent-exposure-api-a2a-mcp-agent-as-a-tool.md
- docs/architecture/agentic/agents-sdk-conformance-matrix.md
- docs/architecture/agentic/agents-workflows-schedules-queues-platforms-lifecycle.md
- docs/architecture/agentic/doors-and-layers.md
- docs/architecture/agentic/multi-turn-agentic-workflows.md
- docs/architecture/agentic/think-or-DO.md
- docs/agents/agentic-architecture.md
- docs/agents/agentic-transformation.md
- docs/agents/think-conformance.md
- docs/agents/think-roles-decision.md
- docs/agents/adaptive-RSI.md, docs/agents/agentic-RSI.md
  (RSI design parts; governance parts to SupraRSI way)
- docs/architecture/design/suprarsi-design.md (agent-design parts)

Keep separate, link not fold (different concern):
- docs/agentic-org/* role/platform/collaboration docs (org, not
  agent design); docs/agents/gitops.md + skills.md (process);
  surveys (evidence, dated); ADRs (decisions); security docs
  (SupraSec); product/copilot docs (product, not agent design);
  suprares-5828 design (instance record, superseded by this model
  for future work).

Consolidation proof per folded doc: section mapping table in PR
(old section -> new section or superseded-by), grep that no live
doc links the archived path.

### 12. Runtime and configuration

Runtime: Agents SDK / Think host on Cloudflare Workers; agent is
a stateless reasoning tenant, execution state in SupraFlo jobs
and run records, memory in capability stores. No DO for
deterministic work; DO only where Think host requires it, owning
no deterministic state.
Configuration: externalized in src/config/environment.config.json
(model routing policy, tool allowlists per agent, budgets,
prompt version references); secrets via sync-secrets only;
nothing agent-specific hardcoded. Agent registration in SupraReg
catalogue: identity, doors allowed, evaluation rubric, owner lane.

### 13. Current state, future state, transition

Current: fat agents exist (screener 4,467-line deprecated file,
orchestrator ~4,092, scheduled ~5,586) mixing deterministic and
agentic code; thin shell exists for screener A2A dispatch;
doors/services partially extracted per capability.
Future: every agent tens of lines, agentic only, delegation
through doors, census-pinned, debate/reflection/evaluation loops
recorded capability-side.
Transition: per agent, inventory -> regression analysis -> move
deterministic code to capability homes -> doors tested ->
delegate -> archive dead remainder -> census ratchet. Sequence
by program; screener first (#5828), orchestrator next, then
scheduled/ticker/trading/research/NLQ. Each slice behavior-
preserving, Tier 1 + blast radius, live proof, section 15.

### 14. Governing concepts

Constitution and citizens: the deterministic core is the
constitution — it decides, validates, authorizes, accounts, and
changes only through governed process (PR, gates, evaluation,
owner approval). Agents are citizens — they reason, debate,
propose, and improve themselves within the constitution, and
propose amendments to it, never edit it directly. An agent is a
reasoning tenant in a deterministic building it does not own;
intelligence scales through reasoning, memory, evaluation and
tool use, never by absorbing deterministic capability, because
an agent rewriting the ground it stands on makes
self-improvement unsafe and unauditable.

Related concepts, defined once here:
- Reasoning tenant: agent holds no state, data, or authority;
  tenancy is revocable, replaceable, measurable.
- Proposal economy: everything an agent produces is a proposal
  until a door validates it; proposals carry evidence and
  provenance.
- Dissent as record: debate disagreement is stored, not averaged
  away; escalation uses dissent, not consensus theatre.
- Skill library growth: capability grows as tested doors, not as
  agent code; the catalogue is the compounding asset.
- Reflection ledger: lessons are capability memory with
  provenance and decay, inspectable and erasable.
- Governed RSI: improvement order prompts -> planning policy ->
  memory -> model routing -> doors/skills -> code PRs, each
  independently evaluated; never-list absolute (P9).

## Landed slice: direct doors (#7793, 2026-12-20)

13 operations moved (never copied) from
`cloudflareAgentCommands.ts` (minus AI Search),
`goalChainCommands.ts` and `researchJobCommands.ts` into
`src/supra/suprarsi/core/`, behind `doors/operations.ts` — one
registry deriving `mcp_rsi_*` tools and `api_rsi_*` routes with
identical remainders, descriptions and input schemas taken from
the moved operations themselves. Door context
(`ports/context.ts`) replaces the consumed slice of
McpToolContext: verified caller login as sessionId/actingLogin,
structured-log audit; orm/researchDispatch are host seams unset
at the v2 doors (services resolve from env; research dispatch
via ORCHESTRATOR_AGENT or named refusal). Emptied registry files
archived path-mirrored; baseline 166 → 153 exact.
