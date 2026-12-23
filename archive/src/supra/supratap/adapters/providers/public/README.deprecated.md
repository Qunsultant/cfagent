<!-- Deprecated 2026-12-22 (#8046): Public is a broker, never a provider. Successor: src/supra/supratap/adapters/brokers/public/README.md. Archived path-mirrored, never deleted. -->
<!-- superseded-by: src/supra/supratap/adapters/brokers/public/README.md -->

# SupraTap adapters/providers/public/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
Public.com DATA reads over the generic MCP transport; trading client stays SupraExe.

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- `Public data adapter in src/trading/dataProviders/adapters.ts`
- `src/trading/public/platform.ts data half only`

## #7553 slice
Provider slice (public) of #7553, after contract + transports.

## Must NOT live here
Neutral types named for this provider outside this folder, orders, credentials at rest (SupraSec), schedules.

## Provider boundary (#8055, owner 2026-12-20)
Provider = supplies data, **read-only**: data reads. SupraTap owns ingestion: this adapter fetches and normalizes; stored copy is the read path.
Seed/catalogue: public, precedence 3, registered descriptor (SupraReg owns identity/precedence; seeds in `src/supra/supratap/seeds/providers.ts`).
Current code outside until move-in: Public data adapter in `src/trading/dataProviders/adapters.ts`, `src/services/publicData.ts`. Owning slice: #7553; yahoo/nasdaq/public slice in flight.
Never here: orders, positions, balances, account credentials at rest (SupraSec, references only), schedules, execution. Broker half of Public, if any, lives under `adapters/brokers/public/` — same company twice, never one file both.
