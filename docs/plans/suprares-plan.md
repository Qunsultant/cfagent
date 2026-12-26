---
type: plans
hub: invhub
owner: cio-aimp
status: active
version: 1.0.0
standards: [TOGAF-10]
links:
  master-entry: ../index.md
  architecture: ../architecture/solution/suprares-solution.md
  design: ../architecture/solution/suprares-solution.md
issue: "#7895"
---

# SupraRes — Plan

## Purpose

SupraRes is the investment-research capability of InvHub: catalog-first
strategy definitions, research execution, scoring and simulation.
Research/recommend only; the CEO is the human investment authority.

## Sequence status

- ResearchAgent elimination phase 1 (#7895, this PR): research task
  ledger moves from the DO store to D1 under SupraRec
  (`research_tasks` + `research_task_history`, journal idx22 after
  eneo_s8 idx21); the SupraRes executor delegates to the D1 ledger,
  failing closed when unbound. No DO-to-D1 data migration
  (suprarec-SW-3); the DO store is deprecated in place.
- Phase 2/3 (#7214 remainder, after phase 1 lands): re-point entry
  paths, archive ResearchAgent, zero DO binding.
- Catalog consumers after the ledger: options screener first data
  consumer, OODA first strategy-picker consumer; directional
  classification first-class at selection (#7711).

## Rules

One lossless server-side catalog source; definitions are clean data;
SupraTap is the one data door — no provider/broker adapters in
SupraRes; execution/write path lives in SupraExe with human approval.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 25 file(s) under `src/supra/suprares/`
(adapters/researchPublish.ts, assets/equity, core/researchA2aDispatch.ts, core/researchExecutor.ts, core/screenerNames.ts, core/screenerOperations.ts, core/screenerPersona.ts, core/screenerSchemas.ts). Seed definitions live in `src/supra/suprares/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

Gateway #8769: operations defined once with `defineOperation`, API+MCP through the one Hono middleware gateway (`registerApiOperations`/`registerMcpOperations`); baseline `docs/architecture/standards/suprahub-development-process.md`.
