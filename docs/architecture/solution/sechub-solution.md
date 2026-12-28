---
type: design
hub: sechub
owner: CISO-bhdm
status: active
version: 1.0.0
date: 2026-12-20
standards: [TOGAF-10, C4, UML-2.5, BPMN-2.0, OpenAPI-3.1, OWASP-ASVS]
links:
  master-entry: ../../index.md
  plans: ../../plans/sechub-plans.md
  architecture: ../security/sechub-architecture.md
  hub: ../../supra/hubs/sechub.md
  adr: ../adr/security/
issue: "#8003"
---

# SecHub — Design

Design is separate from architecture:
[sechub-architecture.md](../domains/security/sechub-architecture.md) states what
exists and its boundaries; this document states how it is realized.
Anything designed here that the architecture does not sanction is named
as a gap, not silently built. The plan, census, and binding current
truth are in [sechub-plans.md](../../plans/sechub-plans.md) §2 — in
particular: **SecHub is not deployed** (profile-gated off, #7914;
SupraHub is the only running hub), **no extraction until the owner
authorizes it**, **fix SupraHub first**, **one owner per table, no
projections** (#7911), **SessionStore DO removed** (deterministic only),
**72 routes / 70 operations** as `api_sec_<operation>` /
`mcp_sec_<operation>`, **#7924 file-only**, **#7925 design only**,
**discuss after each PR**.

This document consolidates 19 design sources into capability chapters
(§3.1–§3.19), each citing its archived source (path-mirrored under
`archive/docs/architecture/domains/security/`). Where a source describes
SessionStore-DO mechanics, login-keyed state, or a deployed standalone
SecHub, the invariant is kept and the mechanism is restated in current
form (D1 behind ports, internal-id keying, inside SupraHub); the source
remains history.

## 1. Purpose and scope

Realize the SecHub architecture: identity, sessions, membership,
authorization, credentials/custody, throttle/quota, audit, context, and
verification as deterministic services inside SupraHub today, consumed
through registry-defined doors, drivable by a future thin SecAgent over
MCP with no code change. Existing-only transformation: nothing new is
added by consolidation; proposed-but-unbuilt items (welcome/daily email,
detection/response, real DIDs, spec-based registry) are labeled proposed
where they appear.

## 2. Components, interfaces, schemas, and data design

### 2.1 Components

- One responsibility per component/file; homes, barrels/aliases,
  ports-only boundaries; split/move-on-touch; libraries/frameworks over
  custom code. Deterministic work never runs in a Durable Object; agents
  are thin think wrappers owning no data/logic/config/doors.
- Portable core over ports, thin adapters: identity-provider port
  (adapter per provider), `PolicyDecisionPoint` port, `PolicyProvider`
  port, PIP `AttributeProvider` port, audit port, context port
  (SupraWho), credential-custody port. Cloud-native but cloud-agnostic:
  no direct Cloudflare infrastructure in application code.
- Homes: SupraSec has one home only; security JSON doors register only
  from the SupraSec doors home under `/api/v2/sec/...`; capability
  documents are linked, not absorbed.

### 2.2 Interfaces and doors

- Operation registry: immutable `operationId` is the consumer binding;
  name is a mutable label; one field-level zod schema → API + MCP
  input/output. API/MCP names carry the exact same operation string
  after the prefix (`api_sec_<operation>` / `mcp_sec_<operation>`,
  underscores, slug `sec`). Direct service handler; no
  command/intermediary; MCP never wraps HTTP.
- Registry truth: 72 routes = 70 operations + 2 deprecated aliases
  (#7881; exit #6165). Consumers bind by `operationId` via the generated
  typed client/catalogue (`platformApiClient` /
  `createPlatformApiClient()`, not Hono RPC `hc`), never literal
  path/tool name — renaming either surface affects no consumer.
- Per operation, the registry/spec must carry (today in part; #7925
  design completes it): resource/action/method, request/response schema,
  errors, auth scope/step-up, pagination, idempotency,
  versioning/deprecation, examples/content-types, audit/rate-limit/
  quota, MCP annotations/outputSchema/structuredContent/isError.
  Standards: OpenAPI 3.1, MCP 2025-11-25, Google AIP, RFC 9110.
  Platform-wide naming mechanism is CTO #7843 / SupraVia #7845; SupraSec
  consumes it.
- Known defect, file-only (#7924): five settings operations documented
  in Scalar 404 at runtime (routes mounted only on the OpenAPI app,
  never in platformApp dispatch); MCP Explorer catalogue payload
  invalid. No build is authorized by this document; doors are claimed
  only from runtime evidence.

### 2.3 Schemas (conceptual contracts)

| Contract | Shape (essentials) | Rules |
|---|---|---|
| Identity binding | `(issuer, subject) → internalUserId`, IDP attributes stored access-controlled | Email/login never identity; GitHub binds numeric id |
| Session | `internalUserId`, `providerIssuer`, `providerSubject`, `authTimeMs`, `sessionVersion`, `createdAt`, `firstCreatedAt`, activity timestamp | Fresh-read validation; values §3.14 |
| PDP request/decision | Plain-data request → decision + obligations | JSON-serializable by construction, test-pinned; default-deny |
| Policy snapshot | Version + permissions + role grants as JSON | Validated parse; invalid fails closed to compiled, visibly |
| Role grant | Principal, role, tenant scope, granter, timestamps | `role:assign` required; real granter recorded |
| Service token | `svc_token`, scoped roles, expiry, revocation state | §3.13; never a user session substitute |
| Audit event | Actor, action, target, outcome, timestamp, hash-chain link | Append-only; serialized append; fail-visible bound |
| Execution context | Who / by whom / for whom / scope, resolved once, carried | One platform context; SupraWho carrier, SupraSec decides |
| Quota counter | Principal, pool, window, count, override | §3.15/§3.17; fail-closed enforcement |

### 2.4 Data design

Logical/physical ERD trace to the conceptual ERD in the architecture
document §5 and to the Drizzle schema (truth; drizzle-kit generate only;
no hand-written migrations; no runtime DDL; no DO-to-D1 migration).
One owner per table; non-owners via doors only; no projections; batch
writes; inline Drizzle only in adapters behind ports. All 36 former
SecHub table copies are the defect pattern: a table copied into another
hub is a second owner, and a second owner is drift with a schema.

## 3. Capability chapters

### 3.1 Agent access management (#2171)

Agent identity is explicit (never a shared token or synthetic identity
where a real one exists; remaining shared-token paths are stated, not
hidden). Grant model: bounded delegation as intersection of delegator
and agent bounds; proposer ≠ approver; agent work session-gated under
the acting admin. Enforcement points are implemented at dispatch and
invocation; enforcement mode is a platform-only switch (never
caller-choosable; never either/or — configurable, default fail-closed).
Revocation propagation bounds are stated per path; every agent action is
audited with real attribution. Residuals are carried with reasons.
Agent DID today is a custom unregistered `did:agent:openaimp:*` label
with no key material — an overclaim; the real layer is agent access
control, and #5066 implements real DIDs (did:web persistent / did:key
ephemeral). Implement, never delete the mention.

*Source: `archive/docs/architecture/domains/security/agent-access-2171.md`.*

### 3.2 Sign in with Apple (#2686)

Apple is factory options on the generic provider path, not a parallel
path. Deltas: no userinfo endpoint (profile from the ID token); nonce
bound to the login attempt's state; response mode query, not form_post;
client secret minted per exchange, never stored. Private email relay is
safe by construction because email is never identity (§2.3). Revocation:
nothing to revoke by construction (no stored Apple credential).
Client-secret rotation names who rotates what. Enablement is ordered
owner steps, separate from shipping code; out-of-scope items are later
slices, not built work. Fail-closed tests precede enablement (§3.9).

*Source: `archive/docs/architecture/domains/security/apple-login-2686.md`.*

### 3.3 Admin bootstrap, genesis, and stranded-grant recovery

Bootstrap primitives: configuration bootstrap accounts must always work
and remain active; the bootstrap parser rejects pasted logins (identity
is (issuer, subject), GitHub numeric id). Genesis is a one-time atomic
claim (#1756) with marker hygiene; the October 2026 stranded-grant
incident produced two authorized fixes (genesis marker reset in code
#1208; repair migration #1210), each no-oping if the other fixed it,
with stated interaction/ordering. A corrected claim is recorded so it is
not repeated. Diagnostics playbook: check binding, genesis marker,
grants, and session wiring in that order before touching policy. Rules
for future admin changes: one admin-creation path (#6165), atomicity,
idempotent repair, never self-service platform-admin.

*Source: `archive/docs/architecture/domains/security/iaaa-admin-bootstrap-genesis.md`.*

### 3.4 IAAA admin UI (read-only v1, #945)

The panel shows identity/membership/session state from existing durable
records only. Gating is server-side, never client-side only; the UI
hiding a control is not enforcement. Read-only limitation is deliberate:
mutations arrive later through the same gates as every other door, with
step-up and audit. Store limitations explain what the panel can and
cannot show (no list-all membership enumeration — least-privilege by
construction). V2 is a tabbed endpoint/event explorer, read-only, same
gate. Extension rule: new admin capability = new registry operation +
PDP permission + audit, then UI.

*Source: `archive/docs/architecture/domains/security/iaaa-admin-ui.md`.*

### 3.5 GitHub end-to-end defaults (#945)

Worked onboarding example: tenant, bootstrap, and PDP gates wired end to
end, all gated, best-effort only where stated (best-effort never applies
to enforcement). Gated routes name their permissions; defaults chosen are
recorded with reasons; activation is ordered (ship code → configure →
enable → verify live). Owner-decided items are listed as not decided by
the slice. GitHub identity binds the numeric user id; login rename/
recycling cannot inherit identity or grants.

*Source: `archive/docs/architecture/domains/security/iaaa-github-end-to-end-defaults.md`.*

### 3.6 Google login defaults (#945)

Worked OIDC example on the generic factory. Identity/session mapping is
read first: (issuer, subject) binding; email is legacy login key only in
the historical design and fails closed if missing/unverified — current
truth stores all IDP attributes access-controlled (#5160) and keys on
nothing but (issuer, subject). Defaults, credential setup (owner steps;
no secret invented in docs), and owner-decided remainders are recorded.
The former known limitation was resolved by #1759 (§3.8).

*Source: `archive/docs/architecture/domains/security/iaaa-google-defaults.md`.*

### 3.7 Lifecycle wiring (#1758)

What was unwired is wired: session registry, offboard + verify
(revoke → verify fully revoked → checklist), routes in one block, panel
surfaces. Security decisions to read before extending: revocation never
gated; verification is a check, not an assumption; interrupted offboard
resumes; audit evidence is never deleted by lifecycle operations. Named
residuals are explicit, not silent. Tests pin wiring, bounds, and
fail-closed behavior (§8).

*Source: `archive/docs/architecture/domains/security/iaaa-lifecycle-wiring-1758.md`.*

### 3.8 Login-key cutover (#1759)

Decision: alias-forever + dual-read. Copy-cutover was rejected because
Durable Object names cannot be renamed and a copy can orphan in-flight
state; with the SessionStore DO now removed, the surviving invariants
are: internal-id key first, alias-login key second for tokens
(identity-aware dual-read); provider-neutral DID helpers
(`getLoginDid`, `getSessionDid`, `getDisplayUserDid`) so no surface
mints provider-shaped identity; onboarding checklist §7 files follow-ups
before enablement. Evidence and named residuals (dispatch sites not yet
on the resolver, login-keyed hot paths) are bounded, not hidden.
Out of scope is deliberate and listed.

*Source: `archive/docs/architecture/domains/security/iaaa-login-key-cutover-1759.md`.*

### 3.9 Provider onboarding checklist (#945)

Decide the subject before writing code. OIDC/authorization-code
provider: one factory call (endpoints + env names + scope). Non-OIDC:
implement `LoginProvider`. Fail-closed tests first (mocked fetch, fake
credentials): unknown/unlisted/wiring-off provider = 403, missing
subject = login failure, unverified email never identity. Docs in the
same PR; enablement is a separate step from shipping code; known
limitations file their follow-up before enablement (#1759 pattern).
Flexibility is deliberate: providers are plugins; routes are generic;
no bespoke route sets.

*Source: `archive/docs/architecture/domains/security/iaaa-provider-onboarding.md`.*

### 3.10 Logged-in users admin surface (#2836)

Endpoints read existing durable records only — no new tracking store.
The count's honesty rule: a number is quoted only with its definition
(active sessions vs distinct users vs window); a failed load never
presents as empty. Access control is enforced at the gates, not by the
UI. Revocation bound follows the #1750 session-revocation target.
Privacy: admin visibility is gated, audited, and minimal; a user's
internal id is disclosed only to its own session outside admin doors.

*Source: `archive/docs/architecture/domains/security/logged-in-users-2836.md`.*

### 3.11 Policy proposals — PAP editor (#2838)

Approval-gated policy administration: propose → review → approve →
publish snapshot; proposer ≠ approver; every transition audited.
Delivery boundary: adopting a promoted snapshot is a platform
configuration act (§2.2, architecture §7.2) — invalid snapshot fails
closed to compiled policy, visibly. No runtime editor writes policy
directly. Carried question (undecided, not silently expanded) stays
named until the owner decides it.

*Source: `archive/docs/architecture/domains/security/policy-proposals-2838.md`.*

### 3.12 Human role grants (#2688)

Shared role model with service tokens (§3.13): one role/permission
vocabulary for humans and services. Grant semantics include the
platform-admin limit (tenant admin cannot grant platform privileges;
platform-admin grant requires step-up, §3.16). Endpoints are
session-wired: 401 unauthenticated, 403 legacy sessions. Bootstrap of
the first platform admin is owner-controlled, never self-service
(§3.3). UX shows real granter and scope; residuals named, not hidden.

*Source: `archive/docs/architecture/domains/security/role-grants-2688.md`.*

### 3.13 Service tokens (#2681)

`svc_token` is a scoped service identity — not a user session, not an
API key, not a shared secret. Mechanism: issuance with role scope,
verification at the door, expiry, revocation, audit of issuance/use/
revocation. V1 consumer proves the path end to end. Shared role model
consumed by §3.12. Provisioning UX is admin-gated with step-up.
Orchestrator address migration rode the same issue; residuals (paths
still on shared tokens) are named with their migration bound.

*Source: `archive/docs/architecture/domains/security/service-tokens-2681.md`.*

### 3.14 Session values (#3113, #945 Q5 settlement)

Settled values; all live in `config/session-limits.json` typed by the
session-limits module — no session module hardcodes a duration:

| Value | Settlement |
|---|---|
| Absolute TTL | 7 days (604800 s), sliding on authenticated navigation |
| Renew window | 2 days (172800 s); same session id re-issued, tabs stay valid |
| Maximum lifetime cap | 30 days from first login (2592000 s), re-checked every validation |
| Cookie Max-Age | 7 days, matching absolute TTL |
| Idle window | 8 hours (owner override of CISO 30-minute default), override clamped [5 min, 7 days], fresh-read enforced |
| Touch interval | 300 s |
| In-isolate cache | 60 s positive / 10 s negative / 2,000 entries; cache decides wired-or-not only, never enforcement |
| OAuth state | 10 minutes, 60 s future skew |
| Session-cookie candidates | 8, deduplicated, header order (request cannot fan out reads) |
| Concurrent cap | 10 active sessions per user, oldest-out (#2840) |

CSRF: double-submit token; state-changing methods with a session cookie
require the header; exempt paths enumerated; client migration lands
with the gate; residual stated honestly. Rotation triggers (8 sites,
all after success): acting session re-issued, other browsers noted;
auth-method change rotates. Login/logout delete every cookie candidate;
landing/login/app-shell HTML is `Cache-Control: no-store` so a cached
signed-out document never reads as a sign-out. Tolerances are stated as
tolerances, not exactness claims.

*Source: `archive/docs/architecture/domains/security/session-values-3113.md`.*

### 3.15 Sessions, runs, and quota (#2840)

Per-user session cap 10 active, oldest-out (§3.14). Runs across multiple
logins follow a per-kind matrix (which login's identity, tenant, and
budget a run carries — never ambient). Quota: platform quota is a
resource bound, not a user punishment (historical SessionStore/DO
free-tier base #1819; current mechanism D1 — the bound and its
measurement lineage remain, the DO does not). Run budgets
(`budgetCents`) are pinned per kind. Privacy: quota visibility is own-
account by default. Carried items are not built here and not claimed.
#7173 quotas verification/§15/close remains open (plans §5).

*Source: `archive/docs/architecture/domains/security/sessions-runs-quota-2840.md`.*

### 3.16 Step-up windows (#3102, #945 Q4)

Freshness windows per action class: 5 minutes for privileged role
assignment and integration-credential management (API-key mint is the
live example); 15-minute default for sensitive operations; windows are
configuration, settled values, not per-route invention. Legacy-session
rule settled: no `authTimeMs` = fail closed. Enforcement map applies
with wiring ON only — wiring state is platform-controlled, never
caller-chosen. Deliberately-not-gated operations are listed with
reasons, not dropped.

*Source: `archive/docs/architecture/domains/security/step-up-windows-3102.md`.*

### 3.17 User request quota (#2842)

Phase-0 enumeration verified from code before design: what counts, where
it is counted, what it costs. Pool, windows, and values are
configuration; counting is at the enforcement point (not the edge, not
the client); responses are explicit (429 with retry semantics, never
silent degradation). Visibility and overrides: users see their own
quota; overrides are admin-gated and audited. Implementation map names
the counting/enforcement seams. Privacy and carried items stated.
Rate-limiting program shape (MCP #5047, A2A #5048, per-user adaptive
#5051) remains filed work, not claimed built.

*Source: `archive/docs/architecture/domains/security/user-request-quota-2842.md`.*

### 3.18 E*TRADE security flow

One app credential, one token per user: per-user 3-legged OAuth 1.0a
linking; signing in links nothing by itself. Per-request authentication
picks the caller's own token by internal identity (dual-read §3.8);
authorization gating is IAAA PDP (`integration:connect` pattern,
architecture §7.2). Known key fragility (login-keyed state) is bounded
by §3.8 residuals. The legacy exception — `default_trader` process-wide
static pair — is named, bounded, and tracked for removal via explicit
service identity (#1066 Phases A–C); life after it gives every flow its
own identity. What this design does not claim is listed: no user trades
on another's token, ever, including during migration.

*Source: `archive/docs/architecture/domains/security/etrade.md`.*

### 3.19 Email communications

Verified today: trading-channel email exists; welcome email, daily
digest, preferences/opt-out, and deactivation coupling do **not** exist
— verified absences, stated before proposals. Proposed (not built):
welcome on sign-up, daily emails after sign-up, notification preferences
and opt-out, deactivation coupling to lifecycle (§3.7). Building this
requires identity-safe addressing (email is an attribute, never
identity), opt-out honored before send, per-user destination rules, and
audit. Proposal scope is not authorization; owner direction required.
The owner's email is never read, searched, or triaged by this lane.

*Source: `archive/docs/architecture/domains/security/email-communications.md`.*

### 3.20 SupraAud design (chapter)

Canonical store: append-only, hash-chained, serialized append, bounded
fail-visible (`AUDIT_STORE_FULL` instead of deleting evidence), chain
verification as a runnable check. Write and read doors move together
(#5264). Taxonomy corrected in one place; near-duplicates recorded as
not-duplicates with reasons. Retention/tamper response: open owner
decision. Capability detail: `docs/supra/supraaud.md` (linked, not
absorbed).

*Source: architecture §7.8; `archive/docs/architecture/domains/security/audit-canonical-store-5084.md`.*

### 3.21 SupraWho design (chapter)

One platform context: resolved once (`resolvePlatformContext`), carried
as `ExecutionContext`, read by handlers — adoption gaps named in
architecture §7.10 (handlers barely read it, observe-not-enforce, roles
not carried, re-lookups remain). SupraWho is a skeleton today;
`seedingAccess` relocates to SupraSec PDP `seeding:trigger`. File-only
items #7919/#7920/#7921 under #7682; no build unprompted. Capability
detail: `docs/supra/suprawho.md`.

*Source: architecture §7.10; plans §2.7.*

### 3.22 SupraIVV design (chapter)

Selective suites, census/pin tests, preflight checklist, nightly
verdicts; measured mode reported per PR (full-mode rate, never
mechanism-as-outcome). Pins enforce what rules state: registry shape,
door runtime presence, deep-import census, documentation census.
Capability detail: `docs/supra/supraivv.md`.

*Source: architecture §7.11.*

## 4. Behavior and flows

```mermaid
sequenceDiagram
  actor U as User
  participant IDP as Identity provider (port)
  participant SEC as SupraSec (in SupraHub)
  participant PDP as PDP
  participant AUD as SupraAud
  U->>SEC: GET /auth/login/<providerId>
  SEC->>IDP: authorization request (state, nonce)
  IDP-->>SEC: callback (code)
  SEC->>IDP: token exchange
  IDP-->>SEC: ID token (issuer, subject, attributes)
  SEC->>SEC: bind (issuer, subject) → internal id; store IDP attributes
  SEC->>SEC: bootstrap-on-login / membership resolution
  SEC-->>U: session cookie (7d, §3.14)
  U->>SEC: request + session cookie
  SEC->>SEC: fresh-read validation, idle + cap check
  SEC->>PDP: decision request (plain data)
  PDP-->>SEC: allow/deny + obligations (default-deny)
  SEC->>AUD: audit event (hash-chained append)
  SEC-->>U: response or observable 403
```

```mermaid
sequenceDiagram
  actor A as Admin
  participant SEC as SupraSec
  participant AUD as SupraAud
  A->>SEC: revokePrincipal(target) [never gated]
  SEC->>SEC: revoke sessions, grants, tokens
  SEC->>SEC: isPrincipalFullyRevoked(target) [check, not assumption]
  alt fully revoked
    SEC->>AUD: offboard checklist complete
  else residual found
    SEC-->>A: named residual, fail visible
  end
```

```mermaid
sequenceDiagram
  participant C as Consumer (hub/service/agent)
  participant D as Door api_sec_* / mcp_sec_*
  participant S as Shared service
  participant PDP as PDP
  C->>D: operationId-bound call (session / svc_token / API key)
  D->>D: zod validation (one schema, both transports)
  D->>PDP: authorize (scope, step-up, quota)
  PDP-->>D: verdict
  alt allowed
    D->>S: execute (direct handler, no intermediary)
    S-->>C: structured result
  else denied / SecHub unreachable
    D-->>C: fail closed, observable deny
  end
```

State machines: session (issued → active → renewed/rotated → idle-
expired / capped / revoked), grant (proposed → approved → active →
revoked/expired), policy snapshot (proposed → approved → published →
superseded), broker link (unlinked → linking → linked → revoked).
Every transition is audited; revocation transitions are never gated.

## 5. Configuration

Never either/or: both paths behind config switches, default fail-closed,
platform-controlled, no caller input path. Configuration homes:
`config/session-limits.json` (all session/auth windows, §3.14); provider
registry + env-key names (secrets by reference, never values in docs);
PDP policy source (`code` | `snapshot`, invalid fails closed to compiled
visibly); enforcement-mode switches (agent access §3.1, wiring state);
quota pools/windows/overrides (§3.15/§3.17); SecHub compose profile
(off by default, #7914 — re-enable gated on #7911 and owner
authorization). No hardcoded durations, limits, or credentials in code;
vars externalized. Bootstrap accounts in configuration must always work
and remain active.

## 6. Failure, retry, and timeout behavior

- Uncertain state → observable deny (403/throw/log), never silent
  fallback to a weaker path, another provider, or compiled-anything
  without visibility.
- SecHub unreachable → consumers fail closed.
- Corrupt membership/policy/session records → throw/deny, never
  "proceed anyway"; index-write failure fails the whole grant.
- Audit store full → `AUDIT_STORE_FULL`, fail visible; evidence is never
  deleted to make room.
- Interrupted offboard/revocation → resumable checklist; verification
  re-run, not assumed.
- Duplicate session cookies → bounded candidate resolution (§3.14);
  logout deletes every candidate.
- Timeouts/retries: idempotent operations declare it in the registry
  spec (#7925 design); non-idempotent operations never auto-retry
  across a verdict boundary. Quota exhaustion → explicit 429 semantics.
- Documented-not-working (#7924) → file-only until owner directs build;
  runtime pins, not docs, claim doors.

## 7. Security design

Default-deny PDP with obligations; step-up freshness (§3.16); CSRF
double-submit (§3.14); fresh-read session validation; least-privilege
read paths; bounded delegation intersection; proposer ≠ approver;
revocation never gated; hash-chained audit; secrets issued scoped via
port, rotated on cadence + events (architecture §7.9); prompt-injection
isolation and NLQ allowlist at LLM boundaries; errors that do not leak.
OWASP ASVS mapping is by control mechanism, not badge: authentication,
session management, access control, validation, and logging chapters map
to §3.14/§3.16, §3.12/§3.13, §2.2, and §3.20 respectively. Detection/
response (#3765) is not built and is not claimed.

## 8. Testing and verification

- Fail-closed tests first for providers, gates, and switches (mocked
  fetch, fake credentials); conformance suites pin PDP port shape,
  snapshot parse, gateway byte-identical responses, session values, and
  registry shape (72 routes / 70 operations).
- Census/pin suites (SupraIVV): deep imports, door runtime presence,
  documentation census (69 = 35 + 32 + 1 + 1), zero stale pointers after
  archive/move.
- Live verification in the owner's Chrome: run endpoints through Scalar
  and MCP through Explorer — opening tabs is not running them. Local
  proven ≠ production proven; merged ≠ live.
- Tier 1 (`scripts/supraops/verify/verify-tier1.sh`) and full suite in CI shard
  configuration before push; draft first, ready only when CI green on
  the pushed head; red blocks merge until the failing test is named and
  proven pre-existing on pristine main. Discuss after each PR.

---

*SecHub design — consolidates 19 sources, cited per chapter.
Issue #8003. #CISO-bhdm*
