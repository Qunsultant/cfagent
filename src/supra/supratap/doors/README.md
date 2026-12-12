# SupraTap doors/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
Ingress adapters that validate and route into core; doors execute nothing. Routes themselves are SupraVia explicit routes; Tap doors are the Tap-side command/read surfaces behind them.

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- `src/supra/supratap/feed/commands/feedJobCommands.ts (MCP/chat commands, server-only alias @supra/tap/commands)`
- `src/supra/supratap/feed/registry.ts (server-only @supra/tap/registry; binding converges on SupraReg)`
- `Tap halves of src/api/v2/routes/dataProvidersRoutes.ts and src/server/routes/handlers/dataProviders.ts (route table stays SupraVia)`

## #7553 slice
Doors slice; one dispatch door for runs stays SupraFlo/Workflows (#7523) — no Tap run place.

## Must NOT live here
Execution, a second run door, wildcard API dispatch, UX panels.
