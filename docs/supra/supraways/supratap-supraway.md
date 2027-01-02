---
type: operating-way
hub: WisHub
owner: CDO lane
status: active
version: 1.1.0
standards: [TOGAF-10, C4, ArchiMate-3.2, UML-2.5, BPMN-2.0]
links:
  capability: ../supratap.md
  solution: ../../architecture/solution/supratap-solution.md
  plan: ../../plans/supratap-plan.md
  master-index: ../../index.md
---

# SupraTap — Operating Way

## Contents

- [1. Ways of working](#1-ways-of-working)
- [2. Document index](#2-document-index)
- [Change log](#change-log)

How the capability is operated day to day. What the capability is lives in
the capability document; what must exist lives in the solution design; the
order of improvement lives in the plan.

## 1. Ways of working

1. **Acquire through the job, never around it.** Every universe hydration
   and dataset acquisition is a run of the one parameterized job, started
   manually from the generated interface or by schedule. Direct source
   calls outside the capability home are defects.
2. **Declare, then run.** A run states its universe, dataset, primary
   source, gap-fill source, freshness budget, shard size, and concurrency.
   Presets are parameter values. If a needed combination is not valid, the
   provider–dataset matrix is changed in the definition — never worked
   around in code.
3. **Universe first.** Hydration is its own run with its own provenance.
   Data runs consume a stored universe artifact within its freshness
   budget, or refuse by name. Membership is never invented and hydration
   is never hidden inside a data run.
4. **Completion is labelled.** Gap-fill completes missing symbols and
   fields only when declared. Completed values carry source, as-of time,
   and delayed classification. Consumers requiring live-only data reject
   completed rows by parameter, not by convention.
5. **Schedules own cadence.** When jobs run is decided in the scheduling
   capability alone. The capability declares freshness budgets; it embeds
   no schedule and no cadence default.
6. **Configuration through one path.** Parameter values are changed through
   the configuration capability; names resolve through the registry
   capability. No private configuration file, table, or registry is
   created beside them.
7. **Read the artifact, trust the accounting.** Consumers and operators
   judge a run by its merged artifact: requested, primary, completed,
   missing, freshness verdict, completeness verdict. A run that cannot
   account for itself has failed, whatever values it delivered.
8. **Failure is named.** Invalid combinations, missing universes, stale
   artifacts, source refusals, and deferred shards refuse or report by
   name. Nothing is silently substituted, truncated, or downgraded.
9. **Change by definition.** New sources, datasets, and universes enter by
   definition change and regeneration. Interface dropdowns, catalogue,
   operations, and tests follow automatically.
10. **Cross hubs by protocol only.** Another hub is reached through
    generated API or MCP operations, published events, or artifacts under
    contract. Platform context travels as validated claims; no shared
    in-process context or direct import crosses a hub boundary.
11. **Prove live.** A change is done when the deployed system demonstrates
    it end to end — hydration, acquisition, merge, schedule, consumption —
    with measures recorded. Merged is not live.

## 2. Document index

| Document | Purpose |
|---|---|
| [Capability](../supratap.md) | Business purpose, ownership, model, and measures |
| [Solution and design](../../architecture/solution/supratap-solution.md) | Technical realization |
| [Improvement plan](../../plans/supratap-plan.md) | Implementation sequence and evidence |
| [Master document index](../../index.md) | One listing place for platform documents |

## Change log

| Version | Date | Change |
|---|---|---|
| 1.1.0 | 2026-12-31 | Professional structure and protocol-only cross-hub operating rule. |
| 1.0.0 | 2026-12-31 | Initial separated capability, solution, operating way, and plan documents. |

## Way: one parameterized acquisition job

Never add a per-source or per-dataset acquisition runner. Declare
universe, dataset, primary source, gap-fill source, freshness
budget, shard size, and concurrency with its parallel cap as run
parameters; add a dataset as a strategy row and a source as an
adapter behind the acquisition ports. Gap-fill requests only
missing symbols and fields, completed values carry source and
live/delayed provenance, and a missing or stale universe refuses
by name or dispatches hydration as its own job.

Consume the job through the `feed.acquire` step on the composed pipeline registry; never call the runner through a parallel dispatch or embed universe hydration in a data run. A dataset without a bound adapter leg refuses by name — bind the leg, never substitute another dataset or source.
