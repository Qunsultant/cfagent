### Added

- **#6856** (`lane:cpo-dhmp`, Epic #6853 Slice 3): Extracted Broker & Alpaca Trading/Market-Data/Options `/api/*` route modules (`brokerGate`, `optionsProviderGate`, `alpaca`, `brokerOptions`, `brokerReads`, `brokerRisk`, `brokerConnect`) to execute statelessly in the Worker + D1 (`AGENT_DB`) via `src/server/routes/tradingBrokerApi.ts`, mounted before the `/api/*` DO fallthrough in `src/server/routes/core.ts`, with pin test `tests/api_trading_broker_6856.test.ts`.
