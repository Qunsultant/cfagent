---
type: standards
hub: platform
owner: CISO-bhdm
status: active
version: 1.0.0
standards: [TOGAF-10, C4, ArchiMate-3.2, UML-2.5, BPMN-2.0, ITIL-4, COBIT-2019, ISO-27001, OWASP, DAMA-DMBOK, NIST-CSF, NIST-SP-800-53]
links:
  master-entry: ../index.md
  document-index: ../agents/document-index.md
  documentation: index.md
  process: process.md
  architecture-standards: ../architecture/standards/standards.md
issue: "#8003"
---

# Documentation Standards

This document **extends**
[../architecture/standards/standards.md](../architecture/standards/standards.md):
everything that document requires of the architecture also binds how the
architecture is documented, and this document adds the documentation-specific
standards, notations, and mandatory artifacts. Where the two overlap, the
stricter requirement wins; neither waives the other.

Every document names, in its metadata header `standards:` field, the
standards below that it conforms to. Claiming a standard in the header
means the document actually contains the artifacts that standard requires
here — documented is not working, and a claimed-but-absent artifact is a
named failure.

## Base standards (from architecture standards)

| Standard | Governs |
|---|---|
| TOGAF 10 | Architecture domains (Business, Data, Application, Technology), ADM, catalogs, matrices, diagrams |
| C4 model | Context / Container / Component / Code views of software systems |
| ITIL 4 | Service management: services, practices, value streams |
| COBIT 2019 | Governance and management objectives, controls |
| ISO/IEC 27001 | Information security management, Annex A controls |
| OWASP (ASVS / Top 10) | Application security requirements and threat categories |
| DAMA-DMBOK | Data management: governance, modeling, quality, metadata |
| NIST CSF / SP 800-53 | Cybersecurity functions and control catalog |
| OpenAPI 3.1 / MCP (current spec) | API and MCP surface description, generated from one registry spec |
| Resource-oriented API improvement proposals (AIP) / RFC 9110 | Resource-oriented API design, HTTP semantics |

## Added notation standards

| Notation | Use it for | Not for |
|---|---|---|
| ArchiMate 3.2 | Enterprise architecture across Business / Application / Technology layers, motivation and strategy views | Code-level detail |
| UML 2.5 | Class, component, deployment, sequence, state-machine, and use-case diagrams in design documents | Business process flow (use BPMN) |
| BPMN 2.0 | Business processes, workflows, orchestration, human tasks | System internals (use UML sequence / C4) |
| C4 (diagram-as-code) | System context, containers, components | Business capability mapping (use ArchiMate / TOGAF) |
| ERD (see levels below) | Data structure at conceptual, logical, physical levels | Process or behavior |

One notation per diagram, named in the diagram title or caption. Mixing
notations in one diagram is prohibited; layer views are separate diagrams
linked to each other.

## TOGAF artifacts: catalogs, matrices, diagrams

Following TOGAF 10, each hub architecture document maintains all three
artifact kinds per domain — a diagram without its catalog and matrix is
incomplete:

- **Catalogs** — the authoritative lists: business capabilities/services,
  data entities, applications/components, technology components, security
  controls. One catalog per domain, in the architecture document (or linked
  capability document), never duplicated in two places.
- **Matrices** — the relationships between catalogs: capability ×
  application, application × data entity, application × technology,
  control × component, actor × capability. A relationship claimed in prose
  must appear in its matrix.
- **Diagrams** — the views (mandatory set below), generated from the same
  catalogs/matrices they visualize, so the three cannot drift silently.

## Mandatory diagrams per domain

Every `<hub>-architecture.md` contains, at minimum, the diagrams for its
domains; every `<hub>-design.md` contains the design-level diagrams.
"Not applicable" is stated explicitly with a reason — silence is a gap.

| Domain (TOGAF) | Mandatory diagrams | Notation |
|---|---|---|
| Business | Capability map; value-stream / process diagram for each core process; organization/actor diagram | ArchiMate, BPMN 2.0 |
| Data | Conceptual ERD; data-flow diagram (sources, stores, consumers, ownership); data lifecycle / retention diagram where regulated | ERD, ArchiMate/C4 |
| Application | System context; container diagram; component diagram per major component; integration/interface diagram (gateway: API/MCP) | C4, UML component |
| Technology | Deployment diagram (nodes, environments, network zones); platform/infrastructure diagram | UML deployment, ArchiMate technology layer |
| Security | Trust-boundary / data-flow diagram with STRIDE annotations; identity & access flow (authentication, authorization, step-up); control-placement diagram mapping controls to components | C4 + STRIDE, UML sequence |

