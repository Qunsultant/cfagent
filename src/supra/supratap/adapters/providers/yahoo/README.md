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

## Provider boundary (#8055, owner 2026-12-20)
Provider = supplies data, **read-only**: quotes, bars, fundamentals, news. SupraTap owns ingestion: this adapter fetches and normalizes; stored copy is the read path.
Seed/catalogue: yahoo-finance, precedence 4 (SupraReg owns identity/precedence; seeds in `src/supra/supratap/seeds/providers.ts`).
Current code outside until move-in: Yahoo half of `src/trading/dataProviders/adapters.ts` and `src/services/marketDataResearch.ts`. Owning slice: yahoo move-in slice in flight; #7553.
Never here: orders, positions, balances, account credentials at rest (SupraSec, references only), schedules, execution. Broker half of Yahoo, if any, lives under `adapters/brokers/yahoo/` — same company twice, never one file both.
