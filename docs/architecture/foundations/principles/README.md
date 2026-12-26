---
type: index
hub: platform
owner: CISO-bhdm
status: active
version: 1.0.0
issue: "#8121"
---

# Principles

A principle is an unconditional rule that governs decisions across the
platform. A principle answers "what must always hold, whatever the local
pressure?" Principles are few, stable, and each carries its enforcement
mechanism — a principle with no mechanism is a named failure.

## What belongs here

- Platform principles, each with rationale, implications, and the
  mechanism that enforces it (gate, check, registry, review rule).
- Precedence when principles conflict, and who may grant an exception —
  exceptions are recorded, time-bound, and owned.
- Superseded principles, marked as such with their successor, never
  silently edited away.

## What does not belong here

- Default advice with deviation conditions — that is a
  [guideline](../guidelines/README.md).
- Solutions and shapes — [patterns](../patterns/README.md) and
  [blueprints](../blueprints/README.md).
- Domain strategy — that is in [`../strategy/`](../strategy).
- Technology mandates naming a product — technical documentation only,
  in [`../technical/`](../../technical/README.md); a principle states the
  property required, not the product that provides it.

## How a principle is written

1. The rule in one sentence, testable as true or false.
2. Why it holds — the failure it prevents.
3. What it implies for design and delivery decisions.
4. The enforcement mechanism and where its evidence is seen.

## Initial principles

- **Singularity.** One mechanism, built once, consumed platform-wide
  through defined access points; the same information never lives in two
  places. Enforcement: master index for documents, one owner per table,
  one registry definition per operation.
- **Configurable, never either/or.** Both paths are kept behind a
  configuration switch, defaulting fail-closed; a caller never disables
  its own enforcement.
- **Deterministic core.** Deterministic work never runs in an agentic or
  stateful-actor container; agents are thin wrappers over deterministic
  operations.
- **No fabricated surfaces.** Anything advertised — interface, document,
  capability — has a real implementation behind it; gaps are resolved by
  implementing, never by deleting the mention.
- **Working means outcome.** A mechanism merged or a job settled is not
  "working"; working is producing the outcome it exists for, verified
  live.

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

Architectural principles: rules that must always hold.

## What belongs here

Principle statements with rationale.

## What does not belong here

Patterns (patterns/), enforceable standards (standards/).

## Contents summary

0 document(s). Full listing: generated [index.md](index.md).

## Relations

standards/ enforce principles; patterns apply them. Overall structure: [architecture README](../../README.md).

## Technology-agnostic architecture (principle)

Architecture and solution documents are technology-agnostic: they state
required properties in neutral terms (see foundations/terminology).
Vendor and product names live only in `docs/architecture/technical/`
and in code/config behind adapters. A technology choice is an adapter
implementation choice, never an architectural dependency.
