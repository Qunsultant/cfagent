# SupraTap core/membership/index/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
Index membership: publisher-maintained index lists (header + members, mas_index_lists / mas_index_members), refresh semantics, freshness as config policy.

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- `src/trading/indexMembership.ts`
- `src/services/indexListJob.ts`
- `src/services/indexListProducer.ts`
- `src/services/indexListConsumer.ts`
- `src/data/d1MembershipAdapter.ts (adapter half to adapters/datasets/ or here per slice design)`

## #7553 slice
Index-membership slice; refresh stays a SupraFlo job (feed.universe), schedules in SupraTik only.

## Must NOT live here
Our universe selections, inline hydration on stale reads, source-site parsing (adapters/providers/).
