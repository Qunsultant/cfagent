# SupraTap — Solution and Design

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
(`docs/architecture/enterprise/ADD.md`): one authority per concern, data
architecture and placement rules, the capability-to-runtime crosswalk, the
fifteen-factor profile, and the SOLID, GRASP, and GoF application standard.
It conforms to the platform standards for capability definition, generation,
data, identity and security, observability, quality assurance, naming,
organization layout, documentation, performance, privacy, and operations.

## 2. One definition, generated surfaces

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

## 3. The one acquisition job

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

## 4. Sources and adapters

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

## 5. Configuration: one declaration, one resolution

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

## 6. Execution and scheduling

- Jobs execute on the workflow capability under its execution-mode axes:
  concurrency, pacing, delivery, shape, and durability, overridable per
  definition, per stage, and per run within declared bounds.
- Manual execution and scheduled execution invoke the identical generated
  operation with the same parameters. The manual interface contains no
  scheduling controls; the scheduling capability contains no acquisition
  logic.
- Retry, timeout, checkpointing, and parallel caps are externalized policy
  parameters with declared bounds; invalid values refuse by name.

## 7. Generated manual interface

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

## 8. Capability utilization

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

## 9. Data design

- Canonical structured records in the relational store; raw and large
  artifacts in object storage; queues decouple ingest from consumption.
- Third normal form minimum for canonical records; one owner per table;
  access only through generated operations.
- Derived projections (search, vector) are rebuildable views over stored
  copies, never the home of the data.
- Retention, erasure, and export follow the privacy capability's contracts;
  provenance survives as long as the artifact it describes.

## 10. Quality attributes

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
