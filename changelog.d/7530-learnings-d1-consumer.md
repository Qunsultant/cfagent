### Changed

- **Learnings list/create routes read/write D1 (Qunsultant/cfagent#7530, ENEO #6113):** `handleLearningsList`/`handleLearningsCreate` now use `src/services/learningsD1.ts` over `env.AGENT_DB` (SupraKno `D1LearningsStore`), fail-closed when unbound, no DO fallback. Response shapes unchanged. Sync DO consumers (reflection, memoryConsolidation, judgeScoreFeedback) remain until their call chains move.
