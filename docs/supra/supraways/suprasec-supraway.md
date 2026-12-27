# SupraSec — SupraWays

Ways owned by SupraSec. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`suprasec-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../suprasec.md`](../suprasec.md). Catalogue index: [`../supraway.md`](../supraway.md).

### The identity way (suprasec-SW-1)

One identity model — authentication once, authorization enforced at the door, audit stamped on the record. Identity is resolved once per request (session first, service token second — supravia-SW-4); no handler re-resolves auth; authorization is enforced where the door admits (observed vs enforced staged explicitly); every consequential action carries the actor (per-login identity) on its run/audit record. A second identity store, a re-resolved auth, or an unenforced door is drift.

**Intent:** authenticate once, authorize at the door, stamp the actor on every consequential action. **Determinism:** deterministic — the same credential resolves to the same identity on every request. **Dispatch:** any door. **Residency:** as the identity store's (D1). **Exec mode:** n/a. **Attendance:** n/a. **Evidence:** the one identity resolution per request, the enforced door, the actor stamped on run/audit records, the pin tests.

The way is defined by #7320; its mechanism is the identity resolver + the door's auth mode (supravia-SW-4 contract) + SupraWho context ways; SupraSec owns IAAA. Added 2026-12-10 by #3837.

### The deterministic-only way (suprasec-SW-2)

SupraSec contains no agentic code: no agent classes, no Durable Objects, no SessionStore, no chat/turn logic. Deterministic responsibilities (identity, membership, sessions, credentials, claims, audit, genesis config) live in D1 tables and deterministic config, consumed through ports/doors. Anything agentic found in security code is thinned to nothing — deterministic ownership extracted into SupraSec, the agentic remainder deprecated in place, never moved into SupraSec. SessionStore is the worked example (#7385): emptied completely, proven to own nothing deterministic, then deleted with no `.deprecated.ts` and no replacement agent; zero inbound callers and zero outbound calls.

**Intent:** security decisions are deterministic and auditable; no think code owns security state. **Determinism:** deterministic. **Dispatch:** doors/ports only. **Residency:** D1. **Exec mode:** n/a. **Attendance:** n/a. **Evidence:** grep for the session-store binding across src/ and wrangler.jsonc is empty; wrangler migration v17 deletes the class.

### The table-ownership way — no projections (suprasec-SW-3)

Owner ruling 2026-12-17: **no projections, no read-models.** Every table
has exactly one owner (capability/hub and database, named in the
table-ownership registry, #7911). Non-owners consume the owner's data
through `api_<slug>_`/`mcp_<slug>_` doors only — never by direct table
access across a hub boundary, never by keeping a synced local copy, and
never through a shared writable table. Duplicated table copies are a
transition state with a named exit slice, never the end state. Census
evidence (#7911): all 36 SecHub tables are currently re-exported from
the SupraHub schema into `sechubdb`, so standalone mode carries two
writable copies with divergence risk until ownership is assigned and
non-owner access moves to doors.

**Intent:** one owner per table; doors are the only cross-hub data path.
**Determinism:** deterministic — ownership is registry-declared, not
inferred. **Dispatch:** doors only. **Residency:** owning hub's database.
**Exec mode:** n/a. **Attendance:** n/a. **Evidence:** table-ownership
registry + census pin (every table once, one write owner, no
projection/read-model tables); Policy Gate failure on cross-boundary
direct table access.

### The one session-resolution door way (suprasec-SW-4)

Session resolution has one door (`authenticateRequest`) for both
consumption modes (#8463). In-process reads the local store;
standalone consumes the existing `sessionRemoteVerdict` door —
never a local fallback, which would split session state across
`agentdb`/`sechubdb` and guarantee `session_unreadable` after a
proxied login. Transport failure fails closed named
(`SECHUB_UNCONFIGURED`/`SECHUB_UNAVAILABLE`), never
unauthenticated-by-default. The authority side (valid internal
token presented) resolves locally, so SecHub never recurses into
itself. An unreadable session names its reason class and candidate
count in the log, never a cookie value; login proves read-back of
the created session before redirecting `signed_in`.

**Intent:** sign-in completes in both modes through one mechanism.
**Determinism:** deterministic. **Dispatch:** doors only.
**Residency:** owning hub's D1. **Exec mode:** n/a.
**Attendance:** n/a. **Evidence:**
`tests/signin_session_unreadable_8463.test.ts` (standalone verdict
mapping, fail-closed codes, authority-side local resolution,
reason classes, read-back failure).

- #8466: OAuth callback base is APP_BASE_URL configuration only — no silent production fallback (missing fails named at login start); Docker compose defaults APP_BASE_URL to http://localhost:${SUPRAHUB_PORT:-8787}. A session_not_found signed_in redirect clears the dead session_id cookie (pristine-reset stale cookie self-heal); fresh login logs iaaaLogin.session_created (no session internals).
  **Client boundary way:** a capability consumed by the browser
  exposes a `/client` entry carrying pure vocabulary only; the server
  barrel is never client-imported. Evidence:
  `tests/client_graph_no_node_8328.test.ts` selected on every `src/`
  change. #CAIO-quns

- #8556: a door response schema declares every field the client
  parses; projection stripping is the enforcement, an incomplete
  declaration is a named defect class (identity #8261, profile
  #8556). Evidence: `tests/profile_drizzle_zod_8456.test.ts`,
  `tests/profile_projection_8556.test.ts`.

## Way: broker credentials in identity (issue 8042)

Broker credential storage, OAuth session, and account verification
live in `src/supra/suprasec/core/identity/`, beside the existing
broker OAuth modules; broker binding and config defaults stay in
SupraTap and only credential references leave SupraSec. Enforcement:
generated mirrored registry-parity contract and the SupraTap
provider-homes contract proving no secret handling in the broker
home.

- #8711 quota identity way: one quota port reconciles identity for
  every charge caller (engine, goal, premium, doors). Alias first,
  then the canonical `users` row for the login when it names exactly
  one stable identity; ambiguous/absent fails closed, never invented,
  never a second counter or a weakened FK.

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
