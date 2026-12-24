# Multi-Tenant Model — Platform Design

Status: design of record for the whole platform. Owner direction 2026-12-17:
this model is documented here so every lane builds to it. Sections marked
**Implemented** are verified in code as of the survey dates cited; sections
marked **Target** are the design every new capability must follow, with the
gap issue named. Nothing in Target may be cited as current behavior.

## 1. Principles

1. **Tenant is the isolation boundary**, not the shared payer. A subscription
   is (user, tenant)-scoped and does not carry across tenants; one shared
   subscription per tenant would be a team plan, a different product.
2. **Identity is minted server-side from the verified session only.** No
   door, handler, or service ever trusts a client-supplied `tenantId` or
   `userId`. A request can only ever name its own session.
3. **One security model (IAAA), no parallel mechanism.** Authorization is
   not designed per route. The route-to-role registry idea is rejected.
4. **Tenant on every row.** Tenant-owned data carries `tenant_id` (and
   `user_id` where user-owned) as foreign keys, third normal form, and
   every service query is scoped by them. There is no unscoped read path.
5. **One door, one check.** Reads/writes go through the owning capability
   service over API/MCP with authorization on each call. Agents hold no
   direct table access and own no deterministic data.
6. **Fail closed.** Unbound data store, unresolvable tenant, or missing
   membership refuses the operation. No anonymous tenant is invented, no
   silent fallback.
7. **Nothing hardcoded.** Tenant lifecycle, retention, quotas, and limits
   are externalized, configurable, and manageable through UX.

## 2. Entities

- **Login** — verified identity string minted by the dispatcher from the
  session. **Implemented** (dispatcher-minted session login; IAAA
  (issuer, subject) maps to a stable internal user id).
- **Tenant** — the isolation boundary a login belongs to through IAAA
  memberships (one login, many tenants, role bindings per membership).
  **Partially implemented:** memberships and role bindings exist; there is
  no tenant table, lifecycle, or offboard flow yet — tenant creation is a
  settings-row write and enumeration is distinct tenant ids across account
  and settings rows (survey 2026-11-25). **Target:** tenant as a first-class
  row with lifecycle (create, suspend, export, delete), owned by the
  platform capability, managed through UX.
- **Account** — one commercial account row per login, carrying its tenant;
  missing row resolves to implicit Free. **Implemented** in the commercial
  surface.
- **Platform** — not an entity: the platform-admin scope in IAAA role
  bindings, tenant-independent by design, plus the platform console.

## 3. Identity and tenant resolution

- **Implemented:** the dispatcher mints the login from the verified
  session; handlers authorize with the commercial/operator gates today.
  `SERVICE_USER_LOGIN` is for unattended/background work only.
- **Gap (verified 2026-11-25, re-verify before building):** tenant
  resolution is deployment-global — the session mints the login, not the
  tenant — so runtime behavior is effectively single-tenant even where the
  data model is multi-tenant. **Target:** tenant resolved server-side from
  the session's memberships on every request, propagated in the one
  validated execution context through API, MCP, agent, schedule, workflow,
  and queue paths. Gap issues: #2856 (tenant isolation, whole product),
  #6194 (isolation enforcement), #6542 (per-tenant platform resources).
