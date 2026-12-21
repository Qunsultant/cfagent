# SupraRSI SupraWays — how to build, optimize, and consume SupraRSI

Capability: SupraRSI (RSIHub-owned, `docs/supra/suprahub.md`; owner rulings
2026-12-11 and 2026-12-12).
Design record: [`docs/architecture/design/suprarsi-design.md`](../../../architecture/design/suprarsi-design.md).
Catalogue: [`docs/supra/supraway.md`](../supraway.md).

Numbering is capability-scoped (`suprarsi-SW-<n>`), per the settled
catalogue (owner direction 2026-12-11), so lanes updating concurrently
cannot collide. SupraRSI's ways are suprarsi-SW-1, suprarsi-SW-2,
suprarsi-SW-3, suprarsi-SW-4.

## The build way (suprarsi-SW-1)

SupraRSI is built as one agentic lifecycle with registered tools, skills,
channels, and MCP servers, never as per-agent frameworks. Building on
SupraRSI means registering: a new agent registers its lifecycle
definition, its tool set, its skills, and its channels; a new tool
registers one schema-defined tool behind the tool port; a new skill
registers one named, versioned skill in the one skill catalogue (owned by
SupraRSI under RSIHub, owner ruling 2026-12-12 — skills about the platform
and any skill an agent needs to acquire); a new channel registers one
inbound door; a new MCP server registers its catalogue with the one MCP
client. None of these forks the lifecycle, the model port, the skill
catalogue, or the runtime. Model access is configuration —
provider, model, context window, per-task models externalized (SupraSet),
one adapter per provider kind (Workers AI; OpenAI-compatible for Ollama
local/cloud, OpenAI, LiteLLM), and a provider's model id never reaches
another provider's adapter. Where a tool or runtime piece overlaps an
existing capability — Sandbox/SupraBox, Scheduler/SupraTik, inbound
email/Slack/webhook doors/SupraVia, agent Payments vs SupraPay — the build
consumes that capability through its port; it never duplicates it. New
code lands in the capability home (`src/supra/suprarsi/`, standard
`core/ ports/ adapters/ doors/` layout, one barrel, `@supra/rsi` alias)
behind ports. A slice that moves code updates the design record's status
table in the same PR, and a slice that changes the design updates the
design record first, in that PR. Grounded by the model provider port
(#7580) and the owner ruling recorded in the design record.

**Intent:** every agent, tool, skill, channel, and MCP server is a
registration, so the platform has exactly one agentic lifecycle and one
skill catalogue to build on.
**Determinism:** lifecycle transitions, tool dispatch, budget checks, and
channel routing are deterministic; only the reasoning turn is
non-deterministic, and it is recorded. **Dispatch:** lifecycle port call /
SupraVia door (inbound channels) / SupraTik schedule; deterministic stages
around turns run on SupraFlo R2. **Residency:** R2; D1 lifecycle/budget
state, no application data in a DO. **Exec mode:** register → start →
turns with registered tools → record evidence → retire; misconfiguration,
missing coverage, or an unregistered tool refuses by name (SW-54), never
silently. **Attendance:** unattended within budget and policy; human
approval where the consuming journey requires it. **Evidence:** the
lifecycle record, per-turn model/tool records, budget transactions, and
pin tests proving no agent framework, model path, or MCP client exists
outside `src/supra/suprarsi/`.

## The optimize way (suprarsi-SW-2)

SupraRSI is optimized by consolidation into the one lifecycle, never by
adding a parallel agent path. Recursive self-improvement is the
optimization loop for skills: through the sandbox agent (the Sandbox
tool, consuming SupraBox) the agent experiments and learns, and what it
learns becomes a candidate new skill or an upgrade of an existing skill.
Promotion is governed with human approval and is never automatic — a
learned skill proposes itself with its sandbox evidence; it does not
promote itself. A promoted skill is a new registered version, never a
silent edit, and the version a run used is SupraRec provenance. Every optimization is a move: a per-agent
model call, a bespoke tool wrapper, a second MCP client, a channel-local
task starter, or an agent-resident scheduler moves behind the one port and
the old path is retired in the same slice, with grep proving zero
remaining imports. Move slices change no behaviour — same turns, same tool
calls, same records; existing tests move with the code. Optimization
targets are named in the design record's slice table (model port home,
lifecycle, tool registry, MCP client, channels, budgets, AI Search local,
LiteLLM router, agent skills); a slice not in the table updates the table first. Turn
observability (model, tokens, latency, tool outcomes, cost against budget,
one OTEL span per turn) is how an optimization proves it helped; an
optimization with no before/after evidence is a refactor claim, not a
result. Deprecation is in place (`.deprecated.ts`, successor named, ledger
entry) until deletion is owner-decided.

