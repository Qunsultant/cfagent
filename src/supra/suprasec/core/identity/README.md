# SupraSec core/identity/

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
Identity semantics: providers/OIDC/OAuth, identity binding and display, IDP attributes, service identity, API keys, login. Slice 1 lands the first occupants (emailPrincipals, returnTarget); slice 2 moves the rest of the identity family.

## Occupants
- `emailPrincipals.ts (landed slice 1, from src/security/)`
- `returnTarget.ts (landed slice 1, from src/security/)`

## #7666 slice
2 (remaining identity family)

## Must NOT live here
Session lifecycle (core/sessions), authorization decisions (core/authz), screens (SupraExp), context-carrying (SupraWho).
