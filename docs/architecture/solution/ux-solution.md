---
type: design
hub: platform
owner: CPO lane
status: active
version: 1.0.0
links:
  master-entry: ../../index.md
  architecture: ../enterprise/ADD.md
  agentic-architecture: ../agentic/agentic-architecture.md
  document-index: ../../agents/document-index.md
issue: "#8051"
---

# UX Design

Design document: how user experience is specified and validated. It
is not an architecture document and not a standard — UX structure is
`docs/architecture/domains/UX/ux-architecture.md` (including its §22
consolidated users, journeys, and design-system structure), and the
enforceable UX and accessibility rules are
`docs/architecture/standards/ux-accessibility-standard.md`, which
this document does not restate. Agentic product design is
`agentic-product-design.md` in this folder. Consolidated 2026-12-22
from the former mixed design document (archived path-mirrored under
`archive/`).

Design principles and process are
`agentic-product-design.md` §3 and §5; acceptance and quality are its
§8. This document holds the UX-specific design content.

## 1. Users and identities

Design for:

- Organization owners.
- Tenant administrators.
- Workspace administrators.
- Members.
- Viewers.
- Approvers.
- Auditors.
- Platform operators.
- Service principals.
- Delegated agent workloads.

A user may belong to several tenants. A role may differ between tenants or workspaces.

Role names must not substitute for explicit permissions.

## 2. Core product journeys

Each journey requires primary, failure, recovery, accessibility, and unauthorized-access cases.

| Journey | Required outcome |
|---|---|
| Onboarding | Correct identity, tenant, membership, and initial policy |
| Goal creation | Clear objective, inputs, constraints, and output |
| Plan review | Understand proposed work, permissions, cost, and limitations |
| Execution | Accurate progress and bounded delegation |
| Approval | Exact action and consequences are inspectable |
| Result review | Evidence, artifacts, and uncertainty are visible |
| Interruption | Work resumes, reconciles, or escalates safely |
| Cancellation | Remaining work and completed effects are explained |
| Collaboration | Ownership, handoffs, and versions are explicit |
| Improvement review | Baseline, candidate, guardrails, and results are comparable |
| Offboarding | Access, active work, exports, and retention are handled |

## 3. Design system

Use one coherent system rather than several overlapping libraries.

### Required layers

```text
Principles
→ primitive tokens
→ semantic tokens
→ reusable components
→ product patterns
→ page templates
```

### Token dimensions

- Color.
- Typography.
- Spacing.
- Density.
- Borders.
- Elevation.
- Focus.
- Motion.
- Responsive behavior.

Keep theme, density, typography, branding, and reduced motion independently configurable where supported.

Select one canonical token source. Generate other representations; do not maintain competing hand-edited values.

If cross-tool interoperability is needed, assess the Design Tokens Community Group format. It is a Community Group specification, not a W3C Recommendation. [designtokens](https://www.designtokens.org/TR/2025.10/format/)

### Mandatory product components

```text
Goal editor
Plan viewer
Task status
Activity timeline
Evidence panel
Artifact viewer/editor
Approval review
Budget indicator
Error/recovery panel
Memory management
Candidate comparison
Outcome report
```

Token, component, and page-shell enforceable rules — one token
source of truth, contrast, keyboard and focus behavior, generated
surfaces, and per-surface accessibility testing — are the UX and
accessibility standard; the structural component and token model is
`docs/architecture/domains/UX/ux-architecture.md` §6 and §22.

## 4. UX deliverables

For a material surface: affected users and journeys (primary,
failure, recovery, accessibility, and unauthorized-access cases),
interaction and state diagrams, component and token guidance against
the one design system, acceptance criteria including accessibility
evidence, and known limitations. Update affected artifacts in the
implementation PR under
`docs/documentation/impact-and-synchronization.md`; explain "no
change required" where appropriate.
