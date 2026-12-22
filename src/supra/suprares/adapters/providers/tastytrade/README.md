# suprares adapters/providers/tastytrade/

## Provider boundary (#8055, owner 2026-12-20)
Provider = supplies data, **read-only**: quotes, chains (data half). SupraRes consumes provider data for screens/research; it never fetches its own data — reads serve from SupraTap stored copies through doors.
Seed/catalogue: no seed row yet — register in SupraReg before enablement (SupraReg owns identity/precedence; seeds in `src/supra/supratap/seeds/providers.ts`).
Current code outside until move-in: `src/trading/tastytrade/platform.ts` data half. Owning slice: #8042 / PR #8054.
Never here: orders, positions, balances, account credentials at rest (SupraSec, references only), schedules, execution. Broker half of Tastytrade, if any, lives under `adapters/brokers/tastytrade/` — same company twice, never one file both.
