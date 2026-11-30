### Changed
- Route `/api/trading/email/approve` (`/trading/email/approve-link`) and `/trade/approve` (`/etrade/order/execute`) in `src/server/routes/trading.ts` directly to Worker handlers (`handleTradingIntegrationsRoutes` and `handleEtradeBrokerRoutes`) with zero `ORCHESTRATOR_AGENT` DO dispatch (#6906, Epic #6904).

### Added
- Added `tests/api_trade_approvals_worker_6906.test.ts` verifying zero DO dispatch on `/api/trading/email/approve` and `/trade/approve` (#6906, Epic #6904).
