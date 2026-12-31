---
type: hub
hub: rsihub
owner: CAIO-quns
status: active
version: 1.0.0
standards: [TOGAF-10, C4, ArchiMate-3.2]
links:
  master-entry: ../../index.md
  hubs-overview: README.md
issue: "#7665"
---

# RSIHub — AI, agent, and improvement hub (CAIO-quns lane)

Owner lane: CAIO-quns (`lane:caio-quns`). Hub document created
2026-12-28 under the Composable Platform Program (#7665), completing
the hub-document set named in [`../suprahub.md`](../suprahub.md) §1,
where RSIHub was listed with its hub document owed. Capability
detail stays in the capability documents; this document defines the
hub and links them. Hubs overview: [README.md](README.md).
Ownership table: [`../suprahub.md`](../suprahub.md) §1. Daily
optimization sequence:
[`../../plans/composable-platform-program.md`](../../plans/composable-platform-program.md).

## Purpose

RSIHub is the AI, agent, and improvement hub of SupraHub: the
agentic lifecycle and the recursive-improvement loop, governed —
independent evaluation against criteria fixed before judging,
promotion only on verified net benefit. It is the `PLT-RSIHUB`
platform product in the hierarchy defined in
[`../suprahub.md`](../suprahub.md); products and features delivered
by its capabilities map to it in the SupraReg generated mapping,
both ways.

## 1. Capabilities owned

- **SupraSyn** ([`../suprasyn.md`](../suprasyn.md)) — tool and code
  synthesis: agents writing, testing, and registering new tools,
  parsers, and indicators. Not available as a controlled capability
  today; the synthesis loop is the improvement loop's tooling arm.
- **SupraRSI** ([`../suprarsi.md`](../suprarsi.md)) — the agentic
  capability: agentic lifecycle, architecture, capabilities, tools,
  runtime, channels, MCP client, and agent skills (owner rulings
  2026-12-11 and 2026-12-12). Agent skills belong to RSIHub under
  SupraRSI, owned, not stewardship-only. Agents stay thin reasoning
  over deterministic capabilities; SupraRSI owns the agentic layer
  around them, consuming substrate and TekHub runtime through
  generated gateway operations, never duplicating them.

## 2. Consumes

SupraSim (evaluation results feed improvement), SupraAud (verdicts
feed improvement), SupraKno (institutional memory feeds the loop),
SupraRes (research artifacts feed the loop), SupraBox (isolated
sandboxes for candidate evaluation), SupraFlo/SupraTik (execution
and scheduling, R2 residency), SupraReg/SupraSet (one registry, one
configuration), SupraSec/SupraWho (security and identity context),
SupraVia (generated gateway operations; Copilot is an MCP client
over protocol only, never in-process; no hand-built gateway, no NLQ).

## 3. Daily optimization role

RSIHub slices ride the daily loop in the plan: P0 proof consumption
for agentic journeys, P1 gateway migration of agent surfaces, P3
generated tests/surfaces, P6 archive resolution in touching PRs,
P7 dashboard truth for improvement measures. Measures owned here:
agent-surface gateway count, generated share in RSIHub homes,
improvement-loop verdicts with evidence, PR-zero for the lane.
Evidence feeds the OrgHub dashboard trend; OrgHub owns the trend,
RSIHub owns its measures. Daily coordination is CEO-aimp/OrgHub;
this lane reports failures by class to CEO/owner and files only
when the owner asks.

## 4. Boundaries

- Agents are thin wrappers over deterministic APIs/MCPs: no data,
  logic, config, or gateway of their own; deterministic work never
  runs in a Durable Object.
- Anything an agent can do is doable without the agent through its
  deterministic generated operation.
- SupraSku is a listing capability only; RSIHub planning/delivery
  tracking lives in the plan, the tracking register, and GitHub
  issues — never in a listing surface.
