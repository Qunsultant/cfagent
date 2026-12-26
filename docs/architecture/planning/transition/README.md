---
type: index
owner: CEO-aimp
status: active
issue: "#8051"
---

# transition

## Purpose

Transition architecture: how the architecture moves from its current state,
through intermediate states, to its future state — sequencing,
dependencies, and the order in which capabilities, data, and consumers
move. This folder answers "in what order, and what depends on what"; it
does not decide what is deprecated.

Deprecation decisions live only in
[`docs/architecture/adr/deprecations/`](../../adr/deprecations/README.md).
Documents here reference those decision records; they do not restate,
duplicate, or override them. There is no deprecation ledger or register:
the ADR decision record carries the decision and its transition state
(successor, owner, callers, status, proof, archive status), and gate code
reads that folder directly.

## What belongs here

- Transition architecture documents: current state, intermediate states,
  future state, sequencing, and dependencies between moves.
- References to the ADR deprecation decision records that a transition
  step depends on.

## What does not belong here

- Deprecation decisions, a deprecation ledger, or a deprecation register
  (decision home: `docs/architecture/adr/deprecations/`).
- Dated plans.
- Content brought back from `archive/`: archived documents are not valid
  input.

## Contents summary

Transition architecture documents. Full listing: generated
[index.md](index.md).

## Relations

Deprecation decisions: [`docs/architecture/adr/deprecations/`](../../adr/deprecations/README.md).
Process: [`docs/agents/deprecation-process.md`](../../../agents/deprecation-process.md).
Overall structure: [architecture README](../../README.md).
