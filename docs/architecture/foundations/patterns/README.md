---
type: index
hub: platform
owner: CISO-bhdm
status: active
version: 1.0.0
issue: "#8121"
---

# Patterns

A pattern is a proven, reusable solution to a recurring problem in a
stated context, with its consequences. A pattern answers "we have seen
this problem before — what shape solved it, and what did it cost?"

## What belongs here

- Named patterns with context, problem, forces, solution shape, and
  consequences — including the negative ones.
- Applicability limits: where the pattern must not be used.
- Relationships: patterns that compose, conflict, or supersede each other.
- Evidence: where the pattern is instantiated in this platform.

## What does not belong here

- A complete target shape for a class of thing — that is a
  [blueprint](../blueprints/README.md).
- Advice without a solution structure — that is a
  [guideline](../guidelines/README.md).
- A one-off design for a single instance — that belongs in that hub's
  design document.
- Implementation in a specific technology — technical documentation
  only, in [`../technical/`](../../technical/README.md).

## How a pattern is written

1. Name and one-line intent.
2. Context and recurring problem, with the forces in tension.
3. Solution shape, stated technology-neutrally.
4. Consequences and known failure modes.
5. Instances in this platform, linked — the pattern is extracted from
   real instances, never declared ahead of them.

## Initial patterns

- **Door-only consumption.** A capability is consumed through its
  published doors (operations with one schema serving every door form);
  consumers never import its internals or read its tables. Consequence:
  the capability can be redeployed independently; cost: every consumption
  need must be expressed as an operation.
- **One owner per table.** Each data set has exactly one owning
  capability; non-owners reach it through doors only, with no copied
  projections as an end state. Consequence: one place to change, audit,
  and secure; cost: cross-capability reads are designed, not improvised.
- **Registry-defined operations.** An operation is defined once, with a
  stable identity; names are mutable labels and every surface (interface,
  catalogue, client) is generated from the one definition. Consequence:
  renaming has no consumer effect; cost: generation must be wired into
  the build and hand-edits rejected.
- **Thin agent over deterministic operations.** An agent owns conversation
  and judgment only; all operations, data, and enforcement live in
  deterministic services it invokes. Consequence: behavior is testable
  and auditable; cost: every agent action needs a deterministic operation
  behind it.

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

Proven reusable solutions to recurring problems.

## What belongs here

Named patterns with context, forces, consequences.

## What does not belong here

Complete target shapes (blueprints/), advice (guidelines/).

## Contents summary

0 document(s). Full listing: generated [index.md](index.md).

## Relations

blueprints/, approaches/. Overall structure: [architecture README](../../README.md).
