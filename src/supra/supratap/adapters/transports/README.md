# SupraTap adapters/transports/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
Generic wire machinery shared by providers: HTTP fetch discipline and generic MCP client machinery — built once, consumed uniformly, never provider-specific.

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- (none yet; created by the slice named below)

## #7553 slice
Transports slice: MCP machinery generic, not one provider's.

## Must NOT live here
Provider payload mapping (adapters/providers/), doors/ingress (SupraVia).
