# SupraSec doors/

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
The capability's entry doors: request-context resolution and the route-facing security surfaces other capabilities call. Route shells that remain in src/server/ delegate here; deterministic ownership moves, the shell thins.

## Occupants
- Route registration: `iaaaRoutes.ts`, `authPublicRoutes.ts`,
  `identityRoutes.ts`, `oauthRoutes.ts` (security JSON under
  `/api/v2/sec/...`; browser/callback paths canonical).
- Handlers: `authHandlers.ts`, `serviceUser.ts`, `delegations.ts`,
  `platformUsers.ts`.
- Caller resolution: `callerMiddleware.ts`, `resolveApiCaller.ts`,
  `auth.ts` (session auth).
- Standalone consumption: `sechubClient.ts` — the client port
  SupraHub proxies security paths through when
  `SECHUB_MODE=standalone` (#7781, fail-closed).
- Request-context/platform doors landed in PR 1 (see registry.ts
  for the full occupant list).

## #7666 slice
8 (doors/adapters completed by #7780, PR 2)

## Must NOT live here
Core semantics (core/*), screens (SupraExp), composition roots (server).
