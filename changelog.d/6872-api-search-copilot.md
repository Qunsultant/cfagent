### Added

- **#6872** (`lane:cpo-dhmp`, Epic #6853 Slice 4D): Extracted `/api/search/agent`, `/api/search/knowledge`, and `/api/search/ai-agent` (`searchHub.ts`) to execute statelessly in the Worker via `src/server/routes/searchCopilotWorkerApi.ts`, mounted before the `/api/*` DO fallthrough in `src/server/routes/core.ts`, with pin test `tests/api_search_copilot_6872.test.ts`.
