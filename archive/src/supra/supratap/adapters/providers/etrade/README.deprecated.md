# SupraTap adapters/providers/etrade/
<!-- superseded-by: src/supra/supratap/adapters/brokers/etrade/README.md -->

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
E*TRADE DATA reads only: quotes and chains. Broker half to SupraExe, screener out (#7553 etrade split).

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- `E*TRADE half of src/trading/dataProviders/adapters.ts (createETradeDataProvider)`
- `src/trading/etrade/client.ts data reads`
- `src/trading/etrade/quoteConfig.ts / quoteTrace.ts`

## #7553 slice
Provider slice (etrade) of #7553, after contract + transports.

## Must NOT live here
Neutral types named for this provider outside this folder, orders, credentials at rest (SupraSec), schedules.

## Provider boundary (#8055, owner 2026-12-20)
Provider = supplies data, **read-only**: quotes, chains. SupraTap owns ingestion: this adapter fetches and normalizes; stored copy is the read path.
Seed/catalogue: etrade-service, precedence 2 (SupraReg owns identity/precedence; seeds in `src/supra/supratap/seeds/providers.ts`).
Current code outside until move-in: E*TRADE half of `src/trading/dataProviders/adapters.ts`, `src/trading/etrade/quoteConfig.ts`. Owning slice: #8044 / PR #8053.
Never here: orders, positions, balances, account credentials at rest (SupraSec, references only), schedules, execution. Broker half of E*TRADE, if any, lives under `adapters/brokers/etrade/` — same company twice, never one file both.
