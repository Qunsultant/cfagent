# suprares adapters/providers/public/

## Provider boundary (#8055, owner 2026-12-20)
Provider = supplies data, **read-only**: data reads. SupraRes consumes provider data for screens/research; it never fetches its own data — reads serve from SupraTap stored copies through doors.
Seed/catalogue: public, precedence 3, registered descriptor (SupraReg owns identity/precedence; seeds in `src/supra/supratap/seeds/providers.ts`).
Current code outside until move-in: Public data adapter in `src/trading/dataProviders/adapters.ts`, `src/services/publicData.ts`. Owning slice: #7553; yahoo/nasdaq/public slice in flight.
Never here: orders, positions, balances, account credentials at rest (SupraSec, references only), schedules, execution. Broker half of Public, if any, lives under `adapters/brokers/public/` — same company twice, never one file both.
