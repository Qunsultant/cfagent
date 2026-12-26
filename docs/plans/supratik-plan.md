---
type: plans
hub: opshub
owner: coo-spr9
status: active
version: 1.0.0
standards: [TOGAF-10]
links:
  master-entry: ../index.md
  architecture: ../architecture/solution/supratik-solution.md
  design: ../architecture/solution/supratik-solution.md
issue: "#7895"
---

# SupraTik — Plan

## Purpose

SupraTik is scheduling only: the dispatcher/door that decides when
work runs. It executes nothing; SupraFlo is the only executor.

## Sequence status

- ResearchAgent elimination phase 1 (#7895, this PR): the bounded
  research-ledger recovery sweep rides SupraTik maintenance dispatch
  (`src/supra/supratik/core/ledgerSweep.ts`) over the D1 research
  task ledger under SupraRec, replacing the ResearchAgent `onStart`
  sweep. Screener legs are unchanged.
- DO-exit remainder: Orchestrator/Screener agent exits sequence on
  their own issues; SupraTik keeps the schedule, SupraFlo executes.

## Rules

One scheduler, one ledger, one executor (SupraFlo). No execution
logic in SupraTik; sweeps are bounded and fail closed.
