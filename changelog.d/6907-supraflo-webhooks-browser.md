### Changed
- Route `/api/trading/email/inbound` (`src/server/routes/trading.ts`), `/api/browser/transaction-snap` (`src/server/routes/platform.ts`), and `/api/schedules/webhook/followup` (`src/server/routes/scheduleWebhook.ts`) directly through Worker handlers (`handleTradingIntegrationsRoutes` and `handleSchedulesRoutes`) with zero `ORCHESTRATOR_AGENT` DO dispatch (#6907, Epic #6904).

### Added
- Added `tests/api_webhooks_browser_worker_6907.test.ts` verifying zero DO dispatch on inbound email, schedule webhook, and browser transaction-snap (#6907, Epic #6904).
