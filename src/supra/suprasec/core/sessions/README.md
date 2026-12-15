# SupraSec core/sessions/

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
Session semantics: issue/verify/renew/revoke, cache, caps, policy, rotation, logged-in-users registry. Deterministic D1-backed sessions only — the SessionStore Durable Object was deleted by #7385 and never moves in.

## Occupants
- (none yet; created by the slice named below)

## #7666 slice
3

## Must NOT live here
Identity proofing (core/identity), membership (core/membership), any Durable Object or agent class.
