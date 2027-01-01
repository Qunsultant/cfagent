# SupraTap design — data-layer adapter families

## ORM-core families off DO (issue 7980, Orchestrator extraction PR3, parent 7456)

Problem: the mini-ORM families (memory, watchlists, transactions,
promotions, options-chain cache, webhook replay, events) had Drizzle
D1 tables but no D1 adapter and no async port; their only adapters
were DO-SQLite behind sync `RepositoryPort`, composed by
`createOrmPorts(sql)` and `DatabaseORM` (`getOrm()`), ensured by
`ensureOrchestratorTables`. Sync ports cannot be implemented over
async-only D1, so consumer cutover was blocked on adapter build.
CDO's adapter program (issue 7530, PR 7839) covers run-registry and
screening-activity and explicitly excludes `doSqliteOrmAdapters.ts`;
this design covers exactly that excluded set, no duplication.

Design: one generic async D1 repository engine
(`src/data/d1RepositoryAdapter.ts`) generalizing `D1TradeAdapter`
(issue 7221): Drizzle query builder over the family's drizzle table,
RepositoryPort where/order vocabulary (equality, comparison
operators, case-insensitive LIKE via `lower(col) like`, `$or`),
D-E rules (create insert-or-throw; update re-read + verify; delete
truthful; bulk update/delete refuse empty predicates and return
verified counts; createOrIgnore first-write-wins; createOrReplace
full replace). Column maps derive from `getTableColumns` on the
drizzle table — schema stays single source, no hand list. Families
bind thin adapters (`d1MemoryAdapter.ts`, `d1WatchlistAdapter.ts`,
`d1TransactionLedgerAdapter.ts`, `d1PromotionsAdapter.ts`,
`d1OptionsChainCacheAdapter.ts`, `d1WebhookReplayAdapter.ts`,
`d1EventLogReaderAdapter.ts`) and async ports mirroring their sync
vocabulary, including family operations (memory recall/retention,
transaction tenant scope + status transitions with no added status
guard, promotions active-check snapshot, events retention selector +
chain window). Events is reader-only by composition: the engine is
held privately, only reader methods exposed, so no unchained writer
can bypass the tamper-evidence chain. Composition
(`createOrmFamilyPorts.ts`) is fail-closed: unbound `AGENT_DB`
throws; no DO fallback, no in-memory fallback, no lever, no runtime
DDL (D1 DDL is pre-deploy), no migration, no row copy.

Sequencing: adapter build (this slice) → consumer cutover after
PR 7904/7978 (owns orchestrator/tableSchema/ormFacade/handler files)
and PR 7839 merge. Partial per-path consumer wiring before then
would be dual DO+D1 residency, ruled out 2026-12-17. Cutover deletes
the DO compositions family-by-family and archives DO adapters per
gitops section 22 after zero consumers are proven both ways.

Verification: `tests/orm_family_d1_7980.test.ts` — conformance per
family against a real SQLite D1 stand-in; the family census is
derived from the composition root (distinct-table invariant), not a
hand-maintained count or list.

- #8032 design note: holdings fetcher is a deterministic provider adapter (no agent, no Durable Object); config (template/products/user-agent/floors) resolves through feed-job config; failures named, empty/partial lists refused.
# SupraTap design

Capability: SupraTap (`docs/supra/supratap.md`). Ways: `docs/supra/supraways/supratap-supraway.md`.

## DO-exit D1 adapters (#7530)

