# SupraSec adapters/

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
Adapters: D1 implementations of the SupraSec ports. Drizzle schema stays the single source of truth; no hand-written migrations, no runtime DDL, no DO adapters — DO shells thin to nothing, never move in.

## Occupants
- (none yet; created by the slice named below)

## #7666 slice
9

## Must NOT live here
Port definitions (ports/), core semantics (core/*), any Durable Object adapter.
