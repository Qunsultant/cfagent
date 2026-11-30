### Added
- Extracted `/api/payments*`, `/api/commercial*`, `/api/billing*`, `/api/subscriptions*`, `/api/cfpay*`, `/api/store*`, `/api/products*`, `/api/bundles*`, `/api/price-catalogue*`, `/api/runs-packs*`, `/api/free-access*`, and `/api/premium*` to execute statelessly in the Worker + D1 (`AGENT_DB`) via `src/server/routes/paymentsWorkerApi.ts` (#6882, Epic #6853).
