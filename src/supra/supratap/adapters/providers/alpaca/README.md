# SupraTap adapters/providers/alpaca/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
Alpaca DATA reads only: quotes, bars, options chains. Orders/fills are SupraExe.

## Landed (#8043)
- `optionsData.ts` + `occSymbol.ts` moved as-is from `src/trading/alpaca/` (archived mirrored), barrel `@supra/tap/providers/alpaca`
- Remainder: Alpaca half of `src/services/marketDataResearch.ts` (#7553 slice)

## #7553 slice
Provider slice (alpaca) of #7553, after contract + transports.

## Must NOT live here
Neutral types named for this provider outside this folder, orders, credentials at rest (SupraSec), schedules.
