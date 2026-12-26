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

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 5 file(s) under `src/supra/supratik/`
(adapters/serviceRuntime.ts, config/catalogue.ts, doors/research.ts, index.ts, seeds/index.ts). Seed definitions live in `src/supra/supratik/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

Gateway #8769: operations defined once with `defineOperation`, API+MCP through the one Hono middleware gateway (`registerApiOperations`/`registerMcpOperations`); baseline `docs/architecture/standards/suprahub-development-process.md`.
