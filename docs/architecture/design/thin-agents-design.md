# Thin Agents Design

Status: Landed 2026-12-13 riding #5828 PR; consolidation per Section 11 filed as sub-issue
Home: `docs/architecture/design/thin-agents-design.md`
Governing rule: SupraRSI SupraWay, `docs/supra/supraways/suprarsi-supraway.md`
Scope: how agents are built, thinned, deprecated, and optimized —
one model, one end state.

## 1. Purpose

Agents provide judgment under uncertainty. Deterministic systems
provide authority: state, flow, execution, evaluation criteria,
money, permissions. This design separates the two, defines the
delegation boundary between them, and defines how agents debate,
learn from each other and their environment, and continuously
improve without ever owning deterministic capability.

## 2. Principles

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

## 3. Architecture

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

## 4. Responsibility matrix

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

## 5. Industry approaches and adoption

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

## 6. Learning and continuous improvement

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

## 7. Agent file contract

In: Think host, model binding by reference, tool names by
reference, prompt reference, delegation wiring, proposal logic.
Out: everything deterministic (Section 4, Never rows).
Conformance per PR: line count, zero deterministic imports
(DB/env/provider/schema), doors-only delegation, census pin
ratcheting down.

## 8. Lifecycle

New agent: capability and doors first, tested agent-free; agent
born thin. Existing agent: inventory, regression analysis, move
code out first, doors tested before delegation, dead remainder
deprecated and archived, shell last. Optimize: same slices.
One end state for all paths.

## 9. Boundary cases

Streaming/long turns: async door jobs, run records, agent
subscribes. Memory/context: capability-owned, deterministic
context assembly. Tool errors: typed door errors, deterministic
retry policy, agent may replan. Cost/latency: measured per door
call, budget at door, routing by policy. Multi-agent: A2A via
registry, no private channels.

## 10. Feedback requested

Fleet: where does delegation break? What must an agent own that
this design assigns to capabilities? Adoption table gaps?
Line budget ratchet vs cap, archive timing, census pin timing?

## 11. Single source of truth and consolidation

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

## 12. Runtime and configuration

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

## 13. Current state, future state, transition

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

## 14. Governing concepts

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
