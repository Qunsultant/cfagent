# SupraSec — the security and trust capability

**Status:** Capability document, 2026-12-01. Issue: #7033.
**Capability map:** [`supralab.md`](supralab.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraSec owns security and trust: identity, access, membership, policy
enforcement, threat detection, and secrets — secret storage, rotation,
and scoped issuance of credentials to capabilities through its port.
No capability holds its own secret store; a secret a capability needs is
issued by SupraSec, never copied into config, code, or another store. It guards the platform. A security finding
cannot be overruled by an agent seeking release — that is the CISO boundary
(hubs/README.md §2), and it holds for every lane.

SupraSec does not execute jobs, decide when work fires, or carry the
execution context. It decides trust; SupraWho carries the context that trust
decision travels in.

## Ownership (owner decision 2026-12-22)

| Owns                                                                            | Does not own                               |
| ------------------------------------------------------------------------------- | ------------------------------------------ |
| Permission decisions, identity/access policy, credential references and custody | Adapters, data, execution context carriage |

Consumption flow: [`../architecture/enterprise/capability-flow.md`](../architecture/enterprise/capability-flow.md). Provider/broker homes and data modes: [`../architecture/solution/supratap-solution.md`](../architecture/solution/supratap-solution.md).

## 1. Trust contract

1. **Identity is verified, not asserted.** A caller is who its verified
   identity says it is. An asserted identity is not an identity.
2. **Policy is enforced at the door.** Access and membership policy is
   enforced where work enters. A policy checked after the fact is not
   enforcement.
3. **Findings cannot be overruled.** A security finding stands until the
   security owner clears it. No agent — and no other capability — overrides
   a finding to release itself.
4. **Honest status.** SecurityHub and IAAA are live; threat detection and
   containment are incomplete. A guard that does not exist is not claimed.

## 2. Security on main

SecurityHub and IAAA are live: Workers identity/policy enforcement, D1
policy/membership/session/credential/audit state, and secret bindings for
key material. SupraSec is deterministic only (#7385): no agent classes, no
Durable Objects, no SessionStore, no chat/turn logic — the SessionStore
agent was thinned to nothing (every deterministic responsibility extracted
to D1/config) and deleted with no replacement agent. No KV binding is
declared. Threat detection and containment are incomplete.

## 3. Boundaries

- **SupraSec vs SupraWho:** SupraWho carries the validated
  ExecutionContext. SupraSec decides the trust policy (the PDP decision).
  Carrying context is not deciding trust.
- **SupraSec vs SupraPre:** SupraPre refuses on safety invariants.
  SupraSec decides trust policy. A trust decision is not a risk refusal
  and a risk refusal is not a trust decision.
- **SupraSec vs SupraExp:** Sign-in gates every surface. The UX renders
  identity and access state; it never decides it.
- **SupraSec vs SupraVia:** SupraVia admits work through explicit gates.
  SupraSec decides who may enter. Admission without a trust decision is
  not admission.

## 4. Landed vs open

**Landed on main:**

- SecurityHub/IAAA live (identity, membership, policy state, access
  control).
- SupraSec home (`src/supra/suprasec/`, #7666): core families plus
  doors/adapters (#7780) — security route registration and handlers
  live in `doors/`, consumed via `@supra/sec/doors/*`. Security JSON
  doors are under `/api/v2/sec/...` (iaaa, pdp/pep/pip, api-keys,
  admin/service-user, public, broker OAuth, governance/seed-halt);
  legacy `/api/iaaa/*`-style URLs are removed with no aliases.
  Browser/callback paths (`/login`, `/auth/*`, `/.well-known/*`) stay
  canonical, and `GET /api/v2/me` is the one caller-status route.
- **Rename without consumer effect (#7780, owner 2026-12-16;
  registry completion #7877, owner redirect 2026-12-17):** every
  `/api/v2/sec/*` route is a registered operation defined once
  in `doors/operations.ts` (+ `doors/routeOperations.ts`) —
  immutable `operationId` (consumer binding), mutable `name`,
  one zod schema pair, direct in-process handler (MCP never
  wraps HTTP); API door name and MCP tool name both derive from
  the one name in the CFO naming standard (owner approved
  2026-12-16; underscores, not dashes):
  `api_<slug>_<operation>` / `mcp_<slug>_<operation>` — identical
  remainder, underscore separator (here `api_sec_*` /
  `mcp_sec_*`, e.g.
  `api_sec_get_governed_halt` / `mcp_sec_get_governed_halt`;
  API path unchanged under `/api/v2/sec/...`, API door name is
  the OpenAPI operationId). Inventory 2026-12-17: 72 sec routes
  = 70 registered operations (5 security-settings service
  operations + 65 route operations across iaaa, governance,
  pdp/pep/pip, api-keys, admin/service-user, delegations,
  public, broker OAuth) + 2 named exclusions — the deprecated
  `POST /api/v2/sec/iaaa/role-grants/grant|revoke` aliases
  (#6165), which keep serving with no MCP tool. Route-operation
  handler gates (session, tenant/platform admin, PDP, step-up)
  are the enforcement on both surfaces, unchanged; the MCP door
  carries the boundary-resolved caller in-process
  (`doors/callerCarrier.ts`, fail-closed for api-key/bearer-jwt
  principal kinds). Catalogue/metadata derive from the
  registry, no aliases. Rename = change `name` + regenerate,
  consumer source unchanged (pins:
  `tests/suprasec_operation_rename_7780.test.ts`,
  `tests/supra/suprasec/component/registry-parity.generated.contract.small.i2.test.ts`). Gap: the
  platform-wide naming mechanism is CTO #7843 / SupraVia #7845
  (not landed) — this registry is shaped to consume it;
  extracting per-route service functions from the door handlers
  is the named follow-on behind the handler binding.

- Standalone service mode (#7781, extraction PR 3): the same doors
  served alone by a dedicated service entry (own D1 with the security
  tables, zero DO bindings, profile-gated compose service). SupraHub
  consumes it behind a mode switch (`in-process` default; `standalone`
  proxies security paths via the client port, fail-closed 503, plus
  the internal session-resolve door). `src/security/` does not exist.
  Session resolution follows the same switch (#8463):
  `authenticateRequest` in standalone mode resolves through the
  existing `sessionRemoteVerdict` door (login created the session in
  `sechubdb`, so the local store can never read it), fail-closed
  named on transport failure, verdict mapped to `SessionData`
  verbatim; a request already carrying the valid internal token is
  on the authority side and resolves locally (no recursion). The
  root `session_unreadable` redirect logs `core.session_unreadable`
  with candidate count + reason class, and login verifies read-back
  of the created session before any `signed_in` redirect.
  Remaining: non-path SupraHub consumers still import SupraSec
  in-process (execution context, MCP, PDP checks).

**Open:**

- Threat detection and containment incomplete (supralab.md §4). The gap is
  a stated boundary, not a tracked issue in this record.

## Platform qualities, products, and features

This capability is independently configurable through SupraSet and independently
deployable as a platform in a multi-Worker environment by boundary: its products,
features, configuration, records, and deployment seams are named here so it can be
configured, deployed, scaled, secured, reused, and maintained without duplicating
another capability's implementation. Current deployment state remains as stated in
the landed-vs-open section above.

**Complete enumeration scope:** every product surface in this capability's contract
on main is listed below. Finite code/registry lists are enumerated in full. Registry
data rows remain single-sourced in their code/config reader and are enumerated by
that reader's validation, not copied into this document as a second list.

| Product            | Complete features                                | Evidence                                                                                                 |
| ------------------ | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| SecurityHub / IAAA | Identity; access; membership; policy enforcement | Workers identity/policy enforcement; D1 policy/membership/session/credential/audit state; supralab.md §3 |

**Qualities:** loosely coupled through named ports/doors/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.

Commercial doors (Phase B batch 1, #7388): 37 operations live in `src/supra/suprasec/doors/commercialRoutes.ts` behind the barrel, categorized as SupraSec in the catalogue with response projection enforced — rule supravia-SW-9 in [`supraways/supravia-supraway.md`](supraways/supravia-supraway.md), programme state in [`supravia.md`](supravia.md).

## Future technology evaluation (#7736, after extraction)

Existing-only extraction first; the following are evaluation candidates
behind SupraSec ports/adapters, config-switched, default fail-closed —
none is adopted by this record:

| Concern                        | Candidates                                           | Notes                                                                                                                                                                                                                                                   |
| ------------------------------ | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity / IdP                 | **Zitadel** (leading, #7722), Logto comparator       | Sessions, MFA/passkeys, federation OIDC/SAML/SCIM, org/project roles, service accounts. Docker + Postgres; cannot run on Workers — doors validate tokens via oauth4webapi/jose. Keycloak rejected (older tech).                                         |
| Policy-as-code / PDP           | **OPA + Rego**, **Cedar** (AWS, Apache-2.0), OpenFGA | OPA: general policy engine, Rego language, bundle distribution. Cedar: analyzable authorization policies, schema-typed entities. OpenFGA: relationship-based (ReBAC/Zanzibar) tuples. Evaluate one PDP mechanism behind the authz port; do not run two. |
| Policy distribution / PAP sync | **OPAL** (Permit.io, open source)                    | Real-time policy + data updates to OPA/Cedar agents (Pub/Sub, Git-backed PAP). Caveat: Permit.io the hosted/proprietary platform is commercial — only OPAL open-source components are candidates; no proprietary dependency.                            |
| Secrets vault                  | **OpenBao** (Vault fork, MPL-2.0)                    | Broker-token/credential custody replacing custom AES-GCM envelope behind crypto port.                                                                                                                                                                   |
| DID / agent identity           | standards DID library (#5066)                        | did:web persistent / did:key ephemeral.                                                                                                                                                                                                                 |
| Rate limiting / admission      | library/edge adapter (#7720)                         | Per-user/agent/MCP throttles behind throttle port.                                                                                                                                                                                                      |
| Audit                          | ours (hash-chain) + SupraAud                         | Zitadel audit covers identity events only.                                                                                                                                                                                                              |

### PAP / PDP / PEP / PIP mapping (target)

- **PAP** (policy administration): ours — RBAC+FGA policy definition,
  policy-as-code bundles (Rego/Cedar) in Git, OPAL distribution if adopted;
  Zitadel project roles feed it.
- **PDP** (policy decision): ours today (default-deny, delegation, TBAC);
  OPA/Cedar/OpenFGA candidate behind the authz port.
- **PEP** (policy enforcement): ours — API/MCP doors, session gate,
  caller middleware in `doors/`.
- **PIP** (policy information): shared — Zitadel identity attributes
  (store-all, #5160), our membership/subscription/quota data.
- **Authentication**: Zitadel candidate; oauth4webapi + jose stay.

SecHub documents: [plans](../plans/sechub-plans.md) · [architecture](../architecture/domains/security/sechub-architecture.md) · [design](../architecture/solution/sechub-solution.md) · [hub](hubs/sechub.md). Capability document not absorbed (#8003). #CISO-bhdm

## SupraPub one-job wiring (#7884)

Hand Slack MCP command scopes (`slack_send_pre_trade_approval`, `slack_dispatch_transaction_snap`) removed from `MCP_TOOL_SCOPES`; the operations live as SupraPub registry doors `pub_slack_*` under registry authz (#7884). Served MCP total 170.

CSRF: one mechanism — Hono built-in `csrf` middleware at the Worker ingress (`src/api/v2/app.ts`, #7387); the custom double-submit gate is archived at `archive/src/supra/suprasec/core/throttle/csrf.deprecated.ts` with its §10 record in `docs/plans/supraflo-migration-7948-census.md` (#8142), and is no longer a throttle-family occupant in `src/supra/suprasec/registry.ts`.

- #8466: OAuth callback base is APP_BASE_URL configuration only — no silent production fallback (missing fails named at login start); Docker compose defaults APP_BASE_URL to http://localhost:${SUPRAHUB_PORT:-8787}. A session_not_found signed_in redirect clears the dead session_id cookie (pristine-reset stale cookie self-heal); fresh login logs iaaaLogin.session_created (no session internals).
  Snap doors (#8388): static scopes pub_slack_transaction_snap mcp:write
  and slack_send_pre_trade_approval mcp:trade declared in
  mcpPermissionPorts for chat authorization and catalogue grouping.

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

`/api/v2/sec/iaaa/identity-profile/config` reads/writes D1 via
`resolveSupraSec(env)` (`readIdpProfileConfig`/`writeIdpProfileConfig`,
same keys/validator). The prior OrchestratorAgent RPC methods did not
exist and threw at runtime. AGENT_DB unbound -> named 503; audit preserved.

Research DO exit (#8468): research execution is the SupraRes Worker executor; this capability consumes it through doors/ports only, no ResearchAgent DO/binding/Think turn.

## Tenant parent ensure (#8541)

Profile writes ensure the `tenants` parent row first
(`src/data/ensureTenantParent.ts`, insert-or-ignore) so a
login-derived tenant never FK-fails first-run; FK never relaxed.

## Profile door projection (#8556)

The `accountProfile` GET/POST response schema
(`src/supra/suprasec/doors/profileSchemas.ts`, drizzle-zod-derived
from `agentUserProfiles`, #8457) declares the full profile view
(userLogin, nullable fields, tenant, IdP fields, diverged,
provenance); door projection strips undeclared fields, so an
incomplete schema removed userLogin and the client rendered the
generic could-not-load fallback on a 200.
The @supra/sec barrel is the server surface (doors, MCP tools,
adapters) and reaches `node:async_hooks` through the transaction
aspect; importing it from client code crashes the browser at import
time (`AsyncLocalStorage is not a constructor`, blank page after
sign-in — #8328 defect class, regressed via the barrel in #8382).
Client-reachable code imports pure vocabulary only from
`@supra/sec/client` (`src/supra/suprasec/client.ts`:
APPROVED_FREE_QUOTA_FAMILIES, auth-outcome and return-target
helpers), the same mechanism as @supra/pub/client and
@supra/set/client (#8335). Mechanical gate:
`tests/client_graph_no_node_8328.test.ts` walks the value-import
graph from `src/client/main.tsx` and is selected on every `src/`
change by `scripts/ci/select-affected-tests.mjs`. #CAIO-quns

**Screener legacy exit (#7949):** MCP permission ports authorize the conforming `api_screener_*` / `mcp_screener_*` door ids from the one definition (#7949 legacy exit), with persona/audience/scope enforced at the door (PDP).

- #8628: dead SupraSec envPort `orchestratorAgent` accessor deleted (zero consumers; Worker/D1 execution needs no DO binding accessor).

## Broker credential seam home (issue 8042)

The Tastytrade credential store, OAuth session, and account
verification live in `src/supra/suprasec/core/identity/tastytradeOAuth.ts`,
beside the existing broker OAuth identity modules, split
method-by-method from the mixed trading credentials file. Broker
binding (paper/live side, base URL) and config defaults stay in
SupraTap; secrets are encrypted at rest here and only references
leave this capability. Behaviour unchanged; legacy path is a
delegate-only re-export.

**Quota identity reconciliation (#8711):** quota charges stamp
`tenantId=userLogin` (the #2842 partition), while a first-run
canonical `users` row lives under tenant `login:<login>` (#8564) and
may have no `iaaa-alias:login:<login>` row. `D1QuotaPort.ensureQuotaUser`
reconciles the stable `internal_user_id` from that canonical row when
it names exactly one identity, provisioning the quota-tenant master
row with the same id; ambiguous or absent identity still fails closed
(`FAILURE_SCREENER_QUOTA_UNAVAILABLE`), and no identity is ever
invented. The quota partition and ledger FK are unchanged. Evidence:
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
