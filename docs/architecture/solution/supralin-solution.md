# SupraLin design

Capability: SupraLin (`docs/supra/supralin.md`). Ways: `docs/supra/supraways/supralin-supraway.md`.

## DO-exit D1 adapters (#7530)

Slice: the SupraLin share of the 23-adapter DO-exit build (#7530, census `docs/architecture/domains/data/do-adapter-census-7530.md`), all adapters in one PR per owner directive 2026-12-16.

Files: `src/supra/supralin/adapters/d1AdaptationAuditAdapter.ts`, `src/supra/supralin/adapters/d1ComparisonLedgerAdapter.ts`, `src/supra/supralin/adapters/d1OutcomeTrackingAdapter.ts`, `src/supra/supralin/adapters/d1UsageEventAdapter.ts`, exported from `src/supra/supralin/adapters/index.ts`.

Design: each adapter is the D1 twin of its DO SQLite predecessor, same port shape made async, portable ANSI/ISO SQL (`ON CONFLICT` upserts, `CURRENT_TIMESTAMP`), no runtime DDL or ensure-hooks, dialect confined to the adapter seam so the store can move to Postgres without application-code change. Tables keep their current names (rename is a later per-domain pass); no historical rows migrate — history restarts in D1, canonical seed data reseeds idempotently (S7).

Strangler plan: adapters land first (this slice), consumers async-ify onto them next, then #7531 deprecates/archives the DO adapters and #7533 pins zero DO data/logic. Until consumers move, this is landed-but-not-consumed and must not be reported as a completed migration.

Research DO exit (#8468): consumption/import-path only for this capability — SupraRes executor successor, semantics unchanged.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 3 file(s) under `src/supra/supralin/`
(doorCatalogue.ts, index.ts, mcp/reconcileTools.ts). No seed home in this capability: definitions it consumes are seeded once from the owning capability's `seeds/` through the SupraReg seeding engine; this slice adds no second seeding place. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.
