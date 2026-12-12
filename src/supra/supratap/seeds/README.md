# SupraTap seeds/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
Seed FILES (existing boundary, seeds/index.ts header): the one canonical lists the SupraFlo seeding job reads — providers, capability routes, feed jobs. Runtime reads DB-first with read-only file fallback; runtime never writes seeds into the DB.

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- `src/supra/supratap/seeds/providers.ts (already here)`
- `src/supra/supratap/seeds/capabilityRoutes.ts (already here)`
- `src/supra/supratap/seeds/feedJobs.ts (already here)`
- `src/supra/supratap/seeds/index.ts (already here)`

## #7553 slice
Already landed (#7523); #7553 adds seed areas here only through SupraReg seed-area registration.

## Must NOT live here
Runtime seeding writes, config resolution (SupraSet), the seeding job itself (SupraFlo).