**Intent:** agents get cheaper, faster, and more governable by converging
on the one lifecycle, so every agent benefits from each optimization
exactly once. **Determinism:** behaviour-preserving moves; lifecycle and
dispatch tests are the proof. **Dispatch:** as suprarsi-SW-1. **Residency:** R2.
**Exec mode:** move → verify identical behaviour → retire old path, in one
slice; never copy-and-keep. **Attendance:** unattended. **Evidence:**
before/after turn metrics, grep proof of zero old-path imports, and the
updated slice status table.

## The consume way (suprarsi-SW-3)

Consumers call the SupraRSI port; nothing agentic runs except through
SupraRSI. A consumer (hub, product, surface, schedule) starts an agentic
task by canonical parameters — agent definition, goal, channel, budget —
and receives the lifecycle id and its evidence trail. An agent acquires
skills through the skill port from the one catalogue, by name and
version; skill text is never copied into agent-local code or prompts, and
an agent whose core feature has no registered skill does not run. The
consumer never calls a model, a tool, an MCP server, or a channel
transport directly. Inbound
email, Slack, and webhook messages start tasks through SupraVia doors
reused from TekHub; outbound delivery is SupraPub's, memory is SupraKno's,
reports are SupraDoc's, scheduling is SupraTik's — the consumer composes
those capabilities, it does not absorb them. Agent budgets are metered
(ADR 0045): no coverage, no model call, refusal by name. An unregistered
agent, tool, skill, or channel, an exhausted budget, or a misconfigured
provider is a coded refusal by name (SW-54), never an empty success.

**Intent:** one consumption contract so every surface starts agentic work
the same governed way and no consumer forks lifecycle, tools, skills, or
channels.
**Determinism:** deterministic request → lifecycle id; the same task key
is idempotent and returns the same lifecycle record. **Dispatch:** direct
port call / SupraVia door / SupraTik schedule; doors are API v2 + MCP from
one Drizzle-Zod schema. **Residency:** R2. **Exec mode:** start → turns
within budget and policy → evidence → hand off to
SupraPub/SupraDoc/SupraKno. **Attendance:** unattended within budget;
human approval where the consuming journey requires it, never inside the
reasoning turn. **Evidence:** the lifecycle record naming agent, goal,
channel, budget, and outcome; per-turn model/tool records; pin tests
proving no consumer imports runtime internals outside the barrel.

## Thin agent, deterministic delegation (suprarsi-SW-4)

An agent is a thin Think wrapper, tens of lines, agentic code
only. It owns nothing deterministic — no data, logic, config,
or doors — and nothing depends on it owning anything. All
deterministic capability lives in the owning capability
(ports/adapters/doors/services) and is reached only by
delegation through API/MCP/A2A doors. Model proposes,
deterministic code decides. Anything an agent can do must be
doable without it. The agent file thins with every slice and
never gains deterministic code, whether the work is building,
thinning, deprecating, or optimizing. Deprecate means move
needed code out first; dead remainder archived out of src/.
Design: `docs/architecture/design/suprarsi-design.md`.
Conformance: line count + zero deterministic imports in every
agent PR; census ratchets down.

## Direct door registration (#7793)

SupraRSI operations register directly with the MCP server from
the capability home (`registerSupraRsiMcpTools`); the same
operations array generates the `api_rsi_*` v2 routes. No
SupraFlo in MCP invocation, no commands layer/registry between
the agent's built-in MCP client and the tool. Scopes carry over
per operation (read/write/execute/trade); identity comes from
the verified caller, never tool arguments. Conformance:
`tests/suprarsi_door_registry_7793.test.ts` (call-proving) +
registry baseline ratchet 166 → 153.
