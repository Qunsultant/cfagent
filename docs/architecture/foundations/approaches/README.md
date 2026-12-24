---
type: index
hub: platform
owner: CISO-bhdm
status: active
version: 1.0.0
issue: "#8121"
---

# Approaches

An approach is a chosen way of tackling a class of work: the stance,
sequence, and trade-offs adopted before specific solutions are picked. An
approach answers "how will we go at this kind of problem, and why that
way rather than the alternatives?"

## What belongs here

- Approach statements per class of work: consolidation, migration,
  assurance, incident learning, capability extraction.
- Alternatives considered and the reason the chosen approach won, in
  business and technical terms.
- Entry and exit conditions: when the approach starts, what "done"
  produces, and when it must stop and be re-decided.
- Failure modes observed when the approach was applied, and the
  adjustment made.

## What does not belong here

- A reusable solution structure — that is a
  [pattern](../patterns/README.md).
- A complete target shape — that is a
  [blueprint](../blueprints/README.md).
- The plan for one specific piece of work — that is in `docs/plans/`.
- Tooling or product choices used to execute the approach — technical
  documentation only, in [`../technical/`](../../technical/README.md).

## How an approach is written

1. Class of work and the outcome it must produce.
2. Chosen approach in one paragraph, then the alternatives rejected.
3. Sequence of moves and the evidence each move produces.
4. Stop conditions and the decision that resumes work.

## Initial approaches

- **Problem, solutions, recommendation.** Every task states the problem,
  the permanent solutions with options analysis, and the recommendation
  in business and technical terms — no bridges, fallbacks, or temporary
  solutions as end states.
- **Regression analysis first.** Before changing anything, establish what
  used to work, what changed, and whether the change is a regression.
- **Consolidation before extraction.** A capability is made coherent
  inside the platform first — ownership, doors, consumption proven — and
  only then extracted to independent deployment, from a seen design.
- **Discuss, then build.** Scope is settled in discussion before anything
  is created; a narrow or file-only direction stays exactly that narrow.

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

Named approaches: how a class of problem is tackled.

## What belongs here

Approach definitions and selection criteria.

## What does not belong here

Reusable solutions (patterns/), complete target shapes (blueprints/).

## Contents summary

0 document(s). Full listing: generated [index.md](index.md).

## Relations

patterns/, principles/, guidelines/. Overall structure: [architecture README](../../README.md).
