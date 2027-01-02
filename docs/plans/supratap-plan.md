---
type: plan
hub: WisHub
owner: CDO lane
status: active
version: 1.1.0
standards: [TOGAF-10, C4, ArchiMate-3.2, UML-2.5, BPMN-2.0]
links:
  capability: ../supra/supratap.md
  solution: ../architecture/solution/supratap-solution.md
  operating-way: ../supra/supraways/supratap-supraway.md
  master-index: ../index.md
---

# SupraTap — Improvement Plan

## Contents

- [1. Governing rules for every slice](#1-governing-rules-for-every-slice)
- [2. Slice 1 — Documentation and definition](#2-slice-1--documentation-and-definition)
- [3. Slice 2 — Residency and one configuration](#3-slice-2--residency-and-one-configuration)
- [4. Slice 3 — One job, declared parameters](#4-slice-3--one-job-declared-parameters)
- [5. Slice 4 — Generated interface and scheduling surface](#5-slice-4--generated-interface-and-scheduling-surface)
- [6. Slice 5 — Platform capability leverage](#6-slice-5--platform-capability-leverage)
- [7. Slice 6 — Optimization and live proof](#7-slice-6--optimization-and-live-proof)
- [8. Implementation schedule](#8-implementation-schedule)
- [9. Completion criteria](#9-completion-criteria)
- [10. Document index](#10-document-index)
- [Change log](#change-log)

This plan sequences how the capability converges to its solution design
([solution design](../architecture/solution/supratap-solution.md)). The capability document
states what the capability is; the design states what must exist; this plan
states the order of work, the evidence each step must produce, and the
measures that prove progress. Each step is one coherent slice: complete in
itself, consumers migrated in the same slice, superseded material retired by
proof, documentation updated in the same change.

## 1. Governing rules for every slice

- Document first: the design is updated before code is conformed to it.
- One implementation: no parallel job, registry, configuration system, or
  interface beside the generated one.
- No fixed behaviour: every varying value becomes a declared parameter
  resolved through the configuration capability.
- No bans by design: completion, cadence, sharding, and source choice are
  configuration, labelled and auditable.
- Evidence per slice: census movement, generated-test proof, checks green
  by name, and live end-to-end proof after merge. Merged is not live.

## 2. Slice 1 — Documentation and definition

Tracking: documentation vehicle #9191.

- Capability, solution/design, operating way, and plan documents separated
  and business-professional, with no historical or delivery references.
- The one capability definition declared in full: identity, operations,
  datasets, sources, universes, provider–dataset matrix, parameters, data
  contracts, interface bindings, test invariants.
- Retire by name any prior fixed-behaviour rules that conflict with the
  design, including embedded cadence and completion prohibitions.

Evidence: documents reviewed against the enterprise architecture document
and platform standards; definition validates; generated surfaces enumerate
the full operation set.

## 3. Slice 2 — Residency and one configuration

Tracking: residency programme #7665; structure fold-in #7553; private
configuration retirement #6799.

- All owned source, routing, merge, and configuration-declaration code
  resident in the capability home under the standard structure; consumers
  migrated to generated operations and the one barrel in the same slice.
- Private configuration resolution retired into the configuration
  capability; private registry retired into the registry capability.
- Direct source access outside the home eliminated and mechanically
  rejected thereafter.

Evidence: residency census movement with explicit denominator; zero direct
source endpoints outside the home; one resolution path proven by generated
tests.

## 4. Slice 3 — One job, declared parameters

Tracking: generation programme #8116. Prior fixed-behaviour rules, including
the completion prohibition recorded as #2144 and any embedded monthly
cadence default, are retired by this plan and replaced with declared,
labelled, auditable configuration.

- One runner skeleton with dataset strategies and source adapters;
  universe hydration as a declared dependency, never inline.
- Parameters declared and generated into every surface: universe, dataset,
  primary source, gap-fill source, freshness budget, shard size,
  concurrency, parallel cap, execution mode.
- Shard planning wired behind the declared shard size; sequential and
  parallel execution proven at multiple shard sizes.
- Merged artifact with per-symbol and per-field provenance, completeness
  accounting, and live/delayed labelling.
- Cadence removed from definitions; freshness budgets declared instead.

Evidence: single-source and primary plus gap-fill runs over the same
universe produce equivalent artifact shapes; completeness and provenance
verified by generated contract tests; no embedded schedule remains.

## 5. Slice 4 — Generated interface and scheduling surface

Tracking: generation programme #8116.

- Generated manual interface in the experience shell: Universes, Single
  source, Primary plus gap-fill, Runs and provenance tabs; every dropdown
  generated from the definition and catalogue.
- Scheduling surface generated from the same definition; schedules owned
  by the scheduling capability; manual and scheduled runs invoke the
  identical operation.
- Generated API and MCP operations cover the full surface behind the one
  gateway.

Evidence: interface, API, MCP, catalogue, and tests regenerate from one
definition change; a new source appears in every surface without interface
or job code changes.

## 6. Slice 5 — Platform capability leverage

- Identity and credentials through the identity and security capabilities
  for every account-bound source.
- Breaker admission per source operation; observability service levels per
  source, dataset, and universe.
- Ingest signals published for subscribers; ledger record per run;
  lineage walkable from consumer result to source values.
- Pre-execution refusal for spend and rate limits; audit verdicts over
  merged artifacts; independent generated conformance proof.
- Privacy contracts applied to stored copies; entitlement, payment, and
  revenue capabilities engaged where data is a paid product input.

Evidence: each capability in the design utilization table is either
consumed by contract with a generated test, or explicitly recorded as not
consumed with its boundary.

## 7. Slice 6 — Optimization and live proof

- Freshness, completeness, gap-fill rate, latency, error rate, and cost
  per run measured and tuned through configuration: shard size,
  parallelism, source selection, freshness budgets.
- Point-in-time integrity completed for evaluation consumers, or explicitly
  dispensed with an expiry and a named owner.
- Live end-to-end proof: universe hydration, single-source run, primary
  plus gap-fill run, scheduled run, and consumer pipeline over the merged
  artifact, proven in the deployed environment.

Evidence: measures trend against declared targets; live proof recorded;
census shows owned code resident, generated surfaces complete, manual
surfaces retired by proof.

## 8. Implementation schedule

| Order | Slice | Depends on | Completion evidence |
|---|---|---|---|
| 1 | Documentation and definition | None | Reviewed documents; validated definition |
| 2 | Residency and one configuration | Slice 1 | Census movement; zero direct source access outside the home |
| 3 | One job, declared parameters | Slices 1–2 | Equivalent single-source and gap-fill artifacts; provenance proof |
| 4 | Generated interface and scheduling | Slice 3 | One definition change regenerates every surface |
| 5 | Platform capability leverage | Slices 3–4 | Contract consumption or explicit boundary per capability |
| 6 | Optimization and live proof | Slice 5 | Measures within budget; deployed end-to-end proof |

Slices are delivered serially unless a later slice is demonstrably independent
and its vehicle cannot conflict with an earlier slice. Each slice is complete
in itself, migrates its consumers in the same change, and retires superseded
material by proof.

## 9. Completion criteria

The plan is complete when the design holds in the deployed system: one
definition generating every surface, one parameterized job for every
acquisition pattern, one configuration resolution path, schedules owned by
the scheduling capability, every platform capability leveraged by contract
or explicitly bounded, and measures proving completeness, freshness, and
cost within declared budgets.

## 10. Document index

| Document | Purpose |
|---|---|
| [Capability](../supra/supratap.md) | Business purpose, ownership, model, and measures |
| [Solution and design](../architecture/solution/supratap-solution.md) | Technical realization |
| [Operating way](../supra/supraways/supratap-supraway.md) | Day-to-day operating discipline |
| [Master document index](../index.md) | One listing place for platform documents |

## Change log

| Version | Date | Change |
|---|---|---|
| 1.1.0 | 2026-12-31 | Professional structure, implementation schedule, and tracking references confined to the plan. |
| 1.0.0 | 2026-12-31 | Initial separated capability, solution, operating way, and plan documents. |

## Slice 3 — One job, declared parameters (in progress)

The parameterized acquisition runner lands in
`src/supra/supratap/core/acquisition/` with dataset strategies,
acquisition ports, behaviour tests, and the declared job
definition builder. Evidence in this slice: shard planning at
declared sizes, sequential and capped-parallel execution,
gap-fill of missing symbols/fields only, merged provenance with
delayed completeness and freshness verdicts, declared universe
dependency refusal and hydration dispatch, and Yahoo-only
equivalence with broker plus gap-fill. Remaining in the plan:
generated interface and scheduling surface (Slice 4), platform
capability leverage (Slice 5), and deployed live proof (Slice 6);
merged is not live.

Consumer evidence added on DEFECTS fix: `feed.acquire` registered on the feed step registry and reached by SupraFlo's composed registry, proven by the generated mirrored contract suite; flat manual curated-universe suite retired into the mirrored generated suite, index-list delegate remainder archived with importers repointed to the barrel, census baseline regenerated in-diff (nonResident and manualTest each shrink by one). Remaining: generated interface and scheduling surface (Slice 4), non-quotes dataset adapter legs and platform capability leverage (Slice 5), deployed live proof (Slice 6).
