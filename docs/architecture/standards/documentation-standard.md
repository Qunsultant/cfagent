---
type: standards
hub: platform
owner: CISO-bhdm
status: active
version: 1.1.0
standards: [TOGAF-10, C4, ArchiMate-3.2, UML-2.5, BPMN-2.0]
links:
  master-entry: ../../index.md
  catalogue: standards.md
  document-index: ../../agents/document-index.md
---

# Documentation Standard

## Table of contents

1. Purpose
2. Professional business document requirements
3. Document homes and index
4. Content requirements
5. Enforcement
6. Evidence
7. Conformance

## 1. Purpose

Documentation is complete, singular, and current. Every updated
document is a professional business document stating requirements
only, in one home, indexed once, and kept in sync with the code
that conforms to it. Document first: the document evolves first,
and code, generators, checks, and census conform to it.

## 2. Professional business document requirements

### 2.1 Structure

1. Every document carries a title, a table of contents, an index
   entry in the master index, numbered headings, and numbered
   subheadings. Unnumbered body headings are a defect.
2. Every document carries document control: owner capability,
   status, version, and changelog. A change without a changelog
   entry in the same change is incomplete.
3. Sections state requirements in complete sentences. Requirement
   statements use shall language or numbered normative rules;
   narrative, history, and meeting language do not belong in a
   requirements document.

### 2.2 References

1. Capability, architecture, design, and standard documents contain
   requirements only. They contain no decision references, no
   issue references, no pull-request references, and no tracker
   language.
2. References to work items, sequencing, status, and delivery
   tracking live only in the separate plan tracker document. The
   plan tracker is the one home for references; every other
   document points to requirements, never to tracking.
3. Cross-document references point to the one owning home of the
   referenced requirement. Duplicate requirement text in more than
   one document is a defect; pointers replace copies.

### 2.3 Language

1. Documents are vendor-independent and technology-neutral except
   under the technical home or explicitly marked technical.
2. Terms are defined once in their owning document and used
   identically everywhere. Coined terms without a definition home
   are a defect.
3. Every requirement names its enforcement mechanism or is marked
   as judgment with a named reviewer class. A requirement with no
   mechanism and no reviewer is incomplete.

## 3. Document homes and index

1. The master index is the one listing place. Other documents link
   to it and never duplicate listings. An unindexed document is a
   governance failure, named and fixed the same day.
2. Architecture and design are separate documents. Hub documents
   are plans, architecture, and design in their defined homes.
   Capability documents are linked, never absorbed.
3. Each capability has its own document folder with multiple
   professional documents, one home per subject. Mechanical
   checklist and standards requirements are separate professional
   markdown documents, never a JSON technical file. The duty
   roster is a separate document; the operating model refers to
   it and does not restate it.
4. A temporary drafting document is permitted only on the path to
   integration into its existing home. A new document is created
   only when no existing document owns the subject.
5. Consolidation precedes archiving: sources consolidate into
   successor documents, archive path-mirrored, and a reference
   sweep proves zero stale pointers. Nothing is simply deleted.

## 4. Content requirements

1. Every change updates the documents its change touches in the
   same change, or states an explicit no-change reason per
   applicable document. Documentation rides with code; separately
   created documentation stands on its own.
2. One owning capability is declared per change. The owning
   capability documents carry distinct updated content or a named
   no-change reason. Touched or consumed capabilities carry no
   documentation obligation. Presence in a diff is not
   documentation.
3. Generated documentation is generated from the one definition or
   requirements source and drift-checked. Hand-edited generated
   documentation is a manual step and fails.
4. Checks documentation is markdown requirements first, categorized
   conformance, convergence, generation, optimization, maturity,
   or other, classified mechanical or judgment, with mechanism and
   proof per check. A JSON technical file is never the
   documentation answer.

## 5. Enforcement

1. Document-index rules, numbered-heading structure, table of
   contents presence, and reference-free requirements text are
   enforced mechanically in the Policy Gate and SupraOps QA with
   planted fixtures.
2. Metadata header presence is checked for new and touched
   documents.
3. Daily review names unindexed, unnumbered, duplicate, or
   reference-carrying documents as defects assigned to the owning
   lane in the same change.

## 6. Evidence

1. Master index reconciled against the document census.
2. Consolidation and archive proof with zero-stale-pointer sweep.
3. Template conformance for new documents: title, table of
   contents, index entry, numbered headings and subheadings,
   document control, and changelog.

## 7. Conformance

A standard with no owner capability and no enforcement mechanism
is named as a gap in the catalogue row, never claimed as
conformance. Waivers require owner, reason, compensating control,
and expiry; expired waivers block the affected change.
