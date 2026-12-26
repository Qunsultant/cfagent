# SupraTap adapters/providers/nasdaq/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
Nasdaq listing/market data source wire code.

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- `wire fetch of src/services/nasdaqListings.ts`

## #7553 slice
Provider slice (nasdaq) of #7553, after contract + transports.

## Must NOT live here
Neutral types named for this provider outside this folder, orders, credentials at rest (SupraSec), schedules.

## Provider boundary (#8055, owner 2026-12-20)
Provider = supplies data, **read-only**: listings, market data. SupraTap owns ingestion: this adapter fetches and normalizes; stored copy is the read path.
Seed/catalogue: nasdaq-listings, precedence 5 (SupraReg owns identity/precedence; seeds in `src/supra/supratap/seeds/providers.ts`).
Current code outside until move-in: `src/services/nasdaqListings.ts`. Owning slice: #7553; yahoo/nasdaq/public slice in flight.
Never here: orders, positions, balances, account credentials at rest (SupraSec, references only), schedules, execution. Broker half of Nasdaq, if any, lives under `adapters/brokers/nasdaq/` — same company twice, never one file both.
