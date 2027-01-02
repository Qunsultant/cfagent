---
type: capability
hub: WisHub
owner: CDO lane
status: active
version: 1.1.0
standards: [TOGAF-10, C4, ArchiMate-3.2, UML-2.5, BPMN-2.0]
links:
  solution: ../architecture/solution/supratap-solution.md
  operating-way: supraways/supratap-supraway.md
  plan: ../plans/supratap-plan.md
  platform: suprahub.md
  master-index: ../index.md
---

# SupraTap — Data Ingestion Capability

## Contents

- [1. Purpose](#1-purpose)
- [2. What the capability owns](#2-what-the-capability-owns)
- [3. What the capability does not own](#3-what-the-capability-does-not-own)
- [4. Business model](#4-business-model)
- [5. Operating principles](#5-operating-principles)
- [6. Measures of success](#6-measures-of-success)
- [7. Document index](#7-document-index)
- [Change log](#change-log)

## 1. Purpose

This document states **what** the business capability is and why it exists. The linked solution states how it is technically realized; the linked plan states when and in what order implementation converges.

SupraTap is the platform's one data-ingestion capability. It acquires data
from external sources, normalizes it into platform shapes, stores an auditable
copy, and serves that copy to every consumer. No consumer fetches an external
source directly, and no other capability carries a private source client.

The business value is completeness with honesty: a consumer receives one
dataset over a declared universe, knows exactly which source supplied every
symbol and field, knows how fresh each value is, and can measure what is
missing instead of discovering it downstream.

## 2. What the capability owns

- Source adapters for brokers and data providers, behind provider ports.
- Universe acquisition: index membership and listings stored as
  snapshot-dated artifacts.
- Dataset acquisition: quotes, options chains, fundamentals, technicals,
  sentiment, and further datasets declared in the capability definition.
- Normalization into canonical platform shapes, with source identity verified
  on every result.
- Stored copies: canonical structured records, raw and large artifacts, and
  rebuildable derived projections.
- Completeness, freshness, and provenance accounting for every run.
- The one capability definition from which its operations, catalogue entries,
  interface, schedules surface, tests, and documentation stubs are generated.

## 3. What the capability does not own

- Research, screening, sizing, or strategy evaluation over the data.
- Order placement or any execution against a broker account.
- Scheduling: when a job runs is a scheduling decision, never embedded in
  this capability.
- Configuration values: parameters are declared here, values are resolved by
  the configuration capability.
- Identity, credentials, authorization, risk refusal, audit verdicts, or
  delivery to people. Each belongs to its owning capability and is consumed
  through its contract.

## 4. Business model

Three acquisition patterns cover the need, and they are parameterizations of
one job, not three implementations:

1. **Universe hydration.** A universe is acquired from its source and stored
   as a dated artifact. Every data job declares the universe artifact it
   consumes and the freshness it requires. A missing or stale universe is a
   named refusal or a dispatched hydration job — never a hidden subroutine
   inside a data run, and never an invented membership list.
2. **Single-source acquisition.** One declared primary source supplies the
   dataset over the universe. A delayed source used alone completes the full
   pipeline on its own; freshness is a declared property of the run, not a
   defect of the source.
3. **Primary plus gap-fill acquisition.** A primary source supplies what it
   can — for example live broker data — and a declared gap-fill source
   completes the missing symbols and fields. Gap-fill is explicit
   configuration: the gap-fill source is a selectable parameter, today a
   delayed provider, tomorrow any registered source. There are no bans on
   completing a symbol or a field; there is only the rule that completion is
   declared, labelled with its source and delay, and recorded in provenance
   so a consumer that requires live-only data can reject completed rows.

## 5. Operating principles

- **One implementation, parameterized.** Universe, dataset, primary source,
  gap-fill source, freshness budget, shard size, concurrency, and execution
  mode are parameters. Named presets (single-source, primary plus gap-fill)
  are parameter values, not separate code paths.
- **No fixed behaviour.** Cadence, batch and shard sizing, parallelism,
  retry, timeout, and source selection are externalized configuration.
  Anything that can reasonably vary is a parameter with a declared default
  in the definition and a value resolved by the configuration capability.
- **Honest data.** No silent substitution. Every symbol and field carries
  its source, its as-of time, and its live or delayed classification.
  Completeness is accounted: requested, received from primary, completed by
  gap-fill, still missing.
- **Stored copy first.** Consumers read the stored copy. Refresh is a job;
  reading is not a fetch.
- **Deterministic core.** Acquisition, normalization, merge, and accounting
  are deterministic. Agents may manage and inspect the capability through
  the same generated operations a person uses; they never decide data
  outcomes.

## 6. Measures of success

- Coverage: percentage of requested symbols and fields delivered, by source,
  dataset, and universe.
- Freshness: age of delivered values against the declared freshness budget.
- Gap-fill rate: share completed by the gap-fill source, and remaining
  missing after completion.
- Reliability: run success, latency, and error rate per source.
- Conformance: owned code resident in the capability home, generated
  surfaces covering the full operation set, zero direct source access
  outside the home.

## 7. Document index

| Document | Purpose |
|---|---|
| [Solution and design](../architecture/solution/supratap-solution.md) | Technical realization of this capability |
| [Operating way](supraways/supratap-supraway.md) | Day-to-day operating discipline |
| [Improvement plan](../plans/supratap-plan.md) | Implementation sequence and evidence |
| [Platform definition](suprahub.md) | Hub and capability ownership |
| [Enterprise architecture](../architecture/enterprise/ADD.md) | Governing architecture |
| [Documentation standard](../architecture/standards/documentation-standard.md) | Interim documentation authority |
| [Master document index](../index.md) | One listing place for platform documents |

## Change log

| Version | Date | Change |
|---|---|---|
| 1.1.0 | 2026-12-31 | Professional structure, metadata, contents, document index, and explicit what/realization/plan separation. |
| 1.0.0 | 2026-12-31 | Initial separated capability, solution, operating way, and plan documents. |

## Generated v2 manual tabs (#7683 slice C)

The operations registry lives in `src/supra/supratap/operations.ts`
(gateway-era home; the legacy `doors/` barrel only re-exports it).
One `defineOperation` per manual tab generates API, MCP, SupraReg
catalogue, typed client and contract tests from the same
field-level Zod schema, identical
`api_tap_<operation>` / `mcp_tap_<operation>` remainder:
`universes_list`, `data_modes_list` (Yahoo-only full-dataset with
no broker, and Broker + Yahoo gap-fill), `providers_list`,
`feed_jobs_list`, `runs_list` (run provenance from stored
artifacts; dataset rows never served, unbound store refused by
name), and `acquisition_run` — the one parameterized run
(universe, dataset, primary and gap-fill source, freshness
budget, shard size, sequential/parallel shards, parallel cap,
universe dependency) the manual tabs invoke and SupraTik
schedules under the identical operation name; Yahoo-only is the
same operation with no gap-fill source. Unbound execution is
refused by name, never a silent inline substitute. Rendering the manual tabs Universes / Yahoo-only /
Broker + gap-fill / Runs provenance in DataHub is ExpHub/CPO-owned
follow-up work consuming these generated operations; this slice
ships no SupraExp or client hand surface. No scheduling operation or UI is
served here: SupraTik owns when under the identical operation
name, SupraFlo executes, ExpHub renders. Provider lifecycle
actions keep their existing Data Providers panel home until their
own generated-operation slice; merged is not live — Docker proof
is owed after merge.
