# SupraTap core/membership/listings/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
Exchange listings: the listed-symbol directory and its stored copy.

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- `src/services/nasdaqListings.ts (listing source + stored copy; wire fetch splits to adapters/providers/nasdaq/)`

## #7553 slice
Listings slice of the eight-data-types separation.

## Must NOT live here
Index membership or universe selection; provider HTTP code.
