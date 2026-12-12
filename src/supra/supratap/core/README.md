# SupraTap core/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
SupraTap semantics, provider-neutral: contract, membership, datasets, feed. Tap owns ingestion, normalization, and stored copies only (suprahub.md §3A WisHub / §3B).

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- (none yet; created by the slice named below)

## #7553 slice
Every #7553 core slice lands under the subfolder READMEs here.

## Must NOT live here
Provider wire code (adapters/providers/), execution (SupraFlo), scheduling (SupraTik), screens/research (SupraRes), orders (SupraExe), delivery (SupraPub).
