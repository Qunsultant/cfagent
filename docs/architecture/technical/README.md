---
type: index
hub: platform
owner: CISO-bhdm
status: active
version: 1.0.0
issue: "#8121"
---

# Technical

This is the one home for vendor, technology, and product information in
the architecture tree. Everywhere else — strategy, architecture, design,
blueprints, guidelines, frameworks, patterns, approaches, principles —
documentation is vendor-independent and technology-neutral: it states
properties, boundaries, and decisions without naming the product or
technology that realizes them.

## What belongs here

- Vendor, product, and technology evaluations, selections, and
  configuration guidance.
- Technology-specific realization notes: how a neutral design is
  implemented on a chosen technology, and what that choice costs.
- Migration and exit notes per technology: what would change if the
  technology were replaced, proving the neutral design above it holds.

## What does not belong here

- Neutral architecture, patterns, principles, or strategy — those live in
  their own folders and link here only for the technical realization.
- Secrets or credentials of any kind, in any document, ever.

## Rule

A document outside this folder (and outside documentation explicitly
marked technical) that names a vendor, product, or specific technology
is a governance failure: it is rewritten neutrally, and the technical
content moves here, in the same change that finds it. Documents in this
folder are listed once, in the master index
[`../../index.md`](../../index.md).

---

#CISO-bhdm — Issue #8121

## Purpose

The one vendor/technology home. No architecture lives here.

## What belongs here

Vendor/product/technology evaluation, selection, realization, migration/exit notes.

## What does not belong here

Architecture of any kind (domain folders, blueprints/, enterprise/) — technical documents realize neutral architecture, never define it. Domains carry just domain architecture; no per-domain technical-architecture documents.

## Contents summary

3 document(s). Full listing: generated [index.md](index.md).

## Relations

All folders link here only for realization. Overall structure: [architecture README](../README.md).
