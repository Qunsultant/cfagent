---
type: adr
hub: platform
owner: CFO-qunso
status: accepted
version: 1.0.0
standards: [TOGAF-10, DDD, EIP, OpenAPI-3.1, MCP]
links:
  architecture: ../../enterprise/ADD.md
  design: ../../solution/suprahub-solution.md
---

# ADR 0048 — One SupraHub solution baseline

## Context

The full-stack composition design, the development process, the
full-stack generation standard substance, and the application-integration
standard substance overlapped across multiple documents. The consolidated
solution summarized rather than carried that substance, contradicted
itself on which document was normative, omitted SupraOps delivery
automation, and carried discussion references. A professional solution
document for the entire hub must be lossless in substance, singular,
current, and independent of discussion history.

## Options considered

- Keep overlapping documents and cross-link them. Rejected: duplicate
  normative homes drift and contradict.
- Copy source content verbatim into one file. Rejected: concatenation is
  not a solution document; overlaps repeat and contradictions survive.
- Rewrite as one professional solution: substance carried losslessly,
  overlaps combined and refined, decisions recorded here, naming
  standards remaining separate linked standards, duplicate source
  archived proof-based. Chosen.

## Decision

`docs/architecture/solution/suprahub-solution.md` is the one solution
baseline for SupraHub: composition, one definition, generation pipeline
and generated surfaces, one Hono middleware gateway, SupraOps delivery
automation, mechanical enforcement, migration and archive, ownership,
and optimization. It contains no discussion references; decisions live
in ADRs linked from its reference section. The solution template and
documentation process require the same properties of every solution
document. The application-integration standard substance lives in the
solution; its source archives path-mirrored with references swept.

## Consequences

One baseline to conform to and optimize; duplicate-home census shrinks.
Capability documents keep their homes and are linked, not absorbed.
Naming standards stay separate and govern naming as generation inputs.
Every future decision affecting the baseline lands as an ADR linked from
the solution reference section in the same change.

## Conformance

Aligns with SupraOne singularity, the platform definition, SupraOps
allocation, and the documentation lifecycle. Generated surfaces, gates,
and censuses enforce the baseline mechanically; merged is not live.

## Status history

- Accepted, 2026-12-26.
