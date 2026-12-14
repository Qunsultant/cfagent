# SupraSec core/authz/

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
Authorization semantics: PDP/PEP, agent access and delegation, obligations, enforcement gates, revocation, step-up. Deterministic decisions only — a future thin SecurityAgent drives these operations over MCP; the agent itself never lives here.

## Occupants
- (none yet; created by the slice named below)

## #7666 slice
5

## Must NOT live here
Identity proofing (core/identity), membership records (core/membership), chat/turn logic (agents thin to chat only).
