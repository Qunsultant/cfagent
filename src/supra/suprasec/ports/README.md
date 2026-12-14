# SupraSec ports/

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
Ports: the interfaces SupraSec core depends on (session, token, audit, quota families). Core depends on ports only, never on a concrete store.

## Occupants
- (none yet; created by the slice named below)

## #7666 slice
9

## Must NOT live here
Concrete store code (adapters/), core semantics (core/*).
