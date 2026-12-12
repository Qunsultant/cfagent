# SupraTap adapters/providers/yahoo/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
Yahoo data reads: quotes, bars, fundamentals, news.

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- `Yahoo half of src/trading/dataProviders/adapters.ts (createYahoo* / fetchYahooNewsArticles)`
- `Yahoo half of src/services/marketDataResearch.ts`
- `src/services/betaService.ts / src/services/eventCalendar.ts provider reads (verified finance endpoints)`

## #7553 slice
Provider slice (yahoo) of #7553, after contract + transports.

## Must NOT live here
Neutral types named for this provider outside this folder, orders, credentials at rest (SupraSec), schedules.
