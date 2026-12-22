# SupraTap adapters/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
Implementations of Tap ports against platform services and providers: transports, providers, datasets.

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- (none yet; created by the slice named below)

## #7553 slice
Per-subfolder #7553 slices.

## Must NOT live here
Semantics (core/), credentials storage (SupraSec/SupraWho), execution control.

## Providers vs brokers (#8055)
`providers/` = data, read-only. `brokers/` = account/execution distinction, human approval before trade. Same company twice, never one file both. Boundary per folder README; pin `tests/provider_broker_structure_pin_8055.test.ts`. Distinction is by **source**: provider data comes from a data source; broker data comes through a brokerage account. Both are read-only as data; execution is SupraExe only.
