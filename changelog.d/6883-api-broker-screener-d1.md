### Added
- Extracted `/api/watchlists*`, `/api/screener*`, `/api/market-data*`, `/api/integrations*`, `/api/broker/orders*`, `/api/broker/screen`, and `/api/etrade*` to execute statelessly in the Worker + D1 (`AGENT_DB`) via `src/server/routes/brokerScreenerWorkerApi.ts` (#6883, Epic #6853).
