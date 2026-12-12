# SupraTap adapters/providers/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
One folder per data provider: wire calls + payload-to-contract normalization only. Naming the provider is this folder's job (neutrality census INTEGRATION). Registry names resolve through SupraReg, single composition root.

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- `src/trading/dataProviders/adapters.ts (splits per provider)`
- `src/trading/dataProviders/registry.ts (binding moves to SupraReg)`
- `src/trading/dataProviders/providerHealth.ts`
- `src/services/marketDataResearch.ts (splits per provider, #7553)`
- `src/services/providerConnections.ts`

## #7553 slice
Provider slices, one provider at a time, contract first.

## Must NOT live here
Neutral semantics, broker order execution, credentials at rest, a second registry.
