---
type: standards
hub: platform
owner: CISO-bhdm
status: active
version: 1.0.0
standards: [TOGAF-10, C4, ArchiMate-3.2, UML-2.5, BPMN-2.0]
links:
  master-entry: ../../index.md
  catalogue: standards.md
  document-index: ../../agents/document-index.md
issue: "#8187"
---

# Documentation Standard

**Owner capability:** Platform (document index rules), each hub and capability (its documents).

## Purpose

Documentation is complete, singular, and current: one listing place, one home per kind, consolidated then archived, promoted the same day it is created.

## Standards adopted

| Standard | Role here |
|---|---|
| Documentation standards | Notation per domain: architecture, data, application, technology, security, governance |
| Metadata header | Type, hub, owner, status, version, standards, links, issue on every document |

## Normative requirements

1. The master index is the one listing place; other documents link to it and never duplicate listings. An unindexed document is a governance failure, named and fixed the same day.
2. Architecture and design are separate documents; hub documents are plans, architecture, and design in their defined homes; capability documents are linked, never absorbed.
3. All documentation is vendor-independent and technology-neutral except under the technical home or explicitly marked technical.
4. Every pull request updates the documents its change touches in the same PR or states explicit no-change per applicable matrix row; documents ride the code PR, and separately created documentation merges on its own.
5. Consolidation precedes archiving: sources consolidate into successor documents, archive path-mirrored, reference sweep proves zero stale pointers, nothing is simply deleted.
6. Root-cause analyses live on the issue or pull request; verification evidence lives on the issue; documents state claims and link evidence.

## Enforcement

- Document-index rules and PR update matrix enforced in review.
- Metadata header presence checked for new and touched documents.
- Daily review drops tasks not in the governing task document and names unpromoted documents.

## Evidence

- Master index reconciled against the document census.
- Consolidation and archive proof with zero-stale-pointer sweep in the PR.
- Template conformance for new documents.

## Conformance and named gaps

Hub consolidation beyond the first instance and legacy document census completion remain fleet work under daily governance. A standard with no owner capability and no enforcement mechanism is named as a gap in the catalogue row, never claimed as conformance. Waivers require owner, reason, compensating control, and expiry; expired waivers block the affected change.

---

#CISO-bhdm — Issue #8187
