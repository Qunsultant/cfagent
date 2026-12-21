# SupraKno design — transcript/message record home

Capability doc: [`../../supra/suprakno.md`](../../supra/suprakno.md).
SupraWays: [`../../supra/supraways/suprakno-supraway.md`](../../supra/supraways/suprakno-supraway.md).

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
