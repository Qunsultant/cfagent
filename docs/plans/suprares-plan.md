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

## Current slice (#8033)

- Options + goal latest/history through the one SupraRes collation
  generalized by run kind (stock unchanged), honest artifact status
  via the one SupraDoc vocabulary, options-run history code in
  `core/optionsRunHistory.ts` with a delegate-only remainder outside
  Supra. No new hand-built door/NLQ (#8523); data adapters remain
  SupraTap-only, execution in SupraExe.

## Named residue (owning issues, never claimed done)

- Generated `defineDoor` operations for goal/options history
  (service reads land first): generation pipeline #8116.
- Archive `src/agents/optionsRuns.ts` delegate after importers move
  to the barrel; retire legacy `options:last_runs` writer cache:
  follow-on under #8033/#7131.
- Live proof + section 15 after merge/deploy: #8033 (merged is not
  live while deploys are held).

Client boundary: pure SupraRes seed definitions are consumed through `@supra/res/client` only; the server barrel `@supra/res` must never enter the client graph (blank signed-in page, #8328 invariant).

Sequencing (#8823): EquityHub screener generation lands serially in the existing PR stream; after merge, Docker + Chrome proof (EquityHub Run scanned>0, exact coded error) is still owed before any working claim — merged is not working. Remaining legacy operations (512 api + 298 mcp) migrate capability by capability under the same pipeline.
