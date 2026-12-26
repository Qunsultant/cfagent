# alpaca broker

Account/execution home (SupraExe). Seed row: `src/supra/supraexe/seeds/brokers.ts`. Human approval before trade. Data feed lives in `src/supra/supratap/adapters/providers/alpaca/`.
# supraexe adapters/brokers/alpaca/

## Broker boundary (#8055, owner 2026-12-20)
Broker = holds the account and executes: orders, positions, balances. Write path; **human approval** before any trade execution. SupraExe is the execution home: orders, fills, positions, balances reconciliation as authorized steps in a SupraFlo run, paper-first.
Every broker is also a provider (its data feed under `adapters/providers/alpaca/` in SupraTap/SupraRes), not vice versa. Same company twice, never one file both.
Credentials: SupraSec only, references elsewhere; identity/selection SupraWho; catalogue/precedence SupraReg.
Current code outside until move-in: `src/trading/alpaca/platform.ts`, `fillLots.ts`. Owning slice: alpaca move-in slice in flight (execution boundary named there).
Never here: market-data fetch implementations (provider home), credentials at rest, sizing (SupraCap), risk limits (SupraPre), schedules.
