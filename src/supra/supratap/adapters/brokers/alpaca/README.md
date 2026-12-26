# supratap adapters/brokers/alpaca/

## Broker boundary (#8055, owner 2026-12-20)
Broker = holds the account and executes: orders, positions, balances. Write path; **human approval** before any trade execution. In SupraTap this folder is the broker distinction only: broker-as-data-source binding (which broker feed, paper/live mode, account reference). No order code ever lands here; execution is SupraExe.
Alpaca is a broker, never a provider (owner correction 2026-12-22): its data reads live here in SupraTap, one home only, none in SupraRes or SupraExe.
Credentials: SupraSec only, references elsewhere; identity/selection SupraWho; catalogue/precedence SupraReg.
Current code outside until move-in: `src/trading/alpaca/platform.ts`, `fillLots.ts`. Owning slice: alpaca move-in slice in flight (execution boundary named there).
Here: broker data reads (options contracts/snapshots/chains, OCC codec, credential-name bridging). Never here: orders/fills (SupraExe), credentials at rest, sizing (SupraCap), risk limits (SupraPre), schedules.
