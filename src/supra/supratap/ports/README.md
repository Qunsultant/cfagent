# SupraTap ports/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
Named interfaces Tap exposes and consumes — the SW-45 boundary. Ports defined once; which file implements one is a SupraReg entry.

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- `src/supra/supratap/feed/ports/feedDatasetPorts.ts`
- `src/supra/supratap/feed/ports/feedJobConfigPorts.ts`
- `src/supra/supratap/feed/ports/createFeedDatasetPorts.ts`
- `src/supra/supratap/feed/ports/createFeedJobConfigPorts.ts`
- `src/data/feedSnapshotPorts.ts`
- `src/data/providerCapturePorts.ts`
- `src/data/providerConfigPorts.ts`

## #7553 slice
Ports slice, with the contract slice; data foundation stays the CDO ORM (ports extend it, never a parallel raw-SQL track).

## Must NOT live here
Implementations, provider names in neutral port shapes, Durable Object storage (all durable data in D1).
