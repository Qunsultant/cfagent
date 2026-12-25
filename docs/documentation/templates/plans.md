---
type: plans
hub: <hub>
owner: <lane>
status: draft
version: 0.1.0
standards: [TOGAF-10]
links:
  master-entry: ../../index.md
  architecture: ../../architecture/<domain>/<hub>-architecture.md
  design: ../../architecture/solution/<hub>-design.md
issue: "#<tracking issue>"
---

# <Hub> — Plans

<!--
Template: docs/documentation/templates/plans.md
Home:     docs/plans/<hub>-plans.md   (e.g. docs/plans/sechub-plans.md)
Created FIRST, before the architecture and design documents exist.
Rules:    ../../agents/document-index.md
Process:  ../process.md   Standards: ../standards.md
Replace every <placeholder>. Delete a section only by stating why.
-->

## Purpose

What this hub is for, in business terms first, then technical terms. The
problem it solves, and what "done" enables.

## Documents to create

The plans document lists the documents to be created before they exist.
Update status as each lands; link each when created.

| Document | Home | Status | Tracking issue |
|---|---|---|---|
| `<hub>-plans.md` (this file) | `docs/plans/` | active | # |
| `<hub>-architecture.md` | `docs/architecture/<domain>/` | planned | # |
| `<hub>-design.md` | `docs/architecture/solution/` | planned | # |
| Capability chapters (one per capability) | Inside architecture + design | planned | # |
| ADRs to extract | `docs/architecture/adr/<domain>/` | planned | # |

## Census of existing documents

Every document this lane/hub owns, classified per
[../process.md](../process.md). This census is the checklist consolidation
is measured against.

| Existing document | Classification | Successor |
|---|---|---|
| `<path>` | consolidate → architecture / design / plans | `<hub>-architecture.md` |
| `<path>` | capability document — link, do not absorb | hub chapter |
| `<path>` | todo/records · todo/measurements · todo/other-lane | named successor + issue |
| `<path>` | RCA / evidence — belongs on issue/PR | issue link |
| `<path>` | decision — extract as ADR | `adr/<domain>/NNNN-<slug>.md` |

## Consolidation plan

Sequence and PRs: census → plans first → consolidate → archive
(path-mirrored under repo-root `archive/`) → reference sweep (zero stale
pointers, proof in PR) → index in [../../index.md](../../index.md).

Consolidation is **mandatory** for every lane/hub; capability documents are
not absorbed. State the order, dependencies, and which PR archives which
sources.

## Capability list

| Capability | Owner | Capability document | Chapter status |
|---|---|---|---|
| `<Capability>` | `<lane>` | `<relative link>` | planned / linked |

## Open decisions

Decisions this hub owes, each to become an ADR in
`docs/architecture/adr/<domain>/` (never flat) — see
[../../architecture/adr/index.md](../../architecture/adr/index.md).

## Risks and dependencies

Named risks, cross-lane dependencies, and boundaries agreed with adjacent
lanes (issue links).

---

#<lane> — Issue #<tracking issue>

<!-- Template authored for Issue #8003 -->
#CISO-bhdm — Issue #8003
