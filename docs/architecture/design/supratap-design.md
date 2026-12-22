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

Slice: the SupraTap share of the 23-adapter DO-exit build (#7530, census `docs/architecture/data/do-adapter-census-7530.md`), all adapters in one PR per owner directive 2026-12-16.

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
- #8059 design note: provider and broker are separate seed lists in separate capability homes; every provider/broker folder has exactly one row (pin `tests/provider_broker_seed_rows_8059.test.ts`); widening `DataProviderId`/D1 seeding for descriptor rows is its own slice, no behavior change here.
## Provider/broker structure (#8055)

`adapters/providers/` (data, read-only) and `adapters/brokers/`
(account/execution distinction) in SupraTap and SupraRes; SupraExe
`adapters/brokers/` is the execution home. Structure/README/pin
only in #8055; code move-ins are their own slices (#8040, #8053,
#8054, in-flight alpaca/yahoo). ADR deprecations folder had not
landed on main at this slice — cross-link when the ADR slice lands,
do not duplicate.
## Alpaca provider adapter (issue 8043)

Strategy behind the SupraTap port: `optionsData.ts` + `occSymbol.ts`
moved whole/as-is into `adapters/providers/alpaca/`; only import paths
changed. Server-only alias `@supra/tap/providers/alpaca` (root barrel is
client-safe and optionsData imports feed knobs from it — root re-export
would cycle). Boundary: data reads only; execution and credentials are
not SupraTap.
## Provider strategy registry (#8046)

Seed row is the parameter: `adapterKind` + precedence from
`seeds/providers.ts` resolve through
`adapters/providers/providerStrategies.ts` to one strategy home per
provider (Template Method job + Strategy fetch/parse + Adapter wire
shape + Factory from seed). Nasdaq/Public/Yahoo modules moved whole,
behavior unchanged; old locations archived mirrored with ledger.