Design documents additionally carry: sequence diagrams for each
cross-boundary interaction, state-machine diagrams for stateful entities,
class diagrams where the object model is non-trivial, and the logical and
physical ERDs below.

## ERD levels

All three levels are mandatory where a hub/capability owns data; each level
is a separate diagram, and names must be traceable level to level:

| Level | Lives in | Contains |
|---|---|---|
| Conceptual ERD | `<hub>-architecture.md` (Data domain) | Entities, relationships, cardinality, ownership — no attributes beyond keys, no technology |
| Logical ERD | `<hub>-design.md` | Attributes, types (logical), keys, constraints, normalization — technology-independent |
| Physical ERD | `<hub>-design.md` | Tables, columns, physical types, indexes, partitioning, store/engine — generated from or checked against the schema source of truth (e.g. Drizzle), never hand-diverged |

One owner per table: the physical ERD names the owning capability; other
capabilities reach the data through gateway (API/MCP), never by copying
tables. No projections or duplicated copies as an end state.

## Security documentation: STRIDE

Every architecture document's Security domain includes a STRIDE analysis
per trust boundary / cross-boundary flow:

| STRIDE category | Documented as |
|---|---|
| Spoofing | Identity proofing, authentication mechanism, session handling |
| Tampering | Integrity controls, signing, validation at the gateway |
| Repudiation | Audit trail, non-repudiation evidence, log ownership |
| Information disclosure | Authorization model (default-deny), field-level access, encryption |
| Denial of service | Rate limits, quotas, backpressure, fail-closed behavior |
| Elevation of privilege | Role/permission model, step-up, proposer ≠ approver where required |

Each STRIDE row names the control, where it is enforced, and the standard
it maps to (ISO 27001 Annex A, NIST SP 800-53, OWASP ASVS). Controls are
also entered in the security catalog and the control × component matrix.

## Diagram-as-code

- Diagrams are **code**, committed beside the document that uses them
  (Mermaid, PlantUML, Structurizr/C4 DSL, or BPMN XML), rendered in the
  document — never binary-only images with no source.
- A diagram change rides the same PR as the change it depicts, under the
  [PR update matrix](../agents/document-index.md#pr-update-matrix--which-documents-change-with-each-pr).
- Diagram source is the truth; a rendered image is a build artifact. If
  both are committed, they are regenerated together.
- Every diagram has a title, its notation, its domain, and a one-line
  statement of what decision or boundary it evidences.

## Per-domain standards table

| Domain | Primary standards | Mandatory artifacts |
|---|---|---|
| Business | TOGAF 10, ArchiMate 3.2, BPMN 2.0, ITIL 4, COBIT 2019 | Capability catalog + map, process diagrams, actor × capability matrix |
| Data | TOGAF 10, DAMA-DMBOK, ERD levels | Data entity catalog, conceptual/logical/physical ERD, application × data matrix, ownership register |
| Application | TOGAF 10, C4, UML 2.5, OpenAPI 3.1, MCP spec, Resource-oriented API improvement proposals (AIP), RFC 9110 | Application catalog, C4 context/container/component, interface catalog, capability × application matrix |
| Technology | TOGAF 10, ArchiMate 3.2, UML deployment | Technology catalog, deployment diagram, application × technology matrix |
| Security | ISO/IEC 27001, NIST CSF / SP 800-53, OWASP ASVS, STRIDE, COBIT 2019 | Control catalog, STRIDE per trust boundary, control × component matrix, identity/access flows |
| Governance / process | COBIT 2019, ITIL 4, TOGAF 10 ADM | Decision log (ADRs per domain), PR update matrix compliance, document census |

## Conformance

- The metadata header `standards:` field lists exactly the standards the
  document conforms to — no aspirational claims.
- A document missing a mandatory artifact for its domain states the gap
  explicitly (what, why, tracking issue); an unstated gap found later is a
  governance failure.
- Templates in [templates/](templates/) embed these requirements as
  sections; deleting a template section requires stating why in the
  document.

---

#CISO-bhdm — Issue #8003
