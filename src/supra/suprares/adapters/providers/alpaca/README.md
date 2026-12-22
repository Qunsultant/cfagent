# suprares adapters/providers/alpaca/

## Provider boundary (#8055, owner 2026-12-20)
Provider = supplies data, **read-only**: quotes, bars, options chains. SupraRes consumes provider data for screens/research; it never fetches its own data — reads serve from SupraTap stored copies through doors.
Seed/catalogue: alpaca-market-data, precedence 1 (paper first) (SupraReg owns identity/precedence; seeds in `src/supra/supratap/seeds/providers.ts`).
Current code outside until move-in: `src/trading/alpaca/optionsData.ts`, Alpaca half of `src/services/marketDataResearch.ts`. Owning slice: alpaca move-in slice in flight; #7553.
Never here: orders, positions, balances, account credentials at rest (SupraSec, references only), schedules, execution. Broker half of Alpaca, if any, lives under `adapters/brokers/alpaca/` — same company twice, never one file both.
