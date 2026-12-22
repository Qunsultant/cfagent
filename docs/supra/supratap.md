# SupraTap — the data ingestion capability

**Status:** Capability document, 2026-12-01. Issue: #7033.
**Capability map:** [`supralab.md`](supralab.md). **Execution account:**
[`supraflo.md`](supraflo.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraTap owns market-data ingestion and normalization: providers, feeds,
universes/index lists, and feature inputs. It holds provider data and its
stored copies — the platform's local copy of what a provider said. A read
serves from that copy; a read never fetches.

SupraTap does not evaluate strategies. It provides the data that screens,
research, and evaluation consume.

## 1. Ingestion contract

1. **One provider, one adapter.** Each provider is reached through its
   adapter; the adapter normalizes to the platform's shape. A surface must
   not carry a private provider client.
2. **A stored copy is the read path.** Ingestion persists the provider's data
   as the platform's local copy (the feed-dataset store). Reads serve from
   the copy; a read never fetches live.
3. **Universes are data, not queries.** Index lists and universes are stored
   artifacts (one per index and snapshot date), refreshed by the feed job's
   universe-hydration step.
4. **Derived projections are rebuildable.** AI Search and Vectorize views are
   derived projections over the stored copy, never the home of the data.

## 2. Ingestion on main

Providers, feeds, and universes are live. Provider adapters run in Workers;
canonical structured records live in D1; raw and larger artifacts live in R2;
Queues decouple ingest; AI Search/Vectorize serve only as derived
projections. The point-in-time feature store is incomplete.

## 3. Boundaries

- **SupraTap vs SupraRes:** SupraTap provides data and universes. SupraRes
  screens and researches over them. A screen never fetches its own data.
- **SupraTap vs SupraSim:** SupraTap does not evaluate strategies.
  Evaluation is SupraSim's, over SupraTap's stored copies.
- **SupraTap vs SupraKno:** SupraTap holds the stored copies of provider
  data. SupraKno holds the searchable institutional record. A stored copy is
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
| Provider adapters | One adapter per provider; normalized platform shape | Workers provider adapters, supralab.md §3 |
| Feed dataset store | Stored copies as the read path; reads never fetch | D1 canonical records; R2 raw/larger artifacts |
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
`docs/architecture/design/supratap-design.md`. Conformance:
`tests/orm_family_d1_7980.test.ts` (family census derived from the
composition root, not a hand count).

- #8032: iShares holdings CSV adapter (Russell universes) lives in `src/supra/supratap/adapters/providers/ishares/holdingsCsvFetcher.ts`, exported via the `@supra/tap` barrel; standard structure core/ports/adapters/doors/seeds + index.ts complete; non-standard `feed/` and `config/` fold-in remains #7553 programme work.
**DO-exit D1 adapters (#7530):** `src/supra/supratap/adapters/d1EnrichmentAdapter.ts` landed in the capability home as portable ANSI SQL D1 adapters (no runtime DDL, no SQLite-specific SQL; census `docs/architecture/data/do-adapter-census-7530.md`). Consumers move off the DO adapters in the consumer async-ification slice; until then these adapters are landed-but-not-yet-consumed, not a completed migration.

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
- #8059: provider seed list complete — nine rows in `src/supra/supratap/seeds/providers.ts` (`ALL_PROVIDER_SEEDS`); five selectable seeded to D1 unchanged, ishares/wikipedia configured index sources, tastytrade/ibkr registered descriptors. Broker rows are separate, in SupraExe seeds.
## Providers vs brokers (#8055, owner 2026-12-20)

Provider = supplies data, read-only (`adapters/providers/<name>/`).
Broker = holds account and executes (`adapters/brokers/<name>/`
distinction here; execution home SupraExe). Every broker is also a
provider, not vice versa; same company twice, never one file both.
Credentials SupraSec references only; identity SupraWho; catalogue
SupraReg. Pin: `tests/provider_broker_structure_pin_8055.test.ts`.
## Alpaca provider adapter home (issue 8043)

Alpaca data reads (options contracts/snapshots/chains, OCC symbol codec)
live in `src/supra/supratap/adapters/providers/alpaca/`, moved as-is from
`src/trading/alpaca/` (archived mirrored), consumed barrel-only via the
server-only `@supra/tap/providers/alpaca` alias, registered against seed
adapterKind `alpaca-market-data` precedence 1. Orders/fills/account stay
trading/SupraExe; credentials stay SupraSec. The Alpaca class inside
`src/services/marketDataResearch.ts` remains a named #7553 remainder.
Provider homes (#8046, #7553): Nasdaq listings, Public data reads, and
Yahoo data-mode live in `adapters/providers/{nasdaq,public,yahoo}/`,
moved as-is from services/config; `providerStrategies.ts` resolves the
seed adapterKind (public precedence 3, yahoo-finance 4,
nasdaq-listings 5) to its strategy home. Consumers import via
`@supra/tap` only. Remainder named: Yahoo fetch halves in
marketDataResearch/dataProviders adapters and Public trading
(`publicTrading.ts`, trading boundary) stay #7553 slices.
