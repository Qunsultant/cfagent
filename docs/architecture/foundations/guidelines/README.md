---
type: index
hub: platform
owner: CISO-bhdm
status: active
version: 1.0.0
issue: "#8121"
---

# Guidelines

A guideline is directed advice for a recurring decision: what to do by
default, when to deviate, and what a deviation must record. A guideline
answers "how should we normally handle this?"

## What belongs here

- Default choices with their rationale: naming, document placement,
  review depth, evidence required before a claim is reported.
- Deviation rules: who may deviate, what must be recorded, where.
- Worked examples of the guideline applied and of a justified deviation.

## What does not belong here

- An unconditional rule — that is a [principle](../principles/README.md).
- A reusable solution structure — that is a
  [pattern](../patterns/README.md).
- Step-by-step operating procedure for a specific system — that belongs
  with that system's own documentation.
- Product-specific instruction — technical documentation only, in
  [`../technical/`](../../technical/README.md).

## How a guideline is written

1. State the decision it governs and the default.
2. State why the default is the default, in outcome terms.
3. State the deviation conditions and the record a deviation leaves.
4. State how compliance is checked — a guideline with no check is a wish.

## Initial guidelines

- **[Capability residency](capability-residency.md)** — for everyone:
  anytime code is created or modified, it moves into its appropriate
  Supra capability folder in the same PR, consumers wired through doors,
  old path archived with proof.

- **One listing place.** Documents are referred to from the master index
  only; other documents link to the index instead of duplicating lists.
  Deviation: none for listings; a document may link directly to a document
  it substantively discusses.
- **README entry per folder.** Every documentation folder carries a
  `README.md` stating purpose, what belongs, and what does not, so the
  folder explains itself where it is opened.
- **Consolidate, then archive.** Sources are archived path-mirrored only
  after their content is consolidated and references are swept to zero
  stale pointers. Nothing is simply deleted.
- **Verify before reporting.** A status, absence, or outcome claim is
  checked against the live source before it is reported; a merged
  mechanism is never reported as a produced outcome.

This folder is vendor-independent and technology-neutral. It names no
vendor, product, or specific technology. Such information belongs only in
[`../technical/`](../../technical/README.md) or in documentation explicitly
marked technical, and is linked from here only as a technical reference.
Documents in this folder are listed once, in the master index
[`../../index.md`](../../../index.md); this README does not duplicate that
listing.

---

#CISO-bhdm — Issue #8121

## Purpose

Guidelines: advice with rationale, not enforceable rules.

## What belongs here

Guidance documents, capability residency guideline.

## What does not belong here

Enforceable rules (standards/), decisions (adr/).

## Contents summary

1 document(s). Full listing: generated [index.md](index.md).

## Relations

standards/ for enforceable form. Overall structure: [architecture README](../../README.md).
