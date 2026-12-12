# SupraTap core/contract/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
The ONE neutral data contract: provider ids, capabilities, and normalized shapes for the eight data types (listings, index membership, universe, quotes, bars, fundamentals, news/sentiment, options chains), neutral in name and shape.

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- `src/trading/dataProviders/contract.ts`
- `src/trading/dataProviders/conformance.ts`
- `src/trading/dataProviders/fetchOutcome.ts`
- `neutral options data shapes as left by #7496 (S3 broker-neutrality; strategy profiles went to src/supra/suprares/ports/ and stay SupraRes)`

## #7553 slice
Contract slice: neutral shapes first (a quote type named for one provider is the defect #7553 names), consumers follow.

## Must NOT live here
Any provider-named type, strategy/screening semantics (SupraRes), transport or credential code.
