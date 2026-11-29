### Added

- **#6870** (`lane:cpo-dhmp`, Epic #6853 Slice 4B): Extracted `/api/catalog/*`, `/api/broker/limits`, and `/api/data-providers*` to execute statelessly in the Worker + D1 (`AGENT_DB`) via `src/server/routes/opsDataApi.ts` (making `sql` optional in `src/agents/routes/dataProviders.ts` when `configPort`/`capturePort` are wired), mounted before the `/api/*` DO fallthrough in `src/server/routes/core.ts`, with pin test `tests/api_ops_data_6870.test.ts`.
