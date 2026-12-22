# suprares adapters/providers/wikipedia/

## Provider boundary (#8055, owner 2026-12-20)
Provider = supplies data, **read-only**: index constituents. SupraRes consumes provider data for screens/research; it never fetches its own data — reads serve from SupraTap stored copies through doors.
Seed/catalogue: index-list source, no provider seed row (SupraReg owns identity/precedence; seeds in `src/supra/supratap/seeds/providers.ts`).
Current code outside until move-in: Wikipedia half of `src/services/indexListJob.ts`. Owning slice: #8035 remainder; #7553.
Never here: orders, positions, balances, account credentials at rest (SupraSec, references only), schedules, execution. Broker half of Wikipedia, if any, lives under `adapters/brokers/wikipedia/` — same company twice, never one file both.
