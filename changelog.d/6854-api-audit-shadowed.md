### Added

- **#6854** (`lane:cpo-dhmp`, Epic #6853 Slice 1): Added shared stateless Worker API dispatch utilities (`src/server/routes/workerApiDispatch.ts`: `authenticateWorkerApiRequest` and `createWorkerAuditFn`) and pin suite `tests/api_shadowed_routes_6854.test.ts` to support extracting all remaining `/api/*` routes out of Durable Objects onto Workers + D1 (`AGENT_DB`).
