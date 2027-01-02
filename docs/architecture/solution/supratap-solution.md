---
type: solution
hub: WisHub
owner: CDO lane
status: active
version: 1.1.0
standards: [TOGAF-10, C4, ArchiMate-3.2, UML-2.5, BPMN-2.0]
links:
  capability: ../../supra/supratap.md
  operating-way: ../../supra/supraways/supratap-supraway.md
  plan: ../../plans/supratap-plan.md
  architecture: ../enterprise/ADD.md
  master-index: ../../index.md
---

# SupraTap — Solution and Design

## Contents

- [1. Architecture position](#1-architecture-position)
- [2. Hub boundaries and protocol-only communication](#2-hub-boundaries-and-protocol-only-communication)
- [3. One definition, generated surfaces](#3-one-definition-generated-surfaces)
- [4. The one acquisition job](#4-the-one-acquisition-job)
- [5. Sources and adapters](#5-sources-and-adapters)
- [6. Configuration: one declaration, one resolution](#6-configuration-one-declaration-one-resolution)
- [7. Execution and scheduling](#7-execution-and-scheduling)
- [8. Generated manual interface](#8-generated-manual-interface)
- [9. Capability utilization](#9-capability-utilization)
- [10. Data design](#10-data-design)
- [11. Quality attributes](#11-quality-attributes)
- [12. Document index](#12-document-index)
- [Change log](#change-log)

This document states what must exist. Code conforms to this design; the
design does not describe or mimic any current code shape. Sequencing lives in
the plan document, not here.

## 1. Architecture position

SupraTap is the one data-ingestion capability of the platform, resident in
its capability home under the standard capability structure: core domain
logic, ports, adapters, configuration declarations, generated surfaces, and
one barrel. Owned logic, data adapters, and configuration declarations live
in the home; consumers reach the capability only through generated
operations and persisted artifacts.

The design conforms to the enterprise architecture document
([enterprise architecture document](../enterprise/ADD.md)): one authority per concern, data
architecture and placement rules, the capability-to-runtime crosswalk, the
fifteen-factor profile, and the SOLID, GRASP, and GoF application standard.
It conforms to the platform standards for capability definition, generation,
data, identity and security, observability, quality assurance, naming,
organization layout, documentation, performance, privacy, and operations.

## 2. Hub boundaries and protocol-only communication

### 2.1 Independently deployable hubs

WisHub is independently deployable from SecHub, TekHub, OpsHub, and every
other hub. SupraTap therefore has no compile-time or in-process dependency on
another hub. A capability in another hub is consumed only through its
generated API or MCP operations, published events, or persisted artifacts
exchanged under a versioned contract.

### 2.2 Communication rule

- Cross-hub communication is API-driven through the one gateway, or
  event-driven through published signals where asynchronous delivery is the
  declared contract.
- Direct imports, shared mutable objects, private tables, and in-process
  composition across hub boundaries are prohibited.
- Within WisHub, capabilities likewise consume one another through generated
  operations and artifacts, so a capability can be extracted without changing
  its consumers.
- Contracts are generated from the one capability definition, versioned, and
  carry identical operation names across API, MCP, interface, and agent
  surfaces.
- Gateway middleware applies identity, authorization, configuration and flag
  resolution, breaker admission, rate and quota limits, audit, and error
  shaping once for every operation.

### 2.3 Platform context as validated claims

Platform context is not a shared in-process object passed between hubs. It is
a versioned set of validated claims carried with each API or MCP call:

- tenant, workspace, principal, persona, acting login, delegation, service
  identity, policy version, and session;
- environment and operating modes;
- broker selection, including broker identity, live or paper mode, asset
  type, account type, and account reference;
- data-provider selection and delivery-channel selection.

The identity and security capabilities resolve and sign or otherwise validate
these claims at the entry boundary. The receiving gateway validates them,
and authorization is revalidated at the point of use. Run state — run, job,
chain, schedule, trigger, and trace identifiers — is not platform context; it
is carried as operation parameters and recorded in run records.

There is one platform-context schema and one entry-boundary resolver.
Capability-specific context types and duplicate resolvers converge into
sections of that schema, operation parameters, or run records. SupraSec is
therefore leveraged through generated identity, authorization, and
credential-reference operations, never through imported types, composer
functions, or shared process state.

### 2.4 Capability consumption by protocol

| Concern | Owning capability | Consumption contract |
|---|---|---|
| Identity and acting login | SupraWho | Generated identity operations; validated claims per call |
| Authorization, secrets, credentials | SupraSec | Generated authorization and credential-reference operations |
| Configuration values | SupraSet | Generated configuration resolution operations |
| Identity and catalogue | SupraReg | Generated catalogue and resolution operations |
| Job execution | SupraFlo | Generated job submission and status operations |
| Scheduling | SupraTik | Generated schedule operations invoking the same acquisition operation |
| Gateway transport | SupraVia | Generated API and MCP operations behind the one gateway |
| Admission and resilience | SupraBrk | Gateway middleware decision per source operation |
| Observability | SupraObs | Telemetry contract and service-level reporting |
| Events | SupraQue | Published ingest and change signals |
| Ledger and lineage | SupraRec and SupraLin | Run-record and lineage operations |
| Risk refusal | SupraPre | Pre-execution decision operation |
| Audit and verification | SupraAud and SupraIVV | Verdict and generated conformance-proof contracts |

## 3. One definition, generated surfaces

SupraTap is authored once as one full-stack capability definition declaring:

- identity, hub, and ownership;
- operations with schemas, permissions, and service bindings;
- datasets, sources, universes, and the provider–dataset matrix of valid
  combinations;
- parameters with types, defaults, and validation;
- data model and stored-copy contracts;
- interface surfaces and their parameter bindings;
- test invariants and conformance obligations.

From that definition the platform generation pipeline produces the API and
MCP operations behind the one gateway, the catalogue entries, the manual
interface, the scheduling surface, contract tests, and documentation stubs.
No hand-authored parallel surface is permitted where generation covers it.
Operation names are identical across API, MCP, interface, and agent tools.

## 4. The one acquisition job

Universe hydration, single-source acquisition, and primary plus gap-fill
acquisition are parameterizations of one job implementation:

| Parameter | Meaning |
|---|---|
| `universe` | Stored universe artifact to acquire over, or all universes |
| `dataset` | Quotes, options chains, fundamentals, technicals, sentiment, or any declared dataset |
| `primarySource` | Registered source supplying the dataset |
| `gapFillSource` | Registered source completing missing symbols and fields, or none |
| `freshnessBudget` | Maximum acceptable age of delivered values |
| `shardSize` | Symbols per shard, externalized |
| `concurrency` | Sequential or parallel shard execution, with a parallel cap |
| `executionMode` | Pacing, delivery, shape, and durability axes of the workflow capability |

Design rules:

- **Template Method skeleton, dataset strategies.** One runner resolves the
  universe dependency, plans shards, invokes source strategies, merges,
  accounts completeness, persists the artifact, and records provenance.
  Dataset differences live in named strategies; source differences live in
  adapters behind ports. No dataset or source duplicates the skeleton.
- **Sharding is configuration.** A universe of any size is divided by the
  declared shard size and executed sequentially or in parallel under the
  declared cap. Completed shards are checkpointed and never re-executed on
  retry; deferred shards are named, never silently truncated.
- **Universe is a declared dependency.** The job declares the universe
  artifact and its freshness budget. If the artifact is missing or stale,
  hydration is dispatched as its own job and the data run waits, or refuses
  by name. Hydration is never embedded inside a data run.
- **Gap-fill is declared completion.** The primary source is called first;
  only missing symbols and fields are requested from the gap-fill source.
  Completed values are labelled with source, as-of time, and live or
  delayed classification. There is no prohibition on completing a whole
  symbol or a field; silent substitution is the only forbidden behaviour.
- **Merged artifact with provenance.** One artifact per run records the
  universe snapshot identity, primary and gap-fill sources, requested /
  primary / completed / missing counts, per-symbol and per-field source,
  timestamps, freshness verdict, and completeness verdict. Consumers read
  the merged artifact exactly as they read a single-source artifact.
- **Provider matrix governs validity.** Not every source supplies every
  dataset. The definition declares valid source–dataset combinations;
  invalid combinations refuse by name at validation, before any call.

## 5. Sources and adapters

- Brokers and providers are interchangeable source strategies behind one
  provider port family. Broker identity and data-provider identity are
  independent parameters; no source is assumed as a silent fallback.
- Adapters normalize to canonical shapes and verify returned source
  identity. Credentials are references resolved through the security
  capability; adapters hold no credentials at rest. Acting identity for
  account-bound sources comes from the identity capability.
- New sources are added by registering an adapter and declaring its matrix
  rows in the definition. The job, interface dropdowns, catalogue, and
  tests regenerate; no job code changes.

## 6. Configuration: one declaration, one resolution

- SupraTap declares its parameters in its definition and configuration
  declarations. It owns no configuration system of its own.
- The configuration capability owns values and the single resolution path:
  declared default, operator setting, deployment override. Missing required
  values refuse by name.
- The registry capability owns identity and catalogue: source, dataset,
  universe, and operation names resolve to bindings generated from the
  definition. SupraTap keeps no private registry.
- Cadence is not a SupraTap concept. The capability declares freshness
  budgets — a data-quality property. When jobs run is decided solely by
  schedules in the scheduling capability. No default schedule is embedded
  in any definition.

## 7. Execution and scheduling

- Jobs execute on the workflow capability under its execution-mode axes:
  concurrency, pacing, delivery, shape, and durability, overridable per
  definition, per stage, and per run within declared bounds.
- Manual execution and scheduled execution invoke the identical generated
  operation with the same parameters. The manual interface contains no
  scheduling controls; the scheduling capability contains no acquisition
  logic.
- Retry, timeout, checkpointing, and parallel caps are externalized policy
  parameters with declared bounds; invalid values refuse by name.

## 8. Generated manual interface

One generated interface, presented in the experience shell, with tabs
derived from the definition:

- **Universes** — source and universe selection (one or all), hydrate now,
  artifact freshness and status.
- **Single source** — source, universe, datasets, freshness, shard and
  concurrency parameters, run now.
- **Primary plus gap-fill** — primary source, gap-fill source dropdown,
  universe, datasets, run now.
- **Runs and provenance** — completeness, missing symbols, per-source
  contribution, as-of times, freshness verdicts, errors.

Every dropdown is generated from the definition and catalogue. Adding a
source, dataset, or universe changes the interface by regeneration, not by
interface code.

## 9. Capability utilization

Every platform capability is leveraged by contract, or explicitly not
consumed with the boundary stated:

| Capability | Utilization in SupraTap |
|---|---|
| SupraFlo | Executes every acquisition and hydration job; execution modes, sharding, checkpointing, retry |
| SupraTik | Owns all schedules; manual and scheduled runs invoke the same operation |
| SupraVia | The one gateway; generated API and MCP operations, middleware validation, tenant, audit, limits |
| SupraBrk | Admission control per source operation: thresholds, half-open probes, labelled stored-copy fallback |
| SupraSet | Owns configuration values and the one resolution path for every declared parameter |
| SupraReg | Owns identity and catalogue for sources, datasets, universes, operations |
| SupraOps | Generation pipeline, quality gates, census, generated tests and reports |
| SupraKit | Generated scaffolds and kits consumed where the definition requires them |
| SupraExp | Experience shell presenting the generated manual interface |
| SupraQue | Publishes ingest and change signals; decouples acquisition from consumers |
| SupraPub | Delivers run-outcome notifications to people; SupraTap delivers nothing itself |
| SupraDoc | Renders data-quality and provenance reports from stored artifacts |
| SupraSrv | Serves derived retrieval over stored copies where a serving surface is required |
| SupraExe | Broker execution boundary; account and order concerns never enter ingestion |
| SupraRes | Primary consumer: research and screening over stored and merged artifacts |
| SupraCap | Consumes data for capital and allocation decisions; no logic shared |
| SupraSim | Evaluates strategies over stored copies; point-in-time integrity is the contract |
| SupraBox | Sandboxed evaluation of new source adapters before registration |
| SupraKno | Searchable institutional record; stored copies remain data, not memory |
| SupraLin | Walks lineage from consumer result back to run, artifact, and source values |
| SupraRec | Ledger record per run: parameters, counts, verdicts, provenance root |
| SupraWho | Validated execution identity for account-bound source access |
| SupraSec | Credentials by reference, authorization, secrets, policy enforcement |
| SupraPre | Pre-execution refusal and spend or rate kill-switches before source calls |
| SupraAud | Audit verdicts over merged artifacts and completeness claims |
| SupraIVV | Independent verification: generated contract proof and conformance evidence |
| SupraPri | Privacy rights over any personal data in stored copies: export, erasure, retention |
| SupraObs | Service levels per source, dataset, universe: freshness, latency, completeness, gap-fill rate, error budget |
| SupraPay | Paid-run gating and charging where acquisition is a paid product input |
| SupraRev | Revenue reporting inputs where data products are sold |
| SupraSub | Subscription entitlements governing which datasets a tenant may acquire |
| SupraSoc | Referral and social surfaces consume published outcomes only; no direct data path |
| SupraMkt | Marketplace presentation of data products through generated surfaces only |
| SupraSku | Listing catalogue entries for data products, generated from the definition |
| SupraSyn | Synthesis of new adapter or strategy code under the same definition and gates |
| SupraRSI | Agentic management of the capability through generated operations; deterministic core unchanged |

## 10. Data design

- Canonical structured records in the relational store; raw and large
  artifacts in object storage; queues decouple ingest from consumption.
- Third normal form minimum for canonical records; one owner per table;
  access only through generated operations.
- Derived projections (search, vector) are rebuildable views over stored
  copies, never the home of the data.
- Retention, erasure, and export follow the privacy capability's contracts;
  provenance survives as long as the artifact it describes.

## 11. Quality attributes

- **Correctness:** source identity verified, completeness accounted,
  provenance complete, invalid combinations refused by name.
- **Freshness:** declared budgets measured per run; stale data labelled,
  never presented as live.
- **Resilience:** breaker admission per source, checkpointed shards,
  idempotent retries, labelled stored-copy fallback.
- **Performance:** shard size and parallelism tuned by configuration;
  gap-fill calls only for missing symbols and fields.
- **Cost control:** source calls measured per run; spend refusal through
  the pre-execution capability; quotas as parameters.
- **Evolvability:** new source, dataset, or universe by definition change
  and regeneration; meaningful module names and boundaries; no numbered or
  mechanical file splits.
- **Assurance:** generated contract tests, independent verification,
  audit verdicts, live end-to-end proof. Merged is not live.

## 12. Document index

| Document | Purpose |
|---|---|
| [Capability](../../supra/supratap.md) | Business purpose, ownership, model, and measures |
| [Operating way](../../supra/supraways/supratap-supraway.md) | Day-to-day operating discipline |
| [Improvement plan](../../plans/supratap-plan.md) | Implementation sequence and evidence |
| [Enterprise architecture](../enterprise/ADD.md) | Governing architecture |
| [Documentation standard](../standards/documentation-standard.md) | Interim documentation authority |
| [Master document index](../../index.md) | One listing place for platform documents |

## Change log

| Version | Date | Change |
|---|---|---|
| 1.1.0 | 2026-12-31 | Added protocol-only cross-hub communication, independent hub deployment, and platform context as validated claims. |
| 1.0.0 | 2026-12-31 | Initial separated capability, solution, operating way, and plan documents. |

## Capability leverage design: protocol-only consumption

SupraTap consumes other capabilities only through generated
API/MCP operations invoked by generated name through the one
gateway, published events, or persisted artifacts. The design has
three parts in the capability home: validated claims
(`ports/validatedClaims.ts`, versioned, fail-closed, credential
reference only, never a secret or a shared context object), the
one gateway operation client port
(`ports/gatewayOperationClient.ts` with the HTTP adapter in
`adapters/gatewayOperationHttpClient.ts`), and the leverage
execution contract (`core/capabilityLeverage.ts` with hook ports
in `core/leverageHooks.ts`). Execution order per call is fixed:
validate claims, pre-execution refusal, breaker admission,
gateway invoke, then SLI, ledger, event, and audit hooks over the
settled outcome. A refusal at any gate invokes nothing downstream
and refuses by name; unbound hooks are named in the outcome.

Operation identity truth is the SupraReg generated catalogue.
SupraTap keeps no registry or catalogue of its own: the consumed
operation refs in code are client bindings only, and the generated
mirrored contract test pins every generated ref against the
catalogue (API name, MCP name, path, method). Served surfaces that
predate generated naming are recorded verbatim with
`generated: false` and are not generated conformance until their
owning definitions generate canonical names.

### Leverage disposition (one row per capability)

| Capability | Disposition | Contract |
| --- | --- | --- |
| SupraSet | consumed-operation | `set_get_setting` / `set_get_research_config` served operations, recorded verbatim, `generated: false`; configuration resolved by operation, never an imported resolver |
| SupraReg | consumed-operation | generated operation catalogue identity carried on every operation ref; no private registry |
| SupraFlo | consumed-operation | `api_flo_run_feed_job` / `api_flo_get_feed_job_status` generated operations |
| SupraTik | consumed-operation | `api_tik_schedule_create` / `api_tik_schedule_list` generated operations; manual and scheduled runs invoke the same acquisition operation |
| SupraVia | consumed-operation | the one gateway transport for every operation call; middleware validates claims, limits, and audit once |
| SupraSec | consumed-operation | `api_sec_get_governed_halt` served operation, recorded verbatim, `generated: false` until catalogue generation includes it; authorization and credential references revalidated at point of use, secrets never in claims |
| SupraLin | consumed-operation | `lin_record_audit_event` served operation, recorded verbatim, `generated: false`, for lineage and audit records |
| SupraBrk | hook-port | breaker admission per source operation; home not on main yet, hook bound by the host when it lands, never duplicated here |
| SupraObs | hook-port | SLI recording per source, dataset, and universe; home not on main yet, hook bound by the host when it lands |
| SupraQue | hook-port | ingest event publication; no generated queue operation on main yet |
| SupraRec | hook-port | one run-ledger record per run; no generated ledger operation on main yet |
| SupraPre | hook-port | pre-execution refusal for spend and rate before source calls; no generated operation on main yet |
| SupraAud | hook-port | audit verdicts over merged artifacts and completeness claims |
| SupraIVV | hook-port | generated contract tests plus audit-verdict conformance evidence; independent proof, not a runtime dependency |
| SupraWho | not-consumed-boundary | identity arrives as validated claims from the entry boundary; no identity operation per run |
| SupraExp | not-consumed-boundary | experience shell presents the generated interface and reads artifacts; no data path back into ingestion |
| SupraOps | not-consumed-boundary | generation pipeline, quality gates, and census at build time; not a runtime call |

Hook binding is host composition: each hook port is bound when
its owning capability lands the operation, with the owning lane
named in the plan. Until then the hook is unbound and named in
every outcome, which is the honest state, not a silent pass.