Slice: the SupraTap share of the 23-adapter DO-exit build (#7530, census `docs/architecture/domains/data/do-adapter-census-7530.md`), all adapters in one PR per owner directive 2026-12-16.

Files: `src/supra/supratap/adapters/d1EnrichmentAdapter.ts`, exported from `src/supra/supratap/adapters/index.ts`.

Design: each adapter is the D1 twin of its DO SQLite predecessor, same port shape made async, portable ANSI/ISO SQL (`ON CONFLICT` upserts, `CURRENT_TIMESTAMP`), no runtime DDL or ensure-hooks, dialect confined to the adapter seam so the store can move to Postgres without application-code change. Tables keep their current names (rename is a later per-domain pass); no historical rows migrate — history restarts in D1, canonical seed data reseeds idempotently (S7).

Strangler plan: adapters land first (this slice), consumers async-ify onto them next, then #7531 deprecates/archives the DO adapters and #7533 pins zero DO data/logic. Until consumers move, this is landed-but-not-consumed and must not be reported as a completed migration.

## Index-list job design (#8045)

GoF shape, no ceremony: Template Method (core skeleton), Strategy
(provider fetch behind one port), Adapter (Wikipedia HTML, Nasdaq
listings, iShares holdings under #8040), Factory (seed adapterKind
→ strategy, unknown/unbound refuse named), Composite (sector group
under sp500; russell3000 union leaf). Door: one Zod schema in
`doors/indexListDoors.ts` generates API + MCP surfaces; seed rows
are definitions/data only; SupraFlo executes. Retry/breaker/floor
stay where they already live (Nasdaq breaker, producer floor) — no
new decorator layer.
- #8547 seed enablement: configured + adapter providers seed enabled (lifecycle + flag) so fresh-DB registry resolution needs no manual lifecycle act (owner ruling 2026-12-24); descriptor-only rows stay registered + disabled; existing rows untouched by insert-missing-only seeding.
- #8059 design note, corrected 2026-12-22: provider and broker seed lists belong with their one SupraTap homes (`adapters/providers/`, `adapters/brokers/`) and SupraReg catalogue metadata; the current seed placement predates the decision and its correction is a code slice.
## Provider/broker homes and data modes (owner decision 2026-12-22)

SupraTap is the one data door. Every capability that needs data consumes
SupraTap; no capability carries its own provider or broker adapters.

### One home each, by source

| Home | Sources | Why |
|---|---|---|
| `src/supra/supratap/adapters/providers/` | Yahoo, Nasdaq, iShares, Wikipedia | Public data feeds; no brokerage account, credentials, or entitlements |
| `src/supra/supratap/adapters/brokers/` | Alpaca, E*TRADE, Tastytrade, IBKR, Public | Data through a brokerage account, with its credentials, entitlements, and rate limits |

No broker under providers. No provider under brokers. No provider/broker
adapters in SupraRes or SupraExe. SupraReg holds catalogue and selection
metadata only; SupraWho carries who and the selected account; SupraSec
holds permission decisions and credential references; SupraSet holds
configuration and the one platform context. None of them holds an adapter.

Current-state gaps against this decision, each a code slice: Alpaca data
code under `adapters/providers/alpaca/` (#8196) moves to
`adapters/brokers/alpaca/`; the SupraRes `adapters/providers/` and
`adapters/brokers/` folders (#8191) are removed; seed lists still naming
brokers as providers, and broker rows in SupraExe seeds, are corrected to
the one-home model. This document records the decision; it does not claim
those moves have happened.

### Three modes through the one door

| Mode | Meaning | Consumers |
|---|---|---|
| Batch | Scheduled bulk fetch into stored copies; reads serve the copy | SupraRes default; universes, history, reports |
| Micro-batch | A batch of one (or a small window): near-real-time refresh through SupraTap, persisted like batch | SupraRes on demand; quote/chain refresh |
| Real-time | Live streaming or live quote through SupraTap, persisted with provenance | SupraExe always; SupraRes on demand |

The consumer chooses the mode, never the adapter. A read never fetches a
source directly: batch reads serve stored copies, and micro-batch and
real-time reads fetch through SupraTap's door, which normalizes, records
provenance, and stores the copy. Freshness is named per mode; a stale
batch copy is never presented as real-time.

### Flow

```text
providers/ (public feeds) --+
                            +--> SupraTap one door --> batch --------> SupraRes
brokers/ (account data) ----+        |                 micro-batch --> SupraRes
                                     |                 real-time ---> SupraRes
                                     +---------------- real-time ---> SupraExe
SupraCap sizing --> SupraPre risk clearance --> human approval --> SupraExe order
```

SupraTik decides when work starts and SupraFlo executes the workflow;
SupraTap owns the source shape and the data. Research output never places
an order: SupraExe places orders for every asset type only after SupraCap
sizing, SupraPre clearance, and human approval, consuming SupraTap
real-time data for pricing and validation.
Strategy behind the SupraTap port: `optionsData.ts` + `occSymbol.ts`
moved whole/as-is into `adapters/providers/alpaca/`; only import paths
changed. Server-only alias `@supra/tap/providers/alpaca` (root barrel is
client-safe and optionsData imports feed knobs from it — root re-export
would cycle). Boundary: data reads only; execution and credentials are
not SupraTap.
## Adapter strategy registry (#8046)

Seed row is the parameter: `adapterKind` + precedence from
`seeds/providers.ts` resolve through
`adapters/providers/providerStrategies.ts` to one strategy home per
source (Template Method job + Strategy fetch/parse + Adapter wire
shape + Factory from seed). Nasdaq/Yahoo provider modules and the Public
broker module (`adapters/brokers/public/`, never providers/) moved whole,
behavior unchanged; old locations archived mirrored with ledger.

## E*TRADE broker slice (issue 8044)

Strategy pattern: the E*TRADE adapter is one broker-source strategy behind
the data-provider port, in `adapters/brokers/etrade/`; shared
provenance/outcome helpers live once in `adapters/adapterEnvelope.ts`
(shared by provider and broker adapters). Moved as-is from
`src/trading/dataProviders/adapters.ts` + `src/trading/etrade/` +
`src/services/etrade/types.ts`; imports/barrel only, behavior unchanged.
Remainder sub-issues name broker facade/handlers, OAuth/session, and
client/platform internals with full paths.

## Tastytrade/IBKR/provider-port move-in design (issue 8042)

Strategy/Adapter behind the provider ports: `adapterKind` seed rows
name the adapter; port contracts in `ports/`, D1/inMemory adapters
and composition roots in `adapters/`, externalized config defaults
in `seeds/`. The broker platform file moved whole/as-is into
`adapters/brokers/tastytrade/` (imports/barrel only); the mixed
credentials file split method-by-method — broker binding
(paper/live, base URL) stays with the broker home, credential
storage/OAuth/verify go to the existing SupraSec identity home
beside the other broker OAuth modules. Server-only adapter graph
exports from `ports/index.ts`/`adapters/index.ts`, never the
client-safe root barrel. Legacy `src/data`, `src/config`, and
`src/trading/tastytrade` paths are delegate-only until importers
repoint and shims archive (Qunsultant/cfagent#8050). One
implementation per source, proven by the derived census in
`tests/supra/supratap/component/provider-homes.generated.contract.small.i2.test.ts`.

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
