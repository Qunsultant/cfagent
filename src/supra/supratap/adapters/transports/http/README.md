# SupraTap adapters/transports/http/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
One HTTP transport for provider reads: timeouts/deadlines from config, capture, named failures.

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- `fetch/capture discipline today spread across src/trading/dataProviders/adapters.ts, src/services/marketDataResearch.ts, src/services/indexListJob.ts (extracted, not copied)`

## #7553 slice
Transports slice (HTTP half).

## Must NOT live here
Provider URLs/payload shapes, artificial limits in code.
