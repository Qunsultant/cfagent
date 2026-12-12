# SupraTap core/datasets/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
Stored copies semantics: dataset identity, normalization result, snapshot/capture meaning, retention policy consumption. D1 is the store; R2 bucket is blob bodies only.

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- `src/services/feedSnapshotStore.ts`
- `src/services/feedSnapshotProducer.ts`
- `src/services/feedSnapshotJob.ts`
- `src/trading/dataProviders/captureStore.ts`
- `src/trading/dataProviders/lifecycle.ts`
- `src/services/quoteCache.ts`

## #7553 slice
Datasets slice (owner correction in #7553): normalized storage, checked size limits, one data path, no swallowed errors, retention = config policy.

## Must NOT live here
D1 adapter code (adapters/datasets/), run/stage records (SupraRec one ledger), report bodies (SupraDoc/SupraPub).
