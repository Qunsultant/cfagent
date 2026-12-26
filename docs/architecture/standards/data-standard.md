---
type: standards
hub: platform
owner: CDO lane
status: active
version: 1.0.0
standards: [DAMA-DMBOK2, ISO-8000]
links:
  master-entry: ../../index.md
  catalogue: standards.md
  document-index: ../../agents/document-index.md
issue: "#8187"
---

# Data Standard

**Owner capability:** SupraRec (records and ledger), SupraLin (lineage), the owning capability for each table.

## Purpose

Data has one owner, one home, and a governed lifecycle: classification, quality, retention, lineage, and access are designed, not accumulated.

## Standards adopted

| Standard | Role here |
|---|---|
| DAMA-DMBOK2 | Eleven knowledge areas: governance, architecture, modelling, storage, security, integration, content, reference data, warehousing, metadata, quality |
| Data quality dimensions | Accuracy, completeness, consistency, timeliness, uniqueness, validity measured per dataset |

## Normative requirements

1. One owner per table; non-owners consume through doors only. Projections and duplicated copies are not an end state; same information never lives in multiple places.
2. Transactional state lives in the relational system of record behind ports and adapters; schema truth is declared once and migrations are generated, never hand-edited, and carry no runtime data-definition changes.
3. Every dataset is classified (public, internal, confidential, restricted) with retention, archival, and deletion rules stated in the owning capability document.
4. Records created by automated actors carry provenance: creator, source, inputs, and decision reference.
5. Seed data is owned by the capability, registered in the generated seed index, inserted only into empty areas, never upserted over operator state, and seeded disabled: enablement is a deliberate, attributable lifecycle act.
6. Data quality is measured per dataset with named thresholds; a breached threshold is a named defect with an owner, not a dashboard decoration.

## Enforcement

- Generated seed index with stale-pin check; unregistered seed sets are not seeded.
- Migration generation from declared schema; batch-write discipline in adapters.
- Policy Gate residency: data access code lives in the owning capability home.

## Evidence

- Table ownership census: owner, classification, retention per table.
- Seed ledger row per run with verified counts.
- Lineage records for derived datasets.

## Conformance and named gaps

Seed conformance is partial: most capabilities have no seed home yet and the generated index must become the runtime driver; tracked under the seeding program. A standard with no owner capability and no enforcement mechanism is named as a gap in the catalogue row, never claimed as conformance. Waivers require owner, reason, compensating control, and expiry; expired waivers block the affected change.

---

#CISO-bhdm — Issue #8187
