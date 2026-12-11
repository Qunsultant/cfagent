# SupraTap core/membership/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
Who is in what: exchange listings, index membership, and our universes as three distinct data types (today conflated in IndexId).

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- (none yet; created by the slice named below)

## #7553 slice
Membership slices per subfolder; dependencies declared so the engine runs missing/stale upstream visibly — no inline hydration, no discrete jobs.

## Must NOT live here
Quotes/bars/chains, screening selection logic (SupraRes consumes universes; Tap stores them).
