# SupraTap — the data ingestion capability

**Status:** Capability document, 2026-12-01. Issue: #7033.
**Capability map:** [`supralab.md`](supralab.md). **Execution account:**
[`supraflo.md`](supraflo.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraTap is the one data door. It owns market-data ingestion and
normalization: provider adapters, broker adapters, feeds, universes/index
lists, and feature inputs, in batch, micro-batch (a batch of one), and
real-time modes. It holds stored copies — the platform's local copy of what
a source said. Consumers read through SupraTap's doors in the mode they
choose; a consumer never fetches a source directly.

SupraTap does not evaluate strategies. It provides the data that screens,
research, and evaluation consume.

## Ownership (owner decision 2026-12-22)

| Owns | Does not own |
|---|---|
| Provider adapters, broker adapters, batch/micro-batch/real-time data, normalization, stored copies, data doors | Research, sizing, risk refusal, order placement |

Consumption flow: [`../architecture/enterprise/capability-flow.md`](../architecture/enterprise/capability-flow.md). Provider/broker homes and data modes: [`../architecture/solution/supratap-solution.md`](../architecture/solution/supratap-solution.md).

## 1. Ingestion contract

1. **One source, one adapter, one home.** Providers live only in
   `adapters/providers/`; brokers live only in `adapters/brokers/`. Each
   source is reached through its adapter, which normalizes to the platform's
   shape. A surface must not carry a private source client.
2. **Three modes, one door.** Batch serves stored copies; micro-batch (a
   batch of one) refreshes near-real-time through SupraTap; real-time serves
   live data through SupraTap. Ingestion persists stored copies (the
   feed-dataset store) in every mode.
3. **Universes are data, not queries.** Index lists and universes are stored
   artifacts (one per index and snapshot date), refreshed by the feed job's
   universe-hydration step.
4. **Derived projections are rebuildable.** AI Search and Vectorize views are
   derived projections over the stored copy, never the home of the data.

## 2. Ingestion on main

Providers, brokers, feeds, and universes are live through SupraTap adapters;
canonical structured records live in D1; raw and larger artifacts live in R2;
Queues decouple ingest; AI Search/Vectorize serve only as derived
projections. The point-in-time feature store is incomplete.

## 3. Boundaries

- **SupraTap vs SupraRes:** SupraTap provides data and universes in batch,
  micro-batch, and real-time modes. SupraRes screens and researches over
  them, mostly batch, real-time on demand. A screen never fetches a source
  directly and carries no provider/broker adapters.
- **SupraTap vs SupraSim:** SupraTap does not evaluate strategies.
  Evaluation is SupraSim's, over SupraTap's stored copies.
- **SupraTap vs SupraKno:** SupraTap holds the stored copies of provider
  and broker data. SupraKno holds the searchable institutional record. A stored copy is
  data; the searchable record is memory.
- **SupraTap vs SupraFlo:** Feed pulls run as SupraFlo jobs (parameterized
  feed jobs, R2 by default). SupraTap owns the provider shape; SupraFlo owns
  the run.

## 4. Landed vs open

**Landed on main:**

- Providers, feeds, and universes live; feed jobs run on workflow residency.

**Open:**

- Point-in-time feature store incomplete (supralab.md §4). The gap is a
  stated boundary, not a tracked issue in this record.

## Platform qualities, products, and features

This capability is independently configurable through SupraSet and independently
deployable as a platform in a multi-Worker environment by boundary: its products,
features, configuration, records, and deployment seams are named here so it can be
configured, deployed, scaled, secured, reused, and maintained without duplicating
another capability's implementation. Current deployment state remains as stated in
the landed-vs-open section above.

**Complete enumeration scope:** every product surface in this capability's contract
on main is listed below. Finite code/registry lists are enumerated in full. Registry
data rows remain single-sourced in their code/config reader and are enumerated by
that reader's validation, not copied into this document as a second list.

| Product | Complete features | Evidence |
|---|---|---|
| Provider and broker adapters | One adapter per source, one home each; batch/micro-batch/real-time; normalized platform shape | SupraTap adapters, supralab.md §3 |
| Feed dataset store | Stored copies for batch reads; micro-batch/real-time through the SupraTap door | Canonical records; raw/larger artifacts |
| Universes/index lists | Stored artifacts per (index, snapshotDate); feed-job hydration | `mas_index_lists`, supralab.md §3 |
| Decoupled ingest | Queues decouple ingest from consumption | Queues, supralab.md §3 |

**Qualities:** loosely coupled through named ports/doors/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.

## ORM-core family D1 adapters (issue 7980, Orchestrator extraction PR3)

The mini-ORM families CDO's adapter program (issue 7530) explicitly
excludes — `mas_memory`, `mas_watchlists`, `mas_transactions`,
`mas_promotions`, `mas_options_chain_cache`, `webhook_replay_nonces`,
and the `mas_events` reader — now have D1 adapters behind async ports
(`AsyncMemoryPort`, `AsyncWatchlistPort`, `AsyncTransactionLedgerPort`,
`AsyncPromotionsPort`, `AsyncOptionsChainCachePort`,
`AsyncWebhookReplayPort`, `AsyncEventLogReaderPort`), composed
fail-closed from `AGENT_DB` by `createOrmFamilyPorts`
(`src/data/createOrmFamilyPorts.ts`): unbound binding throws, never a
DO or in-memory fallback. One generic async D1 repository engine
(`src/data/d1RepositoryAdapter.ts`, generalized from the trades D1
adapter) implements the full repository vocabulary with D-E
verification rules for every family; column maps derive from the
drizzle schema, the single source of truth. Runs/aliases and
screening-activity adapters are CDO's in-flight build (PR 7839) and
are not duplicated here. Consumer cutover (async-ifying sync
consumers, deleting the `createOrmPorts(sql)`/`getOrm()` DO
compositions, archiving DO adapters after zero consumers) sequences
after PR 7904/7978 and PR 7839 merge, because partial per-path wiring
would create dual DO+D1 residency. Design:
`docs/architecture/solution/supratap-solution.md`. Conformance:
`tests/orm_family_d1_7980.test.ts` (family census derived from the
composition root, not a hand count).

- #8032: iShares holdings CSV adapter (Russell universes) lives in `src/supra/supratap/adapters/providers/ishares/holdingsCsvFetcher.ts`, exported via the `@supra/tap` barrel; standard structure core/ports/adapters/doors/seeds + index.ts complete; non-standard `feed/` and `config/` fold-in remains #7553 programme work.
**DO-exit D1 adapters (#7530):** `src/supra/supratap/adapters/d1EnrichmentAdapter.ts` landed in the capability home as portable ANSI SQL D1 adapters (no runtime DDL, no SQLite-specific SQL; census `docs/architecture/domains/data/do-adapter-census-7530.md`). Consumers move off the DO adapters in the consumer async-ification slice; until then these adapters are landed-but-not-yet-consumed, not a completed migration.

## Index-list refresh job (#8045)

One parameterized deterministic job: Template Method skeleton in
`src/supra/supratap/core/indexListJob.ts` (select indices → fetch →
floor-validate → snapshot → store → named failures; partial
completes, all-failed throws), Strategy port in
`ports/indexListStrategy.ts`, provider adapters in
`adapters/providers/{wikipedia,nasdaq}/` moved as-is (iShares
holdings adapter moves under PR #8040), Factory resolving the seed
`adapterKind`. Parameters live in seed definitions
(`seeds/feedJobs.ts` universe rows: indices, adapterKind,
freshnessDays; seeded to D1). The door is one Zod definition in
`doors/indexListDoors.ts` generating `api_tap_index_list_refresh`
and `mcp_tap_index_list_refresh` (identical remainder); execution
on SupraFlo via the existing feed universe jobs. No command layer.
- #8547 (owner ruling 2026-12-24, providers enabled all the time): configured providers with credentials/public endpoints and an existing adapter (alpaca, etrade, yahoo, nasdaq; ishares/wikipedia rows) seed `lifecycleState: "enabled"` + `enabled: true`, so a fresh DB resolves through the registry gate with no manual lifecycle act; descriptor-only public/tastytrade/ibkr stay `registered` + disabled. Existing DB rows untouched (insert-missing-only seeding).
- #8059 seed rows predate the 2026-12-22 decision: the provider seed list
  still carries broker names and broker rows still sit in SupraExe seeds.
  Correcting the seed lists to the one-home model is code work, named here
  so the current state is not mistaken for the decision.
## Providers vs brokers (owner decision 2026-12-22, supersedes #8055)

Providers only in `adapters/providers/` (Yahoo, Nasdaq, iShares,
Wikipedia — public feeds). Brokers only in `adapters/brokers/` (Alpaca,
E*TRADE, Tastytrade, IBKR, Public — data through a brokerage account). No
broker under providers, no provider under brokers, and no provider/broker
adapters in SupraRes or SupraExe. SupraRes consumes SupraTap batch,
micro-batch, and real-time; SupraExe consumes SupraTap real-time.
Credentials are SupraSec references only; identity and selected account
are SupraWho; catalogue metadata is SupraReg. Homes and modes are defined
in `docs/architecture/solution/supratap-solution.md`.
## Alpaca adapter home (issue 8043, corrected 2026-12-22)

Alpaca is a broker. Its data reads (options contracts/snapshots/chains,
OCC symbol codec) live in
`src/supra/supratap/adapters/brokers/alpaca/`, moved as-is from
`src/trading/alpaca/` (archived mirrored), consumed barrel-only via the
server-only `@supra/tap/brokers/alpaca` alias, registered against seed
adapterKind `alpaca-market-data` precedence 1. Orders, lifecycle, and
fills are SupraExe; credential references stay SupraSec. The Alpaca class
inside `src/services/marketDataResearch.ts` remains a named #7553 remainder.
Adapter homes (#8046, #7553): Nasdaq listings and Yahoo data-mode live
in `adapters/providers/{nasdaq,yahoo}/`; Public is a broker, so its data
reads live in `adapters/brokers/public/` (one home per source, brokers
never under providers),
moved as-is from services/config; `providerStrategies.ts` resolves the
seed adapterKind (public precedence 3, yahoo-finance 4,
nasdaq-listings 5) to its strategy home. Consumers import via
`@supra/tap` only. Remainder named: Yahoo fetch halves in
marketDataResearch/dataProviders adapters and Public trading
(`publicTrading.ts`, trading boundary) stay #7553 slices.

## #8128 6c-1 identity gate home (2026-12-23)

Feed job commands import the mesh door identity gate
(`requireActingLogin`/`MeshDoorError`) from its SupraVia core home
(`@supra/via/door-identity`) instead of the Orchestrator folder.
Import repoint only: no provider, tool, schema, auth, or behaviour
change; SupraTap remains the one data door.

SupraFlo slice 5 (#7948): feed job command imports of the pipeline/dispatch modules now resolve under `src/supra/supraflo/{core,doors}/` (capability home; formerly `src/agents/`/`src/services/`). Import path only — SupraTap semantics unchanged.

SupraFlo slice 8 (#7948): feed pipeline imports of the engine/steps modules now resolve under `src/supra/supraflo/core/` (capability home; formerly `src/services/`). Import path only — SupraTap semantics unchanged.

Import-path note (#7948 final slice): SupraFlo modules consumed here now live in `src/supra/supraflo/{core,ports,adapters,doors,seeds}/`; no behavior change.

## E*TRADE broker data home (issue 8044)

The E*TRADE data strategy — quotes, batch quotes, option chains, expiry
dates, verify — lives in `src/supra/supratap/adapters/brokers/etrade/`
(`etradeDataProvider.ts`, `quoteConfig.ts`, `quoteTrace.ts`, `types.ts`),
consumed barrel-only via `@supra/tap`. E*TRADE is a broker source, never a
provider: `adapters/providers/` holds only Yahoo/Nasdaq/iShares/Wikipedia.
Seed identity unchanged: adapterKind `etrade-service`, precedence 2.
Data reads only; broker/orders remainder (`src/services/etrade.ts`,
`etradeBroker*.ts`) is SupraExe-bound, OAuth/session/credentials are
SupraSec/SupraWho-bound — references, never values. Deterministic only;
nothing for agents or Durable Objects.

## Tastytrade broker home, IBKR config, provider ports (issue 8042)

Tastytrade lives in `src/supra/supratap/adapters/brokers/tastytrade/`
(`binding.ts` paper/live + base-URL selection, `platform.ts` moved
whole-file as-is, imports only) — a broker, never a provider; the
providers folder is a codeless placeholder, archived mirrored.
Credential storage, OAuth session, and account verification split
method-by-method from the mixed credentials file into SupraSec
identity (`src/supra/suprasec/core/identity/tastytradeOAuth.ts`),
beside the existing broker OAuth homes; no secret lives in SupraTap.
Tastytrade/IBKR externalized config defaults live in
`src/supra/supratap/seeds/` (`tastytradeConfig.ts`, `ibkrConfig.ts`);
the provider-config/capture port contracts live in
`src/supra/supratap/ports/` and their D1/inMemory adapters plus
composition roots in `src/supra/supratap/adapters/` — the one
provider port home. Legacy paths are delegate-only re-exports;
importer repoint and shim archive are Qunsultant/cfagent#8050.
IBKR OAuth stays in SupraSec. Deterministic only; nothing for
agents or Durable Objects. Census:
`tests/supra/supratap/component/provider-homes.generated.contract.small.i2.test.ts` (derived from the
adapter/seed/port trees, not a hand pin).

## Tastytrade data/execution split (issue 8042)

Owner ruling: data in SupraTap, execution in SupraExe. The SupraTap
Tastytrade platform is data-only (`TastytradeDataPlatform`:
status/accounts/positions/quotes/order history); order preview
(dry-run), execution, placement, and cancel live in
`src/supra/supraexe/adapters/brokers/tastytrade/platform.ts`, composing
the data platform. No execution export remains in SupraTap.
## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 16 file(s) under `src/supra/supratap/`
(adapters/brokers, adapters/d1ProviderCaptureAdapter.ts, adapters/d1ProviderConfigAdapter.ts, adapters/inMemoryProviderCaptureAdapter.ts, adapters/inMemoryProviderConfigAdapter.ts, client.ts, feed/catalog, feed/pipeline). Seed definitions live in `src/supra/supratap/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.


## Capability leverage: protocol-only consumption (slice D)

SupraTap consumes every other capability by contract, never by
import. Cross-hub communication is generated API/MCP operations
through the one gateway (SupraVia), published events, or persisted
artifacts. Platform context travels as validated claims
(`src/supra/supratap/ports/validatedClaims.ts`): tenant, principal,
persona, acting login, delegation, service, policy version,
session, environment, broker selection (identity, live/paper mode,
asset/account type, account reference), data-provider selection,
and a SupraSec credential *reference* — never a secret, never a
shared in-process context object. Run identifiers are operation
parameters and run records, not claims.

The leverage contract in code is
`src/supra/supratap/core/capabilityLeverage.ts`: typed clients
over the one
gateway operation client port
(`ports/gatewayOperationClient.ts`, HTTP adapter in
`adapters/gatewayOperationHttpClient.ts`). Consumed generated
operations on main: SupraFlo `api_flo_run_feed_job` /
`api_flo_get_feed_job_status`, SupraTik `api_tik_schedule_create` /
`api_tik_schedule_list`, SupraSec `api_sec_get_governed_halt` served verbatim (`generated: false`, not yet in the generated catalogue);
SupraSet and SupraLin are consumed through their served
`set_*`/`lin_*` operation surfaces, recorded verbatim until their
definitions generate canonical names. SupraReg identity rides on
every operation reference; SupraTap keeps no private registry.
The per-capability disposition — consumed operation, hook port,
or not-consumed boundary — is stated once in the solution
document's leverage disposition table.

Hook ports bound by the host as owning operations land:
SupraBrk breaker admission per source operation and SupraObs SLI
recording per source/dataset/universe (both homes are in draft
#9171, not on main — leveraged by hook, never duplicated),
SupraQue ingest events, SupraRec/SupraLin run ledger, SupraPre
pre-execution refusal, and SupraAud/SupraIVV verdicts. Unbound
hooks are named in every outcome, never silently assumed.
SupraWho is not called per run (identity arrives as claims);
SupraExp presents the generated interface over artifacts;
SupraOps is the build-time generation and quality pipeline.
Execution order per call: validate claims, pre-execution check,
breaker admission, gateway invoke, then SLI, ledger, event, and
audit hooks over the settled outcome.
