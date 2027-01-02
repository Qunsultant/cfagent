# SupraTap core/membership/universe/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
Universes: OUR selections over listings/membership — named, stored, parameterized as run inputs; one shared externalized default, never a symbol-less run.

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- `src/trading/universes.ts`
- `src/config/defaultUniverse.ts`
- `src/config/curatedStockUniverse.ts + curatedStockUniverse.json (content to seeds/, semantics here)`
- `src/supra/supraflo/workflows/universeDepsResidency.ts (Tap half; residency stays SupraFlo)`

## #7553 slice
Universe slice: universe separated from IndexId.

## Must NOT live here
Publisher index truth, screen rules (SupraRes), per-job default literals.
