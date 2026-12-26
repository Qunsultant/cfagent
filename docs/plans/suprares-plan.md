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