- **Target:** IAAA `authorize()` wired as live enforcement on every door,
  replacing per-handler gates by enhancing IAAA, never by inventing a
  parallel mechanism (CISO-owned, #945 follow-up). Until wired, no document
  may claim IAAA enforcement is live.

## 4. Data isolation

- **Implemented (survey 2026-11-25):** tenant-scoped tenant settings;
  tenant-scoped journal behind an enforced tenant-scope binding (adopted by
  the journal and lifecycle adapters); tenant-keyed approved-free quotas;
  money gate refuses cross-tenant billing.
- **Known gaps then:** schedules/goals carried no tenant column; settings
  were key-only with no tenant column; feature flags carried no tenant id;
  no per-tenant rate limiting, quotas, or circuit breakers; one Worker, one
  D1, one R2 — no per-tenant resources or domains. Each gap closes under
  #2856/#6194/#6542 or the owning capability's extraction slice, whichever
  touches the table first — a table being moved to D1 gains its tenant
  scope in the same change.
- **Target for every tenant-owned table:** `tenant_id` FK (plus `user_id`
  where user-owned), composite indexes leading with tenant, service-layer
  scoping on every query, unguessable ids still checked against session
  scope, tenant-scoped retention/export/deletion configurable through UX.
- **Transcripts** follow this model: conversation history lives in D1
  behind the owning capability service, tenant+user scoped on every row
  and query — not in agent Durable Object storage. Owner direction
  2026-12-17.

## 5. Isolation dimensions

Every path, every dimension (#2856 matrix):

- **Tenant:** server-resolved only, never client-supplied.
- **User:** owner-scoped reads within their tenant; user + tenant + run is
  the run identity everywhere.
- **Provider / broker:** per-tenant selection and credentials, never
  shared; provenance stamps the serving provider/broker.
- **Channel:** email, Slack, webhook, cards, docs — every channel verifies
  the recipient belongs to the tenant and the run, renders from the same
  run record; no cross-tenant delivery, no channel bypass.
- **Data:** captures and reports tenant+user scoped; object keys
  namespaced tenant+user+run; no shared cache key or in-memory store.
- **Schedule / workflow / queue:** contexts propagate tenant + user; a
  scheduled run executes under its owner's scope, authorized at creation
  and re-checked at fire.
- **Audit / provenance:** tenant + user + provider + broker + channel on
  every run, delivery, denial, and fallback.
- **Flags:** the flag system of record carries tenant scope; no local or
  test adapter bypasses a production OFF.

## 6. Authorization shape

- Platform-level operations: platform-admin only.
- Tenant-level operations: platform-admin, or that tenant's admin — a
  tenant admin grants nothing in another tenant.
- User-level operations: platform-admin, that tenant's admin, or the user.
- Any user may act for themselves within their tenant, gated by payment
  and/or role where the capability requires it.
- MCP tools carry per-tool scopes; the IAAA role-to-scope mapping is the
  one seam, enhanced in IAAA, not re-invented per server.

## 7. Mechanical proof

Isolation is proven by tests, not asserted by documents:

- Pin tests per capability: a session in tenant A cannot read, list,
  search, update, or delete tenant B data, including by guessing ids.
- Census tests: every tenant-owned table carries tenant scope; every door
  resolves identity from session; no handler reads tenant/user from the
  request body.
- A capability slice that moves a table to D1 adds its isolation pins in
  the same PR.

## 8. What this document is not

- Not evidence that runtime multi-tenancy is complete — see the gaps in
  sections 3–4 and their issues.
- Not a second security model: IAAA is the model; this document states how
  tenancy composes with it platform-wide.
- Capability documents link here instead of restating the model; counts
  and capability placement stay with their owning documents.

## 9. Verified state update (2026-12-17, latest main)

- **Tenant = deployment constant today:** `DEPLOYMENT_DEFAULT_TENANT_ID
  = "primary"` (`src/config/tenantDefaults.ts`, #5039), overridable only
  by the deployment env `IAAA_TENANT_ID` — not resolved per session.
  Runtime behavior is single-tenant until section 3's target lands.
- **Schedules:** the schedule schema carries a `tenant_id` column that
  no operational read scopes by yet (dead schema) — target: SupraTik
  scopes every schedule read/write by the session-resolved tenant, or
  the column is removed; a column that looks like isolation but is not
  enforced is worse than none.
- **IAAA live, narrow:** IAAA identity/session and membership surfaces
  are live (including the `/api/v2/sec/*` operation registry, #7881);
  `authorize()` as uniform live enforcement on every door is still the
  target in section 3, with per-handler gates carrying enforcement
  today. Do not cite IAAA as fully enforcing.
- **Tokens / sign impersonation gap (CISO-owned):** token minting and
  sign/impersonation paths are not yet tenant-scoped end to end; until
  CISO closes that gap, no capability may mint or sign across tenants
  and every such path must fail closed on tenant mismatch.
