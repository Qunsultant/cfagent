### Added

- **#6871** (`lane:cpo-dhmp`, Epic #6853 Slice 4C): Extracted `/api/categories*`, `/api/revenue`, `/api/external-ads*`, `/api/referrals*`, and `/api/ads*` (`adsRevenueReferrals.ts`) to execute statelessly in the Worker + D1 (`AGENT_DB`) via `src/server/routes/commercialWorkerApi.ts`, mounted before the `/api/*` DO fallthrough in `src/server/routes/core.ts`, with pin test `tests/api_commercial_worker_6871.test.ts`.
