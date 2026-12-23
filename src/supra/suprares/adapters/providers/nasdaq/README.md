# suprares adapters/providers/nasdaq/

## Provider boundary (#8055, owner 2026-12-20)
Provider = supplies data, **read-only**: listings, market data. SupraRes consumes provider data for screens/research; it never fetches its own data — reads serve from SupraTap stored copies through doors.
Seed/catalogue: nasdaq-listings, precedence 5 (SupraReg owns identity/precedence; seeds in `src/supra/supratap/seeds/providers.ts`).
Current code outside until move-in: `src/services/nasdaqListings.ts`. Owning slice: #7553; yahoo/nasdaq/public slice in flight.
Never here: orders, positions, balances, account credentials at rest (SupraSec, references only), schedules, execution. Broker half of Nasdaq, if any, lives under `adapters/brokers/nasdaq/` — same company twice, never one file both.
