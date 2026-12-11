# SupraTap adapters/datasets/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
D1 (and in-memory test) implementations of dataset/snapshot/capture/config ports, on the CDO ORM data foundation; one row per insert statement, atomic batch (#7523).

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- `src/supra/supratap/feed/adapters/d1FeedDatasetAdapter.ts`
- `src/supra/supratap/feed/adapters/d1FeedJobConfigAdapter.ts`
- `src/supra/supratap/feed/adapters/inMemoryFeedDatasetAdapter.ts`
- `src/data/inMemoryFeedSnapshotAdapter.ts`
- `deprecated in place, NOT moved: src/data/doSqliteFeedSnapshotAdapter.deprecated.ts, doSqliteProviderCaptureAdapter.deprecated.ts, doSqliteProviderConfigAdapter.deprecated.ts`

## #7553 slice
Datasets slice (adapter half).

## Must NOT live here
Durable Object storage, raw-SQL parallel track, swallowed errors, hardcoded retention.
