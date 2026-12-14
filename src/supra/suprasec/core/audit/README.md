# SupraSec core/audit/

Layout: docs/supra/suprahub.md §4 standard capability layout,
consumed per SW-45 (docs/supra/supraway.md): one barrel per
capability (`src/supra/suprasec/index.ts`, alias `@supra/sec`), one
alias map, one family registry (`src/supra/suprasec/registry.ts`).
SupraSec is deterministic only (owner directive 2026-12-13): no
agent classes, no Durable Objects, no SessionStore, no chat/turn
logic — anything agentic is thinned to nothing and deprecated in
place, never moved in. This folder is the #7666 slice-1 home
skeleton; code moves land family by family, never as a drive-by.

## Purpose
Audit semantics: the canonical IAAA audit store, auth audit, audit chain, attribution envelope. Writes and reads move together, gated on #5264 (Audit Vault reads mas_events, not the canonical store).

## Occupants
- (none yet; created by the slice named below)

## #7666 slice
6 (gated on #5264)

## Must NOT live here
Observability telemetry (observability), data retention decisions (data lane, coordinated here).
