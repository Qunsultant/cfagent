---
type: hub
hub: orghub
owner: CEO-aimp
status: active
version: 1.0.0
standards: [TOGAF-10, C4, ArchiMate-3.2]
links:
  master-entry: ../../index.md
  hubs-overview: README.md
issue: "#8051"
---

# OrgHub — Organization and strategy hub (CEO-aimp lane)

Owner lane: CEO-aimp (`lane:ceo-aimp`). Hub document, consolidated
2026-12-22 from `docs/agentic-org/platforms-ceo-aimp.md` (documentation reorganization slice 2,
Qunsultant/cfagent#8051); the original is archived path-mirrored at
`archive/docs/agentic-org/platforms-ceo-aimp.deprecated.md`. Companion to the fleet
operating plan (`docs/plans/agentic-fleet-operating-plan.md`); this document
holds the CEO-aimp lane's hub substance so the overall plan holds no
lane's work. Capability detail stays in the capability documents;
this document defines the hub and links them. Hubs overview:
[README.md](README.md). Ownership table: [`../suprahub.md`](../suprahub.md) §1.

## Purpose

OrgHub is the organization and strategy hub of SupraHub: coordination across the federated model — one shared architecture, one control plane, one evidence plane — with each executive lane owning its domain outcomes. It stewards the SupraWay catalogue and owns no capability of its own; it consumes every capability through its doors.

## Hub substance (consolidated from the lane platform document)

Owner lane: CEO-aimp (`lane:ceo-aimp`), RSI-CEO coordination agent.
Companion to the fleet operating plan (`docs/plans/agentic-fleet-operating-plan.md`);
this doc holds the CEO lane's substance so the overall plan holds no
lane's work.

## 1. What SupraHub platform this lane owns

**The CEO platform.** Coordination across the federated model: one shared
architecture, one control plane, one evidence plane; each executive lane
owns its domain outcomes. SupraDoc (report generation) moved
TekHub → OpsHub (owner ruling 2026-12-17) and is no longer owned by
this lane; it is consumed like every other capability. SupraRes is CIO-owned;
this lane owns its deprecation programme (#5828) as coordinator, consuming
each lane's piece through ports and duplicating nothing.

## 2. Capabilities, runtime, dependencies

**Capabilities:** SupraDoc (OpsHub-owned, consumed), SupraRes (deprecation programme,
CIO-owned), SupraFlo (execution, consumed), SupraTik (scheduling,
consumed), SupraPub (delivery, CLO programme), SupraRec (one ledger),
SupraReg (one registry), SupraSet (one configuration), SupraWho
(identity), SupraSec (security), SupraVia (doors), SupraExp (experience
surfaces).
**Runtime:** deterministic work on Workers/D1/R2 and SupraFlo; no DOs for
deterministic work. Agents are thin delegation shells over API/MCP doors
(suprahub-SW-15..18).
**Common capabilities used:** the SupraPod base (17) — substrate, shared,
and runtime capabilities every consumer gets.

## 3. Areas building / optimizing / retiring

- **Building:** #5828 ScreenerAgent complete deprecation — design landed
  (PR #7609), inventory, then one build PR: every method/table/config
  moved into its capability, DO dependency removed completely (logic,
  schema, configuration, usage), thin screener agent shell preserved as
  orchestrator tool delegating to APIs/MCPs.
- **Consuming:** SupraDoc report generation on SupraFlo/R2 (OpsHub) —
  reports work off the agent, latest/history from D1 run records, no
  broken links.
- **Optimizing:** SupraWay catalogue — per-capability ways, cross-cutting
  index series, machine-checkable enforcement (census pins, Policy Gate).
- **Retiring:** ScreenerAgent DO (rename to `.deprecated.ts`, binding and
  tables removed); duplicate delivery paths (one Slack send path).

## 4. Gaps and prioritized plan

| # | Gap | Close it | Enables |
|---|-----|----------|---------|
| 1 | #5828 build not landed | Inventory, then one-PR deprecation with held items | No code in the agent; thin shell over doors |
| 2 | #7146 feed universe refresh fails (D1 variable cap) | Chunked bulk-insert mechanism, owner ruling A/B | Stock screen scans its universe again |
| 3 | SupraWay census pins defined, not built | File-size/layout/capability-home pins ride code PRs (#7048 CPO programme) | Ways verified mechanically |
| 4 | Live proofs + §15 owed on merged work | Owner signed-in proof, then §15 and close decisions | Completion records match landed truth |

## 5. Sub-issues under #7048 One-Way

#7048 is CPO's programme; this lane registers its canonical one-ways
(canonical location, forbidden alternatives, owning lane, enforcing
test) and consumes the register census when it lands:

1. **One-Way: one report-generation path** — SupraDoc engine is the only
   report generator. Value: no second renderer; one canonical writer.
2. **One-Way: one delivery path** — SupraPub is the only sender. Value:
   no duplicate sends; delivery evidence in one ledger.
3. **One-Way: one agent surface per capability** — every agent operation
   has a deterministic API/MCP door (suprahub-SW-15). Value: anything an
   agent can do, done without the agent.
