# SupraSec design

Capability: SupraSec (`docs/supra/suprasec.md`). Ways:
`docs/supra/supraways/suprasec-supraway.md`. Hub design:
`docs/architecture/solution/sechub-solution.md` (SecHub composition;
this document is the capability slice design the doc-sync map names).

## Sign-in session resolution (#8463)

Problem: in `SECHUB_MODE=standalone`, `/login` and `/auth/` proxy to
SecHub (session created in `sechubdb`) while the root handler read
only the local `AGENT_DB`, so a just-created session was guaranteed
unreadable (`signed_in` → `session_unreadable`). The redirect also
logged nothing, and login never verified the created session could
be read back.

Design (reuse only, one mechanism):

- `authenticateRequestWithDiagnostic` (`doors/auth.ts`) is the one
  session-resolution door. In-process: local store, unchanged.
  Standalone consumer: the existing `sessionRemoteVerdict`
  (`doors/sechubClient.ts`) against SecHub's internal
  session-resolve door; transport failure throws the coded
  `SECHUB_UNCONFIGURED`/`SECHUB_UNAVAILABLE` (root answers 503 with
  that code), never a local fallback or unauthenticated default.
  A request carrying the valid internal token is already on the
  authority side (proxied, or the resolve door itself) and resolves
  locally — SecHub never recurses into itself; a caller without the
  token cannot select the local path.
- The verdict carries the real `SessionData` fields (`createdAt`
  and optionals) plus the resolved session id, so the consumer maps
  verbatim and invents nothing; an incomplete verdict (missing
  required field, or an id the browser never presented) is
  `remote_session_incomplete`, fail-closed unreadable.
- Unreadable diagnostics are reason classes only
  (`no_cookie_candidate`, `session_not_found`,
  `wired_validation_failed`, `remote_unauthenticated`,
  `remote_session_incomplete`) with the candidate count. The root
  redirect logs `core.session_unreadable` with those two facts; no
  cookie value or session id reaches log or user.
- `completeWiredLogin` reads the created session back fresh
  (`getSession`) and verifies identity before counts, post-login
  work, audit, cookie, or the `signed_in` redirect.
  Created-but-unreadable deletes the orphan best-effort, logs
  `iaaaLogin.session_read_back_failed` with the reason class, and
  redirects `session_unreadable` with no cookie.
- Sliding renewal at the root is skipped for standalone-remote
  sessions: SecHub owns the row and touches it on verdict
  resolution; renewing locally would split state.

Evidence: `tests/signin_session_unreadable_8463.test.ts` (10 tests:
verdict mapping, fail-closed codes, authority-side local, reason
classes, root log event, read-back failure). Delivery proof is the
owner Docker retest; merged is not delivered.

