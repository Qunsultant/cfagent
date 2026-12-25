---
type: index
hub: platform
owner: CISO-bhdm
status: active
version: 1.0.0
issue: "#8121"
---

# Blueprints

A blueprint is a complete, reusable target shape for a class of thing:
the whole arrangement, shown at a level where a builder can instantiate it
without inventing structure. A blueprint answers "what does a finished one
look like, end to end?"

## What belongs here

- Target shapes for a hub, a capability, a door set, a deployment unit, or
  a document set — components, boundaries, ownership, and the seams between
  them, drawn as one coherent whole.
- Instantiation checklists: what must exist, in what order, for a new
  instance to conform to the blueprint.
- Variants, with the condition that selects each variant stated explicitly.

## What does not belong here

- A single recurring solution to a recurring problem — that is a
  [pattern](../patterns/README.md).
- A rule that must always hold — that is a
  [principle](../principles/README.md).
- Sequencing, dates, and status for a specific instance — that is a plan,
  in `docs/plans/`.
- Product or technology selection for realizing the shape — that is
  technical documentation, in [`../technical/`](../../technical/README.md).

## How a blueprint is written

1. Name the class of thing and the outcome a conforming instance produces.
2. Show the whole shape: parts, boundaries, owners, doors, data ownership.
3. State the invariants every instance keeps and the points of variation.
4. Give the instantiation checklist and the conformance check.
5. Link the patterns, principles, and approaches the blueprint applies —
   by reference, never by copying their content.

## Initial content

The hub blueprint is the first instance pattern of this platform: one hub
document, plans, architecture, and design, with capability documents linked
and never absorbed, consolidated sources archived path-mirrored. Its worked
instance and document listing live in the master index; the blueprint
document itself is added here when the second hub instantiates it, so the
blueprint is extracted from two real instances rather than invented from
one.

This folder is vendor-independent and technology-neutral. It names no
vendor, product, or specific technology. Such information belongs only in
[`../technical/`](../../technical/README.md) or in documentation explicitly
marked technical, and is linked from here only as a technical reference.
Documents in this folder are listed once, in the master index
[`../../index.md`](../../../index.md); this README does not duplicate that
listing.

---

#CISO-bhdm — Issue #8121

## Documents in this home

- [ABoK & Target State Blueprint](abok-target-blueprint.md) — target-state
  blueprint for the platform (moved verbatim from the singular
  `blueprint/` folder, #8051).
- [Enterprise Architectural Blueprint — Blueprint-01](blueprint-01.md) —
  approved architectural specification (moved verbatim, #8051).

## Purpose

Complete reusable target shapes for a class of thing.

## What belongs here

Target shapes, instantiation checklists, variants.

## What does not belong here

Single recurring solutions (patterns/), rules (principles/), plans.

## Contents summary

2 document(s). Full listing: generated [index.md](index.md).

## Relations

patterns/, principles/, enterprise/. Overall structure: [architecture README](../../README.md).
