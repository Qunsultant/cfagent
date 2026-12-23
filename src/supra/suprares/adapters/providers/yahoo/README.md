# suprares adapters/providers/yahoo/

## Provider boundary (#8055, owner 2026-12-20)
Provider = supplies data, **read-only**: quotes, bars, fundamentals, news. SupraRes consumes provider data for screens/research; it never fetches its own data — reads serve from SupraTap stored copies through doors.
Seed/catalogue: yahoo-finance, precedence 4 (SupraReg owns identity/precedence; seeds in `src/supra/supratap/seeds/providers.ts`).
Current code outside until move-in: Yahoo half of `src/trading/dataProviders/adapters.ts` and `src/services/marketDataResearch.ts`. Owning slice: yahoo move-in slice in flight; #7553.
Never here: orders, positions, balances, account credentials at rest (SupraSec, references only), schedules, execution. Broker half of Yahoo, if any, lives under `adapters/brokers/yahoo/` — same company twice, never one file both.
