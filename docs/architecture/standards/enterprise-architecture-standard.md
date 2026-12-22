---
type: standards
hub: platform
owner: CEO lane
status: active
version: 1.0.0
standards: [TOGAF-10, C4, ArchiMate-3.2]
links:
  master-entry: ../../index.md
  catalogue: standards.md
  document-index: ../../agents/document-index.md
issue: "#8187"
---

# Enterprise Architecture and Strategy Standard

**Owner capability:** SupraPod (platform definition and composition), with each hub owning its domain architecture.

## Purpose

Align strategy, business capabilities, information systems, and technology so every capability has one home, one owner, and a recorded migration path. Architecture states what exists and its boundaries; design states how it is realized; neither substitutes for the other.

## Standards adopted

| Standard | Role here |
|---|---|
| TOGAF 10 | Architecture development cycle: vision, business, information systems, technology, opportunities and migration planning |
| C4 model | Four abstraction levels: system context, containers, components, code for critical paths |
| ArchiMate 3.2 | Enterprise modelling notation across business, application, and technology layers |
| Architecture Decision Records | Immutable decision capture: title, status, context, decision, consequences |

## Normative requirements

1. Every hub and capability maps to a business capability, value stream, and owning lane; an unowned component is a governance failure, named and assigned the same day it is found.
2. Every system is documented at C4 levels 1-3; level 4 is required for critical paths (identity, authorization, audit, payments, execution, signing).
3. Major architectural shifts — framework, protocol, ownership, deployment shape — are captured as ADRs per domain, never flat, before or in the same change that implements them.
4. One capability, one home, one barrel or registry, consumed through doors only; deep imports across capability boundaries are non-conformant.
5. Independent deployment is designed consumption-first: table ownership (one owner per table, no projections), consumer doors, and verdict paths are proven before any deployment shell is built.
6. Migration is planned in the hub plans document first; consolidation precedes archiving, with a reference sweep proving zero stale pointers.

## Enforcement

- Document-index hierarchy and PR update matrix; master index one listing place.
- Policy Gate residency and documentation checks; capability census ratchet.
- Review: architecture chapter per capability in hub architecture and design documents.

## Evidence

- Hub plans, architecture, and design documents linked from the master index.
- ADR index per domain with decision status.
- Census evidence on the tracking issue: homes, deep-import count, unowned components.

## Conformance and named gaps

Deep-import bypass and unconsolidated hub documents are named gaps tracked under the composable platform program; this standard does not claim they are closed. A standard with no owner capability and no enforcement mechanism is named as a gap in the catalogue row, never claimed as conformance. Waivers require owner, reason, compensating control, and expiry; expired waivers block the affected change.

---

#CISO-bhdm — Issue #8187
