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

## Provider move-in design (issue 8042)

Standard capability layout `core/ports/adapters/doors/seeds + index.ts`.
Provider variation is Strategy/Adapter behind the provider ports:
`adapterKind` seed rows name the adapter; ports are contracts,
adapters are D1/inMemory/provider implementations, seeds carry
externalized config defaults. Server-only adapter graph is exported
from `ports/index.ts`/`adapters/index.ts`, never the client-safe root
barrel. Legacy `src/data`, `src/config`, `src/trading/tastytrade`
paths delegate-only until importers repoint and shims archive
(sub-issue under 8042).
