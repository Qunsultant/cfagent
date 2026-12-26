# suprares adapters/brokers/etrade/

## Broker boundary (#8055, owner 2026-12-20)
Broker = holds the account and executes: orders, positions, balances. Write path; **human approval** before any trade execution. In SupraRes this folder is the broker distinction only: broker/account selection a screen or strategy targets (identity via SupraWho, catalogue via SupraReg). Research recommends; execution is SupraExe after human approval.
Every broker is also a provider (its data feed under `adapters/providers/etrade/` in SupraTap/SupraRes), not vice versa. Same company twice, never one file both.
Credentials: SupraSec only, references elsewhere; identity/selection SupraWho; catalogue/precedence SupraReg.
Current code outside until move-in: `src/services/etrade.ts`, `src/trading/etrade/platform.ts`, `optionOrders.ts`, `src/services/etradeExecutionGate.ts`. Owning slice: #8047 broker facade.
Never here: market-data fetch implementations (provider home), credentials at rest, sizing (SupraCap), risk limits (SupraPre), schedules.
