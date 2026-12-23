### Changed

- **Chat transcripts and the message log moved off the Orchestrator Durable Object to D1 (Qunsultant/cfagent#7977):** the actor transcript (formerly DO KV `actor:session:*`) and `recordMessage` (formerly DO `mas_messages`) now run through `src/data/d1MessageAdapter.ts` over the existing D1 `mas_messages` table, session-scoped and fail-closed when `AGENT_DB` is unbound, with no DO fallback. NLQ conversation history and the memory-reset purge read/delete the same D1 home. No schema change and no data copy; retention already pruned this table from D1.
