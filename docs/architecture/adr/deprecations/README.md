---
type: index
owner: CEO-aimp
status: active
issue: "#8051"
---

# deprecations

## Purpose

The only home for deprecation decisions. Every deprecation decision is
recorded once, as a decision record in this folder
(`docs/architecture/adr/deprecations/`). There is no deprecation ledger,
register, or index acting as a second decision home: a ledger/register
duplicates the decision, drifts from it, and is not maintained. The
generated [index.md](index.md) is a listing of this folder, not a decision
record.

Enforcement reads this folder directly. Gate code parses the decision
records here; no generated registry or hand-maintained list sits between
the decision and the gate.

Each decision record carries the transition state for its item: current
state, successor (future state), owner, callers, status, equivalence and
zero-caller proof, observation window, and archive status, per
[`docs/agents/deprecation-process.md`](../../../agents/deprecation-process.md)
§9/§10. A deprecated label alone is a claim, never proof.

## What belongs here

- One decision record per deprecation: what is deprecated, why, the named
  successor, the owner, and the proof and status fields above.

## What does not belong here

- Transition architecture (current → intermediate → future state,
  sequencing, dependencies): that lives in
  [`docs/architecture/planning/transition/`](../../planning/transition/README.md)
  and references the decision records here; it makes no deprecation
  decisions of its own.
- A deprecation ledger, register, census, or consolidated dump restating
  these decisions.
- Content brought back from `archive/`: archived documents are not valid
  input and their content is not revived here.
- Other domains' ADRs, and architecture documents themselves (domain
  folder).

## Contents summary

Deprecation decision records. Full listing: generated [index.md](index.md).

## Relations

Process: [`docs/agents/deprecation-process.md`](../../../agents/deprecation-process.md).
Transition architecture: [`docs/architecture/planning/transition/`](../../planning/transition/README.md).
Overall structure: [architecture README](../../README.md).
