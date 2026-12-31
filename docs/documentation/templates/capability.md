---
type: capability
hub: <hub>
owner: <lane>
status: draft
version: 0.1.0
standards: [TOGAF-10, C4, OpenAPI-3.1, OWASP-ASVS, ISTQB-CTFL-4, ISO-IEC-IEEE-29119, IEEE-1012]
links:
  master-entry: ../../index.md
  plans: ../../plans/<hub>-plans.md
  architecture: ../../architecture/<domain>/<hub>-architecture.md
  design: ../../architecture/solution/<hub>-design.md
  supraway: <relative link to governing SupraWay>
issue: "#<tracking issue>"
---

# <Capability>

<!--
Template: docs/documentation/templates/capability.md
Home: the capability's own home under docs/supra/ (capability catalogue).
Capability documents are NOT absorbed into hub documents: the hub
architecture/solution documents carry a chapter that summarizes and links
here. Rules: ../../agents/document-index.md
Standards: ../../documentation/standards.md
Replace every <placeholder>. "Not applicable" is stated with a reason.
-->

## Purpose

The problem this capability solves, business terms first, then technical.
What it enables, for whom. Specialization and generalization (how it
improves the platform).

## Boundary and ownership

- What this capability owns: data (one owner per table), operations,
  decisions.
- What it explicitly does not own, and which capability/hub does.
- Consumption: API across boundaries (`/api/v2/<capability>/…`), MCP
  parallel gateway over shared services, services in-process only. No deep
  imports — barrel/alias/registry only.

## Operations (gateway)

| operationId | API name | MCP name | Purpose | Auth scope |
|---|---|---|---|---|
| `<immutable-id>` | `api_<slug>_<operation>` | `mcp_<slug>_<operation>` | | |

One field-level zod schema per operation → API + MCP. Renaming a name
changes the registry label + regeneration only; consumers bind by
`operationId`. Old → new listing for renamed/removed operations.

## Data

Entities/tables owned, conceptual model summary, link to the hub
architecture conceptual ERD and design logical/physical ERDs. Retention,
classification, access control on stored attributes.

## Security

Authentication/authorization model (default-deny), step-up, audit, rate
limits/quotas, STRIDE summary traced to the hub architecture document.

## SupraWays and standards

Governing SupraWay(s) and catalogue entry; standards from the metadata
header and how conformance is evidenced.

## Quality assurance

Per the quality assurance standard
(`../../architecture/standards/quality-assurance-standard.md`):

- Integrity tier: i1 routine | i2 important | i3 critical — harm if wrong:
- Test catalogue link (generated) and mirrored home
  `tests/supra/<capability>/`:
- Minimum test types present for the tier (component; integration and
  contract; negative/security, property, journey, independent review):
- Aspect standards conformed (catalogue rows) with evidence links, or
  waiver with owner and expiry:
- Nightly full-suite and verdict record links:

## Dependencies

Capabilities/hubs consumed (via gateway only), external services behind
ports/adapters, and agreed boundaries with adjacent lanes (issue links).

## Operations and observability

Health, metrics, tracing, alerts, runbook links. RCA lives on the
issue/PR; verification evidence lives on the issue — linked, not copied.

## Status and roadmap

Current state (built / partial / planned — verified, not assumed), known
gaps named with tracking issues, next slices. Discuss after each PR.

---

#<lane> — Issue #<tracking issue>

<!-- Template authored for Issue #8003 -->
#CISO-bhdm — Issue #8003
