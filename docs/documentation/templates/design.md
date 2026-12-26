---
type: design
hub: <hub>
owner: <lane>
status: draft
version: 0.1.0
standards: [TOGAF-10, C4, UML-2.5, BPMN-2.0, OpenAPI-3.1, OWASP-ASVS]
links:
  master-entry: ../../index.md
  plans: ../../plans/<hub>-plans.md
  architecture: ../<domain>/<hub>-architecture.md
  adr: ../adr/<domain>/
issue: "#<tracking issue>"
---

# <Hub> — Design

<!--
Template: docs/documentation/templates/design.md
Home:     docs/architecture/solution/<hub>-design.md
          (e.g. docs/architecture/solution/sechub-solution.md)
Design is SEPARATE from architecture: architecture states what exists and
its boundaries; this document states how it is realized.
Rules: ../../agents/document-index.md
Standards: ../../documentation/standards.md
Replace every <placeholder>. "Not applicable" is stated with a reason.
-->

## Purpose and scope

What this design realizes, traced to
[../<domain>/<hub>-architecture.md](../<domain>/<hub>-architecture.md).
Anything designed here that the architecture does not sanction is named as
a gap, not silently built.

## Components

- C4 component diagrams per major component; UML component/class diagrams
  where the object model is non-trivial.
- One responsibility per component/file; homes, barrels/aliases, ports-only
  boundaries; libraries/frameworks over custom code.
- Deterministic work never runs in a Durable Object; agents are thin think
  wrappers over deterministic APIs/MCPs, owning no data/logic/config/doors.

## Interfaces and doors

- Operation registry: immutable `operationId` is the consumer binding;
  name is a mutable label; one field-level zod schema → API + MCP input/
  output. API and MCP names carry the exact same operation string after
  the door prefix (`api_<slug>_<operation>` / `mcp_<slug>_<operation>`).
- For each operation: resource/action/method, request/response schema,
  errors, auth scope/step-up, pagination, idempotency, versioning/
  deprecation, examples/content-types, audit/rate-limit/quota, MCP
  annotations/outputSchema/structuredContent.
- Consumers bind by `operationId` via the generated typed client/catalogue,
  never by literal path/tool name — renaming either surface affects no
  consumer. Old → new listing for any renamed/removed surface; no removed
  endpoint without a successor.

## Data design

- Logical ERD (attributes, logical types, keys, constraints) and physical
  ERD (tables, columns, physical types, indexes) — separate diagrams,
  traceable to the conceptual ERD in the architecture document and to the
  schema source of truth (Drizzle; drizzle-kit generate only, no
  hand-written migrations, no runtime DDL).
- One owner per table; non-owners via doors only; batch writes; inline
  Drizzle only in adapters behind ports.

## Behavior and flows

- UML sequence diagrams for each cross-boundary interaction.
- BPMN 2.0 for business processes/workflows; UML state-machine diagrams
  for stateful entities.
- Error, retry, timeout, and fail-closed behavior per flow. Configurable
  paths behind config switches, default fail-closed — never either/or
  hard-coded.

## Security design

- How each architecture-level control is realized: authentication,
  authorization (default-deny), step-up, audit, rate limiting/quotas.
- STRIDE mitigations traced to the architecture document's STRIDE table;
  OWASP ASVS requirements addressed.
- Secrets handling: approved credential flows only, never in code/docs/logs.

## Observability

Logging, metrics, tracing (AOP-OTEL per ADD.md), dashboards, alerts —
what is emitted, where it lands, what is configurable, fail-closed
defaults. No hardcoded values.

## Testing and verification

What is tested at which level, runtime pins for every route/door, and how
the design is verified live (endpoints run, not tabs opened). Verification
evidence lives on the issue; this section links it.

## Capability chapters (design)

One chapter per capability: design summary and link to the capability
document. Capability documents are **not absorbed**.

### <Capability>

Design summary. Doors. Data owned. Link: `<relative link>`.

## Decisions

ADRs realizing this design, in `docs/architecture/adr/<domain>/` (never
flat), linked individually.

## Consolidated sources

Documents consolidated into this one and archived path-mirrored under
repo-root `archive/`; `todo/` remainder named with owner, successor, and
tracking issue.

---

#<lane> — Issue #<tracking issue>

<!-- Template authored for Issue #8003 -->
#CISO-bhdm — Issue #8003
