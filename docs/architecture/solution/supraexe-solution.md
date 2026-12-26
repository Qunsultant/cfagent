# SupraExe design

Capability: SupraExe (`docs/supra/supraexe.md`). Ways: `docs/supra/supraways/supraexe-supraway.md`.

## DO-exit D1 adapters (#7530)

Slice: the SupraExe share of the 23-adapter DO-exit build (#7530, census `docs/architecture/domains/data/do-adapter-census-7530.md`), all adapters in one PR per owner directive 2026-12-16.

Files: `src/supra/supraexe/adapters/d1LadderStateAdapter.ts`, exported from `src/supra/supraexe/adapters/index.ts`.

Design: each adapter is the D1 twin of its DO SQLite predecessor, same port shape made async, portable ANSI/ISO SQL (`ON CONFLICT` upserts, `CURRENT_TIMESTAMP`), no runtime DDL or ensure-hooks, dialect confined to the adapter seam so the store can move to Postgres without application-code change. Tables keep their current names (rename is a later per-domain pass); no historical rows migrate — history restarts in D1, canonical seed data reseeds idempotently (S7).

Strangler plan: adapters land first (this slice), consumers async-ify onto them next, then #7531 deprecates/archives the DO adapters and #7533 pins zero DO data/logic. Until consumers move, this is landed-but-not-consumed and must not be reported as a completed migration.

## Trading doors extraction

Trading family moved from Orchestrator meshDoors to
`src/supra/supraexe/doors/tradingDoor.ts` verbatim, exposed as
eight Declared Doors (`tradingMcpTools.ts`, schemas in core;
framework imported via `@supra/via/doors`, #8421).
Command classes deleted; catalog and /mcp/v2 dispatch direct.

Approval ticket (#8388): ninth trading Declared Door, mcp:trade,
HITL approval, sync; proposerDid derived server-side.
## DO exit batch (#8470)

SupraExe trading doors are Worker-direct over D1 drafts/audit
(mas_trades/mas_events) with TradingTradeWorkflow approval via the
binding seam. Bound DO census 4 -> 3; non-equivalence (SDK origin
stamping, in-flight sendEvent, CAS window) tracked in #8472.

SupraPub conformance (#8446): approval ticket executor import repointed to SupraPub slack dispatch entry; no SupraExe behavior change, gateway definitions per #8523.

SupraExe Declared Doors migrated onto the one operation definition (#8578 slice 1): schema/permission/named service in `defineDoor`, names/scopes/HITL/execution unchanged.

## Tastytrade execution home (issue 8042)

Owner ruling: data in SupraTap, execution in SupraExe.
`src/supra/supraexe/adapters/brokers/tastytrade/platform.ts`
(`TastytradeTradingPlatform`) composes the SupraTap data platform and
adds the write path only: order preview (dry-run), human-approved
execution, placement, and cancel. Human approval before any trade.
## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 1 file(s) under `src/supra/supraexe/`
(seeds/index.ts). Seed definitions live in `src/supra/supraexe/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

Gateway #8769: operations defined once with `defineOperation`, API+MCP through the one Hono middleware gateway (`registerApiOperations`/`registerMcpOperations`); baseline `docs/architecture/standards/suprahub-development-process.md`.
