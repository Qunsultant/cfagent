# SupraSec seeds/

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
Seed files: canonical lists a seeding dispatch reads. Runtime reads DB-first with read-only file fallback; runtime never writes seeds into the DB. No seeded secrets — references only.

## Occupants
- (none yet; created by the slice named below)

## #7666 slice
with the first seeded family (registry slice 1 skeleton)

## Must NOT live here
Config resolution (config/), the seeding job itself (SupraFlo), secret material.
