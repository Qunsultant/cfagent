# SupraExe design

Capability: SupraExe (`docs/supra/supraexe.md`). Ways: `docs/supra/supraways/supraexe-supraway.md`.

## DO-exit D1 adapters (#7530)

Slice: the SupraExe share of the 23-adapter DO-exit build (#7530, census `docs/architecture/data/do-adapter-census-7530.md`), all adapters in one PR per owner directive 2026-12-16.

Files: `src/supra/supraexe/adapters/d1LadderStateAdapter.ts`, exported from `src/supra/supraexe/adapters/index.ts`.

Design: each adapter is the D1 twin of its DO SQLite predecessor, same port shape made async, portable ANSI/ISO SQL (`ON CONFLICT` upserts, `CURRENT_TIMESTAMP`), no runtime DDL or ensure-hooks, dialect confined to the adapter seam so the store can move to Postgres without application-code change. Tables keep their current names (rename is a later per-domain pass); no historical rows migrate — history restarts in D1, canonical seed data reseeds idempotently (S7).

Strangler plan: adapters land first (this slice), consumers async-ify onto them next, then #7531 deprecates/archives the DO adapters and #7533 pins zero DO data/logic. Until consumers move, this is landed-but-not-consumed and must not be reported as a completed migration.

## Trading doors extraction

Trading family moved from Orchestrator meshDoors to
`src/supra/supraexe/doors/tradingDoor.ts` verbatim, exposed as
eight Declared Doors (`tradingMcpTools.ts`, schemas in core).
Command classes deleted; catalog and /mcp/v2 dispatch direct.

Approval ticket (#8388): the pre-trade HITL ticket door joins the
trading Declared Doors (ninth door); proposer identity derives
server-side. Command class deleted; dispatch direct.
