### Changed
- Retired the `/api/*` Durable Object catch-all forwarder from `src/server/routes/core.ts`; unmatched `/api/*` paths now return 404 JSON in the Worker (#6858, Epic #6853).

### Added
- Added permanent CI boundary gate `tests/api_zero_do_boundary.test.ts` enforcing zero `/api/*` forwarding to `ORCHESTRATOR_AGENT` (#6858, Epic #6853).
