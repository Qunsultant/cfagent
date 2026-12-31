---
type: architecture
hub: <hub>
owner: <lane>
status: draft
version: 0.1.0
standards: [TOGAF-10, C4, ArchiMate-3.2, ISO-27001, NIST-CSF]
links:
  master-entry: ../../index.md
  plans: ../../plans/<hub>-plans.md
  design: ../design/<hub>-design.md
  adr: ../adr/<domain>/
issue: "#<tracking issue>"
---

# <Hub> — Architecture

<!--
Template: docs/documentation/templates/architecture.md
Home:     docs/architecture/<domain>/<hub>-architecture.md
          (e.g. docs/architecture/domains/security/sechub-architecture.md)
Architecture and design are SEPARATE documents. This document states what
exists, its boundaries, ownership, and principles; <hub>-design.md states
how it is realized. Rules: ../../agents/document-index.md
Standards + mandatory diagrams per domain: ../../documentation/standards.md
Replace every <placeholder>. "Not applicable" is stated with a reason.
-->

## Purpose and scope

Business purpose first, then technical. What this hub owns, what it does
not own, and where its boundary sits in SupraHub. Specialization (the
specific problem) and generalization (platform-wide effect).

## Principles

Architecture principles this hub conforms to, each with its implication.
Conformance with `docs/supra/` and the SupraWays named here.

## Business domain

- Capability map (ArchiMate) and capability catalog.
- Value streams / core processes (BPMN 2.0 diagrams, diagram-as-code).
- Actors and organization; actor × capability matrix.

## Data domain

- Data entity catalog with **one owner per table/entity**.
- Conceptual ERD (entities, relationships, cardinality, ownership).
- Data-flow diagram: sources, stores, consumers — non-owners via gateway
  only, no projections/copies as an end state.
- Retention, classification, and lifecycle where regulated.
- Application × data matrix. (Logical/physical ERD live in the design
  document.)

## Application domain

- Application/component catalog.
- C4 system context and container diagrams; component diagram per major
  component.
- Integration/interface diagram: gateway (API `/api/v2/<capability>/…`, MCP
  parallel gateway over shared services), one schema → API + MCP.
- Capability × application matrix.

## Technology domain

- Technology catalog.
- Deployment diagram (UML deployment / ArchiMate technology layer): nodes,
  environments, network zones. Deployment is Docker Compose + Miniflare
  unless an ADR says otherwise; independent deployment per capability.
- Application × technology matrix.

## Security domain

- Trust-boundary / data-flow diagram with STRIDE annotations; STRIDE table
  per boundary (control, enforcement point, ISO 27001 / NIST SP 800-53 /
  OWASP ASVS mapping).
- Identity and access model: authentication, authorization (default-deny),
  step-up, delegation bounds.
- Control catalog and control × component matrix.

## Capability chapters

One chapter per capability: summary, boundary, ownership, gateway, and a
link to the capability document. Capability documents are **not absorbed**
— this chapter summarizes and links, never copies.

### <Capability>

Summary. Boundary. Owner. Gateways. Link: `<relative link to capability document>`.

## Catalogs and matrices index

| Artifact | Location |
|---|---|
| Capability catalog / map | Business domain above |
| Data entity catalog | Data domain above |
| Application catalog | Application domain above |
| Technology catalog | Technology domain above |
| Control catalog | Security domain above |
| Matrices (capability×application, application×data, application×technology, control×component, actor×capability) | Respective domains above |

## Decisions

ADRs governing this architecture, in `docs/architecture/adr/<domain>/`
(never flat), linked individually. New decisions are filed there, not
recorded only here.

## Consolidated sources

Documents consolidated into this one and archived path-mirrored under
repo-root `archive/`, with the reference-sweep proof on the consolidating
PR. `todo/{records,measurements,other-lane}/` remainder named with owner,
successor, and tracking issue.

---

#<lane> — Issue #<tracking issue>

<!-- Template authored for Issue #8003 -->
#CISO-bhdm — Issue #8003
