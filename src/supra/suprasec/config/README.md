# SupraSec config/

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
SupraSec configuration resolvers: externalized, configurable values with fail-closed resolution. Slice 1 lands sessionLimits (typed over config/session-limits.json, which stays the value source).

## Occupants
- `sessionLimits.ts (landed slice 1, from src/config/)`

## #7666 slice
1 (landed); config sweep continues with its families

## Must NOT live here
Seed lists (seeds/), runtime config owned by SupraSet, hardcoded values (never move in).
