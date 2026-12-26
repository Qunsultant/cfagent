---
type: standards
hub: platform
owner: owning capability lane
status: active
version: 1.0.0
standards: [BIZBOK, BABOK, PMBOK-7]
links:
  master-entry: ../../index.md
  catalogue: standards.md
  document-index: ../../agents/document-index.md
issue: "#8187"
---

# Business and Requirements Standard

**Owner capability:** The owning capability for each requirement; SupraPod for cross-capability value streams.

## Purpose

Requirements are traceable from business need to implementation to test evidence, so value, scope, and risk are decided explicitly rather than discovered after delivery.

## Standards adopted

| Standard | Role here |
|---|---|
| BIZBOK | Business capabilities, value streams, and organization mapping |
| BABOK | Requirements elicitation, analysis, traceability, and change control |
| PMBOK 7 | Value delivery, scope, risk register, and stakeholder engagement |

## Normative requirements

1. Every requirement has a unique identity, an owning capability, a business outcome, and acceptance criteria stated before building.
2. Functional, non-functional, transition, and regulatory requirements are distinguished; non-functional requirements carry measurable thresholds (latency, availability, quota, retention).
3. Traceability runs requirement to operation definition to doors to tests to evidence to risk acceptance; a break in the chain is named, not papered over.
4. Scope exclusions are filed as tracked sub-issues at identification time, never left as follow-up notes.
5. Journey impact is stated before and after: what the user sees and does differently, in business terms first.
6. Material risk acceptance stays with the human accountable executive; no lane accepts its own residual risk.

## Enforcement

- Issue template required fields: problem, outcome, journey impact, scope, reuse class, dependencies.
- PR update matrix: capability and design documents change in the same PR as behavior.
- SupraIVV verdict traces requirement coverage, not line coverage alone.

## Evidence

- Tracking issue with acceptance criteria and completion report.
- Requirements traceability in the capability document and test catalogue.
- Risk register entries linked from the owning hub plans document.

## Conformance and named gaps

Traceability is partial where legacy operations lack structured definitions; completion rides the single-definition generation program. A standard with no owner capability and no enforcement mechanism is named as a gap in the catalogue row, never claimed as conformance. Waivers require owner, reason, compensating control, and expiry; expired waivers block the affected change.

---

#CISO-bhdm — Issue #8187
