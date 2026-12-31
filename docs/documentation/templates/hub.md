---
type: hub
hub: <hub>
owner: <lane>
status: draft
version: 0.1.0
standards: [TOGAF-10, C4, ArchiMate-3.2]
links:
  master-entry: ../../index.md
  plans: ../../plans/<hub>-plans.md
  architecture: ../../architecture/<domain>/<hub>-architecture.md
  design: ../../architecture/solution/<hub>-design.md
issue: "#<tracking issue>"
---

# <Hub> — Overview

<!--
Template: docs/documentation/templates/hub.md
Use: hub overview / chapter set, linked from the hubs table in
../../index.md. The hub's binding documents are its plans, architecture,
and design documents (separate documents, named <hub>-plans.md,
<hub>-architecture.md, <hub>-design.md); this overview summarizes and
links them — it never replaces or duplicates them.
Rules: ../../agents/document-index.md
Replace every <placeholder>.
-->

## Purpose

What this hub is for, business terms first, then technical. Its place in
SupraHub as a composable, independently deployable sub-platform consumed
through gateway (API/MCP) only.

## Hub documents

| Document | Home | Status |
|---|---|---|
| Plans | [../../plans/<hub>-plans.md](../../plans/<hub>-plans.md) | |
| Architecture | [../../architecture/<domain>/<hub>-architecture.md](../../architecture/<domain>/<hub>-architecture.md) | |
| Design | [../../architecture/solution/<hub>-design.md](../../architecture/solution/<hub>-design.md) | |
| ADRs | `../../architecture/adr/<domain>/` (per domain, never flat) | |

Plans are created first and list the documents to create. Architecture and
design are separate documents.

## Capabilities

| Capability | Owner | Capability document | Architecture chapter | Design chapter |
|---|---|---|---|---|
| `<Capability>` | `<lane>` | `<relative link>` | linked | linked |

Capability documents are **not absorbed** into hub documents; chapters
summarize and link.

## Boundaries and consumption

What the hub owns, what it consumes from other hubs (via gateway only), what
consumes it, and the agreed boundaries with adjacent lanes (issue links).
One owner per table; no projections/copies as an end state; no deep
imports across capability boundaries.

## Deployment

How the hub deploys (Docker Compose + Miniflare; its own service when
independently deployed; configurable on/off where applicable), and what
must be true inside SupraHub before any extraction. Merged is not live —
state what is actually running, verified.

## Governance

Owner lane, duty/rotation participation, consolidation status per
[../process.md](../process.md) (census → plans → consolidate → archive →
sweep), and open governance failures by name (unindexed, unconsolidated,
unpromoted, stale pointers) with tracking issues.

---

#<lane> — Issue #<tracking issue>

<!-- Template authored for Issue #8003 -->
#CISO-bhdm — Issue #8003
