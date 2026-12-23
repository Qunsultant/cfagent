# suprares adapters/providers/ishares/

## Provider boundary (#8055, owner 2026-12-20)
Provider = supplies data, **read-only**: holdings CSV for Russell membership. SupraRes consumes provider data for screens/research; it never fetches its own data — reads serve from SupraTap stored copies through doors.
Seed/catalogue: index-list source, no provider seed row (SupraReg owns identity/precedence; seeds in `src/supra/supratap/seeds/providers.ts`).
Current code outside until move-in: iShares half of `src/services/indexListJob.ts`. Owning slice: #8032 / PR #8040.
Never here: orders, positions, balances, account credentials at rest (SupraSec, references only), schedules, execution. Broker half of iShares, if any, lives under `adapters/brokers/ishares/` — same company twice, never one file both.
