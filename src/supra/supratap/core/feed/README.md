# SupraTap core/feed/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
Feed job semantics: one parameterized job per source x dataset (13 today), catalogue, dispatch shape, outcomes — jobs declare specs and parameters; SupraFlo executes.

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- `src/supra/supratap/feed/catalog/feedJobCodes.ts`
- `src/supra/supratap/feed/catalog/feedPipelineJobs.ts`
- `src/supra/supratap/feed/pipeline/feedJobs.ts`
- `src/supra/supratap/feed/pipeline/feedDispatchShape.ts`
- `src/supra/supratap/feed/pipeline/feedJobOutcomes.ts`
- `src/supra/supratap/feed/pipeline/feedOptionsChainSource.ts`
- `src/supra/supratap/feed/pipeline/feedProviderWiring.ts`
- `src/supra/supratap/feed/pipeline/feedRunSettledObserverWiring.ts`

## #7553 slice
Feed-core slice: feed/ (the #7412 barrel-guarded home) folds into core/ports/adapters/doors without changing the @supra/tap surface.

## Must NOT live here
A second engine, scheduler, or ledger; provider wire code; UX.
