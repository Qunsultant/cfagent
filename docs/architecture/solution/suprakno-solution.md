# SupraKno design

Capability: SupraKno (`docs/supra/suprakno.md`). Ways: `docs/supra/supraways/suprakno-supraway.md`.

## DO-exit D1 adapters (#7530)

Slice: the SupraKno share of the 23-adapter DO-exit build (#7530, census `docs/architecture/domains/data/do-adapter-census-7530.md`), all adapters in one PR per owner directive 2026-12-16.

Files: `src/supra/suprakno/adapters/d1CanonicalReportStoreAdapter.ts`, `src/supra/suprakno/adapters/d1LearningsAdapter.ts`, `src/supra/suprakno/adapters/d1StockCopilotStoreAdapter.ts`, `src/supra/suprakno/adapters/d1StockCopilotSurfaceAdapter.ts`, `src/supra/suprakno/adapters/d1WorkspaceStoreAdapter.ts`, exported from `src/supra/suprakno/adapters/index.ts`.

Design: each adapter is the D1 twin of its DO SQLite predecessor, same port shape made async, portable ANSI/ISO SQL (`ON CONFLICT` upserts, `CURRENT_TIMESTAMP`), no runtime DDL or ensure-hooks, dialect confined to the adapter seam so the store can move to Postgres without application-code change. Tables keep their current names (rename is a later per-domain pass); no historical rows migrate — history restarts in D1, canonical seed data reseeds idempotently (S7).

Strangler plan: adapters land first (this slice), consumers async-ify onto them next, then #7531 deprecates/archives the DO adapters and #7533 pins zero DO data/logic. Until consumers move, this is landed-but-not-consumed and must not be reported as a completed migration.

## Transcript and message log (#7977)

One home: D1 `mas_messages` (existing Drizzle `masMessages`, baseline
migration — no new schema). `src/data/d1MessageAdapter.ts` is the
service: `recordMessageD1` (message log), `listMessagesBySessionD1`
(NLQ history), `deleteMessagesBySessionD1` (reset purge), and
`createD1ActorSession` implementing the existing `ActorSessionPort`
(UiChatMessage JSON rows, `agent = actor-session`, session-prefixed
ids, upsert-by-id preserving insertion order). Composition from env
is fail-closed (`requireMessageDb` throws when `AGENT_DB` is
unbound); there is no DO or in-memory fallback. Consumers: the
Orchestrator (actor session + recordMessage), NLQ history, and the
memory-reset purge. Retention prunes the same table from D1
(d1RetentionAdapters). Named remaining DO message surface:
ScheduledTasksService `orm.messages` writers and the legacy
`cf_ai_chat_agent_messages` lift (#7897 zero-inventory).

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 3 file(s) under `src/supra/suprakno/`
(adapters/d1CanonicalReportStoreAdapter.ts, index.ts, seeds/index.ts). Seed definitions live in `src/supra/suprakno/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

## Knowledge-corpus seed manifest residency (#8550)

The seed manifest (`entries`: title, source URL, category, SHA-256 of the genuine bytes) is SupraKno seed data, resident at `src/supra/suprakno/seeds/knowledge-corpus-seed-manifest.json` — moved verbatim from `docs/architecture/domains/data/` where a taxonomy move (#8405) broke the Docker build context and needed the #8442 `.dockerignore` carve-out. The handler (`src/server/routes/handlers/knowledgeCorpus.ts`) imports it from the capability home via `@supra/kno`; `src/**` already enters the Docker context, so the docs carve-out and the runtime `COPY /app/docs` are removed. Policy Gate check (y) rejects added code imports resolving into `docs/` so the class cannot recur. Corpus entries and sync/integrity semantics are unchanged.
