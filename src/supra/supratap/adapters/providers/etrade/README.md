# SupraTap adapters/providers/etrade/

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
