---
type: solution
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

# <Hub> — Solution

<!--
Template: docs/documentation/templates/design.md
Home:     docs/architecture/solution/<hub>-solution.md
          (e.g. docs/architecture/solution/suprahub-solution.md)
Solution is SEPARATE from architecture: architecture states what exists and
its boundaries; this document states how it is realized as one system.
A solution document is professional and singular: lossless in substance,
overlaps combined and refined, sections never contradicting, current
state separated from target state with named gaps and owners, and no
discussion references. Decisions live in ADRs linked from the reference
section. Naming standards remain separate linked standards.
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
  wrappers over deterministic APIs/MCPs, owning no data/logic/config/gateway.

## Interfaces and gateway

- Operation registry: immutable `operationId` is the consumer binding;
  name is a mutable label; one field-level zod schema → API + MCP input/
  output. API and MCP names carry the exact same operation string after
  the gateway prefix (`api_<slug>_<operation>` / `mcp_<slug>_<operation>`).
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
- One owner per table; non-owners via gateway only; batch writes; inline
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

What is tested at which level, runtime pins for every route/gateway, and how
the design is verified live (endpoints run, not tabs opened). Verification
evidence lives on the issue; this section links it.

## Capability chapters (design)

One chapter per capability: design summary and link to the capability
document. Capability documents are **not absorbed**.

### <Capability>

Design summary. Gateways. Data owned. Link: `<relative link>`.

## Precedence and principles

Governing document wins its domain; the machine-readable definition is
normative; standards are linked, never restated. One of everything,
mechanisms first, generation over hand maintenance, no legacy or bridges,
deterministic first with a thin agent.

## One definition and generation

Identity, operations, data, user-interface surfaces (audience, persona,
route, deep link, Ctrl+K, generated-versus-custom), and test invariants
declared once. Generated layers and applicable standards tabulated;
pipeline end to end; drift fails closed.

## Gateway and integration

One middleware gateway, chain order, security, audit, limits, validation,
dispatch, projection. No hand-built gateway, no direct service calls.

## Delivery automation

SupraOps ownership, homes, generation module, quality runner and
ownership split, gates and censuses, merge queue, Docker live proof.
Merged, deployed, and live-proven stated separately.

## Mechanical enforcement and evidence

Technology matrix with gate letters, manual-surface gate mechanics,
generation declaration, derived censuses with no manual pins, evidence,
conformance, and waivers with owner, reason, compensating control, expiry.

## Migration, deprecation, archive

Family-by-family migration, consumers in the same change, successor
proven and consumed, zero callers both ways, deprecated marker, then
path-mirrored archive. Overlapping documents consolidate the same way.

## Ownership and optimization

Owners by name, owner distinguished from optimizer, named gaps, and the
optimization loop that keeps the document current in the same change as
the proving code or gate.

## Decisions

ADRs realizing this solution, in `docs/architecture/adr/<domain>/` (never
flat), linked individually from this reference section. A decision that
exists only in conversation does not exist; a new decision lands as an
ADR in the same change that implements it.

## Consolidated sources

Documents consolidated into this one and archived path-mirrored under
repo-root `archive/`; `todo/` remainder named with owner, successor, and
tracking issue.

---

#<lane> — Issue #<tracking issue>

<!-- Template authored for Issue #8003 -->
#CISO-bhdm — Issue #8003
