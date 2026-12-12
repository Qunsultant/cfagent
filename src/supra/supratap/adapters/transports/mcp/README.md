# SupraTap adapters/transports/mcp/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
Generic MCP client machinery for MCP-served data sources.

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- `MCP client machinery today under src/mcps/ and the Public integration (src/trading/public/platform.ts data half); generic half moves here`

## #7553 slice
Transports slice (MCP half): generic, not Public-specific (#7553).

## Must NOT live here
Broker/order calls (SupraExe), provider-specific tool vocabularies.