- #8466: OAuth callback base is APP_BASE_URL configuration only — no silent production fallback (missing fails named at login start); Docker compose defaults APP_BASE_URL to http://localhost:${SUPRAHUB_PORT:-8787}. A session_not_found signed_in redirect clears the dead session_id cookie (pristine-reset stale cookie self-heal); fresh login logs iaaaLogin.session_created (no session internals).
  Snap doors (#8388): chat scope declarations for the SupraPub dispatch
  and SupraExe approval-ticket doors live in the one MCP_TOOL_SCOPES map.

## Experience boundary — SupraExp owns sign-in experience (#8514)

SupraExp owns every experience; SupraSec is server-only and has no
client entry. Sign-in outcome and return-target vocabulary live in
SupraExp doors (`src/supra/supraexp/doors/`, `@supra/exp/doors`);
browser code and SupraSec both consume that door. Quota families
reach the browser through the approved-free-quota API door response,
never a SupraSec import. The client-graph gate
(`tests/client_graph_no_node_8328.test.ts`, selected on every `src/`
change) fails by name on any `node:` specifier or `@supra/sec*`
import reachable from `src/client/main.tsx`. #CAIO-quns

## IdP profile config D1 fix (#8471)

Identity-profile config is D1-owned (SupraSec), never DO RPC.
Route: authHandlers -> resolveSupraSec(env); invalid write -> 400
FAILURE_IDP_PROFILE_CONFIG_INVALID; unbound AGENT_DB -> named 503.

Research DO exit (#8468): consumption/import-path only for this capability — SupraRes executor successor, semantics unchanged.

## Tenant parent ensure (#8541)

D1 profile adapter ensures the `tenants` parent before profile /
identity-index child writes (same batch on IdP refresh), shared
with commercial and onboarding adapters via
`src/data/ensureTenantParent.ts`.

## Profile door projection (#8556)

`accountProfileResponseSchema` in
`src/supra/suprasec/doors/profileSchemas.ts`, derived from
`agentUserProfiles` via drizzle-zod (#8457), is the one declared
shape for accountProfile GET/POST, consumed by the commercial
registry; projection preserves the full view the SupraExp client
parses. Pins: `tests/profile_drizzle_zod_8456.test.ts`,
`tests/profile_projection_8556.test.ts`.
SupraSec exposes two entries: the server barrel `@supra/sec` and the
browser-safe `@supra/sec/client` (pure vocabulary only, no doors /
adapters / MCP). Client importers (ApprovedFreeQuotaSection,
authOutcome, landing) use /client exclusively; alias registered in
tsconfig paths and both vite alias blocks. The client-graph gate
test fails CI if any `node:` specifier becomes reachable from
`src/client/main.tsx`, and affected-test selection always selects
it on `src/` changes (vite build alone only warns when externalizing
node builtins, so the build is not the gate). #CAIO-quns

## Screener old-naming/door removal (#7949)

Capability document: [docs/supra/suprasec.md](../../supra/suprasec.md). MCP permission ports authorize the conforming api_screener_* / mcp_screener_* door ids from the one SupraRes definition (#7949 old-naming/door removal), with persona/audience/scope enforced at the door (PDP). Auth behaviour unchanged.

- #8628: envPort/envAdapter carry no OrchestratorAgent accessor; identity/config reads are Worker/D1 only.

Platform identity resolution: callers resolve the deployment platform id
through `resolvePlatformIdFromEnv` (config leaf, re-exported by the
attribution envelope) rather than reading `env.PLATFORM_ID` directly
(Policy Gate AOP m4, #7895 re-conform).

## Broker credential seam design (issue 8042)

Identity owns credential storage, token session, and verification;
the data capability owns broker binding and config defaults. The
mixed source file split along that seam with bodies unchanged, so
the one credential implementation is consumed through the identity
barrel and the legacy delegate shim. No new mechanism, no agent or
Durable Object involvement.

## Quota identity reconciliation (#8711)

`D1QuotaPort.ensureQuotaUser`
(`src/supra/suprasec/adapters/d1QuotaAdapter.ts`) is the one
reconciliation point for the quota-ledger FK master row. Charges
stamp `tenantId=userLogin`; first-run canonical rows live under
`login:<login>` with possibly no alias row, which previously threw
"Quota identity is unavailable" and surfaced as
`FAILURE_SCREENER_QUOTA_UNAVAILABLE`. The port now copies the stable
identity from the canonical row when unambiguous, otherwise fails
closed. Generated mirrored evidence:
`tests/supra/suprasec/component/quota-identity-reconciliation.generated.functional.small.i2.test.ts`.

SupraPub static MCP scopes derive from the one access declaration
`src/supra/suprapub/core/operationAccess.ts` (#8741, screener
precedent) — generated in `mcpPermissionPorts.ts`, never hand-listed,
so the gate cannot drift from the `defineDoor` permission.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 3 file(s) under `src/supra/suprasec/`
(core/authz, index.ts, seeds/index.ts). Seed definitions live in `src/supra/suprasec/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

Gateway #8769: operations defined once with `defineOperation`, API+MCP through the one Hono middleware gateway (`registerApiOperations`/`registerMcpOperations`); baseline `docs/architecture/solution/suprahub-solution.md`.
Static MCP scopes for the five SupraSoc biz operations use `mcp_soc_*` names with legacy scopes preserved exactly (#7793); registration refuses on disagreement with the one definition.
