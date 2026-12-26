# suprares adapters/providers/etrade/

## Provider boundary (#8055, owner 2026-12-20)
Provider = supplies data, **read-only**: quotes, chains. SupraRes consumes provider data for screens/research; it never fetches its own data — reads serve from SupraTap stored copies through doors.
Seed/catalogue: etrade-service, precedence 2 (SupraReg owns identity/precedence; seeds in `src/supra/supratap/seeds/providers.ts`).
Current code outside until move-in: E*TRADE half of `src/trading/dataProviders/adapters.ts`, `src/trading/etrade/quoteConfig.ts`. Owning slice: #8044 / PR #8053.
Never here: orders, positions, balances, account credentials at rest (SupraSec, references only), schedules, execution. Broker half of E*TRADE, if any, lives under `adapters/brokers/etrade/` — same company twice, never one file both.
