# SupraRSI agentic design

Program: #7591. Capability: SupraRSI (RSIHub-owned, `docs/supra/suprahub.md`;
owner rulings 2026-12-11 and 2026-12-12). This document is the living design record for the
agentic capability. Every slice PR updates the status table below in the
same PR that moves code; a slice that changes the design updates this
document first, in that PR. The consumption contract is
[`docs/supra/supraways/suprarsi-supraway.md`](../../supra/supraways/suprarsi-supraway.md)
(suprarsi-SW-1 build, suprarsi-SW-2 optimize, suprarsi-SW-3 consume).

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
