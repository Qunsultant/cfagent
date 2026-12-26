---
type: architecture
hub: sechub
owner: CISO-bhdm
status: active
version: 1.0.0
date: 2026-12-20
standards: [TOGAF-10, C4, ArchiMate-3.2, ISO-27001, NIST-CSF]
links:
  master-entry: ../../index.md
  plans: ../../plans/sechub-plans.md
  design: ../design/sechub-design.md
  hub: ../../supra/hubs/sechub.md
  adr: ../adr/security/
issue: "#8003"
---

# SecHub — Architecture

Architecture and design are separate documents. This document states what
exists, its boundaries, ownership, and principles;
[sechub-design.md](../../solution/sechub-solution.md) states how it is realized.
The plan and census are in [sechub-plans.md](../../../plans/sechub-plans.md).
Capability detail lives in the capability documents
(`docs/supra/suprasec.md`, `supraaud.md`, `suprawho.md`, `supraivv.md`)
and is linked, not absorbed.

This document consolidates 16 architecture sources. Each section cites its
archived source (path-mirrored under `archive/docs/architecture/domains/security/`
after consolidation). Where a source describes a state that no longer
exists — a SessionStore Durable Object, a deployed standalone SecHub,
login-keyed identity — this document states current truth and the source
remains history. Current truth is defined once in
[sechub-plans.md](../../../plans/sechub-plans.md) §2 and applied throughout:
**SecHub is not deployed** (profile-gated off, #7914; SupraHub is the only
running hub), **no extraction until the owner authorizes it**, **fix
SupraHub first**, **one owner per table, no projections** (#7911),
**#7924 file-only**, **#7925 design only**, **discuss after each PR**.

## 1. Purpose and scope

Business purpose: SecHub decides trust for the whole platform and keeps
the audit record that proves those decisions. Every other hub consumes
security through doors; no hub reaches into its internals, and no security
logic lives outside it. A security finding cannot be overruled by an agent
seeking release — that is the CISO boundary, and it holds for every lane.

Technical purpose: identity, sessions, membership, authorization
(RBAC+FGA PDP, default-deny), throttle/quota, crypto, broker-credential
custody, audit, identity-context carriage, and independent verification —
deterministic only. SupraSec contains no agent classes, no Durable
Objects, no SessionStore, and no chat/turn logic; anything agentic is
thinned out to nothing (deterministic ownership extracted into SupraSec)
and deprecated in place, never moved into SupraSec. A future thin
SecAgent (#7721) drives the same operations over MCP with no code change:
the agent owns chat, SecHub owns operations.

- **Specialization:** the specific problem is platform trust — who is
  calling, whether they may do this, under what bounds, and what record
  proves it — solved once, in one home, for every consumer.
- **Generalization:** the mechanism (registry-defined operations,
  `api_sec_`/`mcp_sec_` doors over shared services, one schema → API+MCP,
  one owner per table, doors only) is the platform pattern every hub
  consumes uniformly, so improving it improves every consumer without
  changing any of them.

Scope in: the four SecHub capabilities (§4), their doors (§9), their data
ownership (§5), and the security posture (§3, §10). Scope out: job
execution and scheduling (SupraExe/SupraTik), safety-invariant refusal
(SupraPre — a trust decision is not a risk refusal), trading/broker
business logic (credential custody is in scope; trading is not), and any
capability document's detail (linked, not absorbed).

*Source: `archive/docs/architecture/domains/security/design.md` (folder map,
superseded by the hub documents); `docs/supra/hubs/sechub.md`.*

## 2. Boundaries and ownership

| Boundary | Rule |
|---|---|
| SecHub ↔ consuming hubs | Doors only (V2 API + MCP over shared services). No deep imports, no direct table reads, no copied security logic in consumers. |
| SupraSec ↔ SupraWho | SupraWho carries the validated execution context (who / by whom / for whom / scope), identity-context only, consumed via port. SupraSec decides allowed (PDP). Carrying context is not deciding trust. Audit goes via SupraAud. |
| SupraSec ↔ SupraAud | SupraSec decides and acts; SupraAud owns the audit store, hash-chain integrity, vault, and reporting. Separated because retention, integrity, and read patterns differ from live security operations. Audit write and read move together (#5264). |
| SupraSec ↔ SupraPre | SupraPre refuses on safety invariants; SupraSec decides trust policy. Neither substitutes for the other. |
| SecHub ↔ identity providers | Authentication only, behind ports/adapters (adapter per provider; Zitadel leading, Logto comparator, #7722). The provider is replaceable without touching consumers. #7736 (Zitadel integration) is explicitly no work yet. |
| SecHub ↔ agents | Agents are thin think wrappers over deterministic APIs/MCPs, owning no data/logic/config/doors. Bounded delegation is an intersection, never a union; proposer ≠ approver. |
| Deployment boundary | SupraHub is the only running hub. SecHub standalone is profile-gated off (#7914) and is not independently deployable today: no per-request verdict door, consumers not yet on doors, all 36 SecHub tables were shared copies of SupraHub tables. Independent deployment is a future, owner-authorized state (§12), not a current claim. |

Ownership: CISO-bhdm owns SecHub and SupraSec (one home only), SupraAud,
SupraWho (owner-ratified to CISO/SecHub 2026-12-15), and SupraIVV (#7770).
Material risk acceptance stays with Mubasher, the human CEO/owner and
security-accountable executive. This architecture grants no credentials,
customer-record access, intrusive-testing permission, or authority to
change production systems.

Known boundary gaps, stated not hidden: deep-import rule is written
(barrel/`@supra/*` only) but bypassed in places (missing barrel exports,
lint glob misses sibling-relative imports, census ratchet #7728 not
landed, changed-files-only lint; ~210 relative cross-capability deep
imports measured 2026-12-17). A rule without a mechanism is a named
failure: where defined, what enforces it, file the fix.

*Source: `archive/docs/architecture/domains/security/design.md`;
`docs/supra/hubs/sechub.md`; `docs/supra/suprasec.md`.*

## 3. Principles

1. **Default deny, fail closed.** No rule means no access; every
   uncertain state resolves to "no", observably (403, throw, log) —
   never a silent fallback. Unknown provider ids, wiring-off, missing
   `authTimeMs` at a step-up gate, corrupt membership records, missing
   bootstrap tenant: all deny.
2. **Identity is (issuer, subject)** — never an email, never a login.
   Email is a stored, access-controlled IDP attribute (#5160) with
   exact-match lookup; no flow keys on it. GitHub sessions bind the
   numeric user id; a renamed/recycled login can never inherit identity.
3. **Never trust a session alone.** Enforcement re-validates on fresh
   reads and enforces idle expiry at the enforcement point, not the
   edge. A stolen cookie buys at most the idle window.
4. **Least privilege at the boundary that matters.** Tenant admins hold
   all permissions inside a tenant and cannot grant platform privileges.
   Delegation intersects. Grants require `role:assign`, are checked per
   binding, and record the real granter. Read paths are least-privilege
   by construction (no list-all membership API).
5. **Revocation is never gated.** The escape hatch must work even when
   policy would say no. Revoke, verify revocation, offboard — in that
   order, with the check, not the assumption.
6. **Assume breach: audit, rotate, revoke.** Append-only hash-chained
   audit, verified not trusted; sessions and credentials rotate;
   step-up re-proves freshness where a stale session is most dangerous.
7. **One app credential, one token per user.** No user acts on another
   user's token; signing in links nothing by itself.
8. **Never either/or — always configurable.** Both paths behind a config
   switch, default fail-closed; a caller never disables its own
   enforcement; enforcement switches are platform-controlled with no
   caller input path.
9. **Deterministic only; no DOs for deterministic work.** Portable core
   over ports, thin adapters; cloud-native but cloud-agnostic; no
   runtime DDL; libraries/frameworks over custom code; build once,
   consume uniformly.
10. **Gaps are documented, not hidden.** A control that is open,
    unverified, or legacy says so here. Documented is not working:
    doors are claimed only from runtime evidence.
11. **One owner per table; doors only; no projections** (#7911). The
    same information never lives in multiple places.
12. **Rename without consumer effect.** Immutable `operationId` is the
    consumer binding; name is a mutable label; consumers use the
    generated typed client/catalogue, never literal paths/tool names.

*Source: `archive/docs/architecture/domains/security/zero-trust.md`;
`archive/docs/architecture/domains/security/design.md` §3.*

## 4. Business domain — capability map and catalog

```mermaid
flowchart TB
  subgraph SecHub["SecHub (not deployed standalone; inside SupraHub)"]
    SEC["SupraSec<br/>identity · sessions · membership<br/>PDP · throttle · crypto · custody"]
    AUD["SupraAud<br/>audit store · hash chain<br/>vault · reporting"]
    WHO["SupraWho<br/>validated execution context<br/>identity-context only, via port"]
    IVV["SupraIVV<br/>independent verification<br/>suites · pins · preflight"]
  end
  HUBS["Other hubs / capabilities"] -->|"doors only: api_sec_* / mcp_sec_*"| SEC
  HUBS -->|"audit write/read doors"| AUD
  WHO -->|"who"| SEC
  SEC -->|"allowed / denied + obligations"| HUBS
  SEC -->|"security events"| AUD
  IVV -.->|"verifies"| SEC
  IVV -.->|"verifies"| AUD
  IDP["Identity providers<br/>(behind port/adapters)"] --> SEC
```

| Capability | Owns | Document |
|---|---|---|
| SupraSec | Identity, sessions, membership, authorization (RBAC+FGA PDP), throttle/quota, crypto, broker-credential custody. Deterministic only. | `docs/supra/suprasec.md` |
| SupraAud | Audit store, hash-chain integrity, vault, audit reporting. | `docs/supra/supraaud.md` |
| SupraWho | Validated execution-context carrier (who / by whom / for whom / scope). Identity-context only via port; who→allowed via SupraSec; audit via SupraAud. | `docs/supra/suprawho.md` |
| SupraIVV | Independent verification & validation: selective capability suites, pins/censuses, preflight, nightly verdicts. Deterministic only. | `docs/supra/supraivv.md` |

### Matrix 1 — Actor × capability

| Actor | SupraSec | SupraAud | SupraWho | SupraIVV |
|---|---|---|---|---|
| End user (federated login) | Sign in, session, step-up, own grants | Own audit visibility where granted | Context carried for their requests | — |
| Tenant admin | Membership/roles inside tenant; cannot grant platform privileges | Tenant-scoped audit read | — | — |
| Platform admin | Bootstrap/genesis, platform grants, policy, revocation | Audit read/reporting | — | Preflight verdicts |
| Service (`svc_token`) | Service identity, PDP-checked calls | Audited | Service context | — |
| Agent (bounded delegation) | PDP per action, intersection of delegator + agent bounds | Audited | Acting-for context | — |
| Unattended work (jobs/workflows) | Dispatch authorization, own identity, kill switch | Lifecycle audit | Stamped caller identity + tenant | — |
| Operator / CISO lane | Policy, secrets rotation, incident revocation | Chain verification | — | Suites, pins, nightly verdicts |
| Future SecAgent (#7721) | Drives operations over MCP, owns no data/logic | Via MCP doors | Via context | — |

*Source: `archive/docs/architecture/domains/security/security-hub-service-catalog.md`;
`docs/supra/hubs/sechub.md` §1.*

## 5. Data domain — entity catalog, ownership, conceptual ERD

One owner per table/entity. Non-owners use doors only; no projections or
duplicated copies as an end state (#7911). Drizzle is the schema truth
(drizzle-kit generate only, no hand-written migrations, no runtime DDL);
inline Drizzle only in adapters behind ports; batch writes. The 36
former SecHub table copies of SupraHub tables are the defect this rule
exists to prevent; ownership completion happens inside SupraHub first.

| Entity (conceptual) | Owner | Non-owner access |
|---|---|---|
| User / internal identity, IDP attributes | SupraSec | Doors (own profile; admin surfaces) |
| Identity binding (issuer, subject) → internal id | SupraSec | Door verdicts only |
| Session | SupraSec | Validation door; never direct reads |
| Tenant / workspace, membership | SupraSec | Membership doors |
| Role grants, policy snapshot | SupraSec (PDP/PAP) | PDP decision door |
| Service tokens, API keys, MCP keys | SupraSec (credentials) | Verification doors |
| Broker OAuth tokens (per user) | SupraSec (custody) | Broker doors; never copied to consumers |
| Quota / rate-limit counters | SupraSec (throttle) | Enforcement verdicts |
| Audit events, hash chain, vault | SupraAud | Audit write/read doors |
| Execution context (who/by whom/for whom/scope) | SupraWho (carrier); SupraSec decides | Port |
| Verification suites, pins, verdicts | SupraIVV | Verdict doors/reports |

```mermaid
erDiagram
  USER ||--o{ IDENTITY_BINDING : "bound by (issuer, subject)"
  USER ||--o{ SESSION : "holds (cap 10 active)"
  USER ||--o{ MEMBERSHIP : "member via"
  TENANT ||--o{ MEMBERSHIP : "scopes"
  MEMBERSHIP ||--o{ ROLE_GRANT : "grants"
  USER ||--o{ SERVICE_TOKEN : "owns / is"
  USER ||--o{ BROKER_TOKEN : "custodied per user"
  USER ||--o{ QUOTA_COUNTER : "throttled by"
  SESSION ||--o{ AUDIT_EVENT : "produces"
  ROLE_GRANT ||--o{ AUDIT_EVENT : "recorded in"
  AUDIT_EVENT }o--|| HASH_CHAIN : "chained in (SupraAud)"
  EXECUTION_CONTEXT }o--|| USER : "who / for whom (SupraWho)"
```

Conceptual only: attributes, keys, and physical tables live in the design
document and the Drizzle schema. Retention: audit retention/tamper
response is an open owner decision (§11); caps bound rows, not time, and
the store fails visible (`AUDIT_STORE_FULL`) instead of deleting evidence.
Classification: IDP attributes and broker tokens are sensitive,
access-controlled, and never disclosed beyond their own session/owner
except through admin-gated, audited doors.

### Matrix 2 — Application × data (C = create, R = read, U = update, D = delete/revoke, V = verdict only)

| Application | Identity | Session | Membership/Grants | Credentials | Broker tokens | Quota | Audit | Context |
|---|---|---|---|---|---|---|---|---|
| SupraSec | CRUD | CRUD | CRUD | CRUD | CRUD (custody) | CRUD | C (via SupraAud door) | R (port) |
| SupraAud | — | — | — | — | — | — | CRUD (append-only) | R |
| SupraWho | R (port) | — | — | — | — | — | C (via door) | CRUD (carrier) |
| SupraIVV | V | V | V | V | — | V | R | R |
| Consuming hubs | V | V | V | V | V (broker door) | V | C/R (doors) | R (carried) |
| UI / client | R (own) | R (own) | R (own/admin) | R (own/admin) | — | R (own) | R (granted) | — |

*Source: `archive/docs/architecture/domains/security/audit-canonical-store-5084.md`;
`archive/docs/architecture/domains/security/identity-lifecycle.md`.*

## 6. Application domain — service catalog and components

Security Hub provides all security services other SupraStack layers need;
each layer calls over doors, presenting its identity (user session,
service token, agent identity, MCP key); if SecHub is unreachable the
layer fails closed (deny). One of each service:

| # | Service | What it does |
|---|---|---|
| 1 | Identity | User identity (OIDC + all IDP attributes), service identity (`svc_token`), agent identity (DID did:web/did:key, #5066 — not yet real; see §12) |
| 2 | Authentication | Verify who/what is calling: OIDC login, session validation, token/API-key/MCP-key verification |
| 3 | Authorization (PDP) | "Is X allowed to do Y?" — RBAC + FGA, default-deny, tenant-scoped, with obligations |
| 4 | Policy administration (PAP) | Define, version, publish policies; approval-gated proposals |
| 5 | Membership / tenancy | Tenant/workspace membership, roles, grants, revocation |
| 6 | Sessions | Creation, validation, revocation, per-user caps |
| 7 | Audit | Canonical audit store (append-only, hash-chained) + queries; every security-relevant event (SupraAud) |
| 8 | Credentials | Issuance, verification, rotation, revocation: service tokens, API keys, MCP keys, broker OAuth tokens |
| 9 | Rate limiting / quotas | Per-user/per-service limits, caps, run budgets |
| 10 | Proposals / approvals (HITL) | Access requests, proposals, approvals, denials |
| 11 | Threat detection / containment | **Not built** — #3765 gap (§12) |
| 12 | Secrets | Scoped issuance to capabilities through its port; no capability holds its own secret store |

```mermaid
flowchart LR
  subgraph Consumers["Consumers (fail closed if SecHub unreachable)"]
    UI["UI / client"]; API["HTTP APIs"]; MCP["MCP servers"]
    SVC["Services"]; WF["Workflows / jobs"]; AGT["Agents / A2A"]
  end
  subgraph Doors["Doors — one registry, one zod schema per operation"]
    A["api_sec_* (V2 API)"]; M["mcp_sec_* (MCP)"]
  end
  subgraph Core["Shared deterministic services (in SupraHub today)"]
    AUTHN["AuthN / sessions"]; PDP["PDP / PAP"]; MEM["Membership"]
    CRED["Credentials / custody"]; THR["Throttle / quota"]; AUD2["Audit (SupraAud)"]
  end
  UI & API & SVC & WF & AGT --> A
  MCP & AGT --> M
  A & M --> AUTHN & PDP & MEM & CRED & THR
  AUTHN & PDP & MEM & CRED & THR --> AUD2
```

### Matrix 3 — Capability × application

| Capability | AuthN/sessions | PDP/PAP | Membership | Credentials | Throttle | Audit | Context | IVV |
|---|---|---|---|---|---|---|---|---|
| SupraSec | ● | ● | ● | ● | ● | ○ via door | ○ port | ○ verified |
| SupraAud | | | | | | ● | | ○ verified |
| SupraWho | ○ | ○ verdict | | | | ○ via door | ● | |
| SupraIVV | ○ pins | ○ pins | ○ pins | ○ pins | ○ pins | ○ pins | | ● |

● owns · ○ consumes/verifies. Gaps a layer needs that SecHub does not yet
offer are named in §12, never silently assumed.

*Source: `archive/docs/architecture/domains/security/security-hub-service-catalog.md`.*

## 7. Capability chapters (architecture level)

Design realization for each chapter is in
[sechub-design.md](../../solution/sechub-solution.md) §3.

### 7.1 Authentication

Providers are plugins, not hardcoded routes: a provider registry with a
generic OIDC factory; onboarding is one adapter + registration +
configuration. Routes dispatch generically
(`/auth/login/<providerId>`, `/auth/callback/<providerId>`); unknown,
unlisted, or wiring-off providers are 403, never fallbacks. Shipping a
provider's code surfaces no button until enabled. Identity binding maps
(issuer, subject) to a stable internal id; sessions carry
`internalUserId`, `providerIssuer`, `providerSubject`, `authTimeMs`,
`sessionVersion`. Session policy is a contract (values in design §3.14):
7-day sliding absolute TTL, 2-day renewal window, 30-day hard cap,
8-hour idle window enforced on fresh reads, rotation, stored revocation,
step-up freshness for sensitive operations. All windows live in
configuration (`config/session-limits.json`), never hardcoded durations.
Authentication proves who; it does not authorize, link broker accounts,
or grant membership.

*Source: `archive/docs/architecture/domains/security/authn.md`.*

### 7.2 Authorization — PDP, roles, memberships, delegation

Default deny, always. The PDP is a pure, synchronous, I/O-free decision
core behind a logical service boundary (`PolicyDecisionPoint` port):
plain-data request in, plain-data decision (with obligations) out,
JSON-serializable by construction. It stays in-process today; a future
network PDP is a new adapter behind the same port, not a rewrite — and
extraction still requires owner authorization (§2). Policy tables in
reviewed code are authoritative; they gain a portable `PolicySnapshot`
form served through a `PolicyProvider` port. The only alternative source
is a platform-configured snapshot; invalid source/snapshot fails closed
to compiled policy with the misconfiguration visible. The switch is
platform-only: no caller input path exists, because a caller-choosable
policy source would let a gated subject pick its own policy. No runtime
policy editor (a second source of truth and unaudited privilege path);
approval-gated proposals are the PAP path (design §3.11). No XACML
conformance is claimed; the mapping is conceptual.

PEP consolidation is one gateway pattern, not one runtime gateway:
authentication (401) precedes permission evaluation, and gates with
distinct preconditions (tenant resolution, legacy-grace, schedule,
access-request) keep them; the shared decision mapping is centralized so
responses stay byte-identical. The PIP is a real port
(`AttributeProvider`); no PDP code path reads a store directly. Roles:
platform-admin vs tenant-admin (the tenant-admin trap: full power inside
a tenant, none over platform privileges); subscription → roles and TBAC
(only paid-for services, #4994); system-principal binding, MCP
role→scope adapter, commercial context, and ledger-write gate are named
seams with their own coordination issues. Delegation intersects, is
bounded, and records the real granter. Legacy (pre-wiring) sessions were
PDP/idle-exempt only inside a bounded grace (#1749); the bound, not the
exemption, is the architecture. Deliberately ungated surfaces are listed
with reasons (§10), and gate coverage is inventoried, not assumed.

*Source: `archive/docs/architecture/domains/security/authz.md`;
`archive/docs/architecture/domains/security/iaaa-pdp-architecture-1755.md`.*

### 7.3 Identity lifecycle

Provisioning's precondition is binding: (issuer, subject) → internal id
before any grant. Provisioning paths: bootstrap-on-login (live; bootstrap
accounts in configuration must always work and remain active; platform
admin runs jobs without another admin's approval), admin grants, and
approvals — each gated, each recording the real actor. Genesis is
atomic and one-time; stranded-grant recovery is a designed path, not an
improvisation (design §3.3). Active life: sessions, memberships, and
grants stay usable only while unrevoked and within their windows.
Deprovisioning: `revokePrincipal` revokes, `isPrincipalFullyRevoked`
verifies (the check, not the assumption), `offboardPrincipal` runs the
checklist; interrupted execution resumes safely; revocation is never
gated. Offboarding does not delete audit evidence or rewrite history.
Re-provisioning after offboarding creates a fresh binding state; it never
resurrects revoked grants silently. User-initiated deactivation couples
to email/opt-out design (design §3.19) and remains partly proposed —
stated as such.

*Source: `archive/docs/architecture/domains/security/identity-lifecycle.md`.*

### 7.4 API security

Dispatch order is a security property: static assets, then deliberately
public routes, then session-gated routes with PDP where applicable, then
the generic forwarder last — an unmatched path is not an unauthenticated
path. Per-route gating is inventoried (gate-coverage record in todo);
API keys are credentials under §6 service 8 (minting requires step-up);
errors must not leak (generic 403s; the one named exception,
`legacy_pdp_grace_expired`, is deliberate). Already-public surfaces
(landing page, A2A agent-card discovery, strategy pages, scanner) are
recorded residuals with their protection stated, not vulnerabilities
hidden or secrets claimed. A2A token names distinguish inbound vs
outbound; staged-but-unread tokens are named as such — Staged: deployed, no reader yet: present on the Worker so a reader can land without a second configuration change, configuring nothing today, never a claim that a channel exists. Current defect,
file-only: five documented settings operations 404 at runtime and the
MCP catalogue payload is invalid (#7924) — documented is not working.

*Source: `archive/docs/architecture/domains/security/api-security.md`.*

### 7.5 MCP and A2A security

Transport rule: session OR API key, nothing else. The catalog is not the
transport — listing a tool grants no right to invoke it; per-tool PDP
authorization and audit apply at invocation. The scanner exception is
explicit: payment is the access control for the paid tool; free scanner
tools are ungated public-market-data surfaces, a recorded residual. A2A
discovery is public by design; invocation authentication is verified per
agent (shared-key state and per-agent throttling gap #5048 named in
§12). Before adding an MCP tool: registry entry, one zod schema, auth
scope/step-up, quota, audit, and catalogue generation — the same
operation string as the API door after the `mcp_sec_` prefix.

*Source: `archive/docs/architecture/domains/security/mcp-security.md`.*

### 7.6 Workflow and unattended-work security

Unattended work has an identity problem: it must run as someone, bounded,
or it runs as everyone. Every unattended path (schedules, workflows,
renewals, background calls) carries an explicit identity and tenant,
dispatch is PDP-authorized before creation, lifecycle is audited, and the
kill switch / global halt is a security control, not an operational
convenience. Routing and attribution for background calls record the real
originator; a workflow never trusts its params for identity. Rules for
adding unattended work: named identity, dispatch gate, quota, audit,
halt behavior, and a failure mode that fails closed.

*Source: `archive/docs/architecture/domains/security/workflow-security.md`.*

### 7.7 Security workflow — lifecycles

Request lifecycle: authenticate (fresh read) → resolve one platform
context → PDP decision → quota → execute → audit. User lifecycle:
bind → provision → active → step-up/rotate → revoke/offboard → verify.
Unattended lifecycle: authorize dispatch → stamp identity/tenant → run
bounded → audit → halt/revoke paths always available. Secret lifecycle:
issue scoped → use via port → rotate on cadence and on events → revoke →
verify. Failure modes each have a required behavior: deny observably,
fail closed, never fall back to a weaker path, never delete evidence,
never gate revocation.

*Source: `archive/docs/architecture/domains/security/security-workflow.md`.*

### 7.8 Audit — one canonical store (SupraAud)

One canonical audit store: append-only, SHA-256 hash-chained, verified
not trusted (`verifyChain` detects fork/loss). Near-duplicate stores were
examined and are not duplicates for recorded reasons; the taxonomy is
corrected in one place so the next reader does not re-open it. Appends
are serialized so concurrent writers cannot lose events or fork the
chain; the store is bounded and fails visible instead of deleting
evidence. (Historical note: serialization once rode the SessionStore DO;
the DO is removed — the invariant, serialized append + bounded
fail-visible store, is the architecture; the mechanism is D1 behind
ports.) Audit write and read move together (#5264); retention is an open
owner decision (§11).

*Source: `archive/docs/architecture/domains/security/audit-canonical-store-5084.md`.*

### 7.9 Secrets inventory and rotation

Secrets are inventoried by class — provider API keys; signing, session,
and webhook secrets — with a rotation policy: cadence plus event-driven
triggers (rotate immediately on suspected exposure, personnel change, or
vendor incident, cadence notwithstanding), and one procedure template for
every rotation. No capability holds its own secret store; a secret a
capability needs is issued by SupraSec through its port, never copied
into config, code, or another store. Secret-scanning hygiene and
maintenance ownership are standing duties; referenced-but-not-secret
values are listed so they are not mistaken for secrets. Field-level
encryption for security state is not built (§12); never repeat an
owner secret-setting step as "still owed" without fresh verification.

*Source: `archive/docs/architecture/domains/security/secrets-inventory-and-rotation-policy.md`.*

### 7.10 SupraWho — one platform context

One platform context everyone uses (`ExecutionContext` /
`resolvePlatformContext`, resolved once, carried) — not
platform/execution/environment contexts. SupraWho is currently a
skeleton; its only logic (`seedingAccess`) belongs as a SupraSec PDP
permission (`seeding:trigger`). Identity-context only via port:
who→allowed via SupraSec, audit via SupraAud. Adoption gaps, measured
2026-12-17 and stated plainly: handlers barely read the context,
observe-not-enforce in places, roles not carried, 54 `requireAuth` and
23 membership re-lookups remain, deep imports persist (§2). "SupraWho
owns the context" is a CISO recommendation, not owner direction; related
items #7919/#7920/#7921 are file-only under #7682 — no build unprompted.

*Source: `docs/supra/suprawho.md`; plans §2.7.*

### 7.11 SupraIVV — independent verification

Selective capability suites, pins/censuses, preflight, and nightly
verdicts; deterministic only. Quality is outcome: every PR merges first
attempt, testing only what needs testing. Selective CI is not yet
platform-wide (measured full-mode rate is reported, never
mechanism-as-outcome); census/pin enforcement for deep imports and
documentation is SupraIVV mechanism work (#7770, #7772/#7773).

*Source: `docs/supra/supraivv.md`.*

## 8. Technology domain and deployment

```mermaid
flowchart TB
  subgraph Compose["Docker Compose + Miniflare (#7433) — current"]
    HUB["SupraHub (only running hub)<br/>SupraSec inside, deterministic, D1 state"]
    OLL["ollama"]
    SECX["sechub service — PROFILE-GATED OFF (#7914)<br/>not deployed; future, configurable"]
  end
  CF["Cloudflare Deploy — PAUSED (#7432)<br/>merged is not live"]
  HUB --- OLL
  SECX -.->|"only after owner-authorized extraction"| HUB
  CF -.->|"do not re-enable unprompted"| HUB
```

Deployment is Docker Compose + Miniflare; an independent capability is
its own service in that stack — when authorized. Cloudflare Deploy is
paused (`deploy_allowed=false`, PR #7432); do not frame verification as
waiting on Cloudflare, and never claim merged as live. State: D1 adapters
behind ports, Drizzle truth, batch writes; no KV binding declared for
SupraSec; no Durable Objects for deterministic work. Technology choices:
modern technology only (Keycloak rejected); reuse FOSS before custom;
IdP authentication only behind ports/adapters (Zitadel leads, #7722;
integration #7736 no work yet).

### Matrix 4 — Application × technology

| Application | Runtime | State | Doors | Verification |
|---|---|---|---|---|
| SupraSec | SupraHub service (Compose/Miniflare) | D1 via adapters/ports | `api_sec_*`, `mcp_sec_*` | SupraIVV suites/pins |
| SupraAud | Inside SupraHub today | D1 canonical store | Audit doors | Chain verification |
| SupraWho | In-process port | Carried context | Port only | Pins |
| SupraIVV | CI + nightly | Verdict records | Reports | Self-pinned |
| SecHub standalone | Profile-gated off | — (36 copied tables were the defect) | — | Not deployed |
| Future SecAgent | Thin agent, MCP client | Owns none | `mcp_sec_*` | — |

*Source: `archive/docs/architecture/domains/security/security-analysis.md` §3, §6;
plans §2.1, §2.10.*

## 9. Doors and the operation registry

Consumers reach SecHub only through doors — V2 API and MCP generated from
one field-level zod schema per operation, same validation, authorization,
and audit on both transports:

- **Identity doors** — federated login, step-up, session lifecycle,
  revocation; IdP behind the identity port.
- **Authorization doors** — PDP decisions with obligations, membership
  and role administration, bounded agent delegation.
- **Audit doors** — hash-chained write and read/reporting (SupraAud).
- **Administration doors** — membership, sessions, logged-in users,
  policy; admin-gated and audited.
- **Door paths** — security JSON doors under `/api/v2/sec/...`,
  registered only from the SupraSec doors home; legacy security URLs
  removed (no aliases/redirects in the end state). Browser/callback
  paths (`/login`, `/auth/*`, `/.well-known/*`) remain canonical.

Registry truth: **72 routes = 70 operations + 2 deprecated aliases**
(#7881; exit #6165). Names: `api_sec_<operation>` /
`mcp_sec_<operation>` — exact same operation string after the prefix,
underscores not dashes/dots, slug `sec`. Immutable `operationId` is the
consumer binding; name is a mutable label; one zod schema; direct service
handler (no command/intermediary; MCP never wraps HTTP); consumers use
the generated typed client/catalogue by `operationId`, never literal
path/tool name. One V2 typed client (`platformApiClient` /
`createPlatformApiClient()`), not Hono RPC `hc`. Platform-wide naming is
CTO programme #7843 / SupraVia #7845; SupraSec consumes it, no duplicate
mechanism. #7925 (spec-based registry generating path, operation,
OpenAPI, MCP tool, client, catalogue; beyond-payload schema) is design
only. #7924 (five documented operations 404; MCP catalogue invalid) is
file-only. Old→new listings accompany any rename; no removed endpoint
without a successor.

*Source: `docs/supra/hubs/sechub.md` §2;
`archive/docs/architecture/domains/security/api-security.md`;
`archive/docs/architecture/domains/security/mcp-security.md`.*

## 10. Security domain — trust boundaries and controls

```mermaid
flowchart LR
  subgraph Untrusted["Untrusted"]
    NET["Internet / public surfaces<br/>landing · agent cards · scanner"]
    LLM["LLM / prompt content<br/>&lt;&lt;&lt;UNTRUSTED_...&gt;&gt;&gt;"]
  end
  subgraph Edge["Edge — authenticate, then authorize"]
    AUTH["Fresh-read session validation<br/>step-up · quota · CSRF"]
    PEP["PEP pattern → PDP (default-deny)"]
  end
  subgraph Trusted["Trusted core — deterministic, audited"]
    CORE["SupraSec services"]
    DATA["D1 state (one owner per table)"]
    AUD3["SupraAud hash-chained store"]
  end
  NET --> AUTH --> PEP --> CORE --> DATA
  CORE --> AUD3
  LLM -.->|"isolated, allowlisted execution"| CORE
  CORE -.->|"revocation never gated"| AUTH
```

### 10.1 Threat profile and controls

Surfaces: HTTP APIs, MCP/A2A, workflows/jobs, agents, broker credential
flows, admin surfaces, public surfaces. Controls: multi-provider OIDC +
session hardening (§7.1); RBAC+FGA PDP (§7.2); CSWSH/CORS and abuse
mitigation/rate limiting at the perimeter; prompt-injection isolation
(`<<<UNTRUSTED_...>>>`) and NLQ execution allowlist with SQL
parameterization in application/LLM paths; human-in-the-loop guardrails
(proposer ≠ approver); secrets hygiene and supply-chain controls (§7.9).
Recommendations from the analysis are carried as named gaps (§12), not
claimed as built.

*Source: `archive/docs/architecture/domains/security/security-analysis.md`.*

### 10.2 Honest gaps in the posture

Legacy-session exemptions were bounded, not universal (§7.2). Public
surfaces exist by design; their protection is "nothing sensitive here"
plus transport controls — including the scanner free-tool residual
(shared-instance job-list visibility over public market data). Login-keyed
state orphaning was decided (#1759, design §3.8) with bounded residuals.
Deep imports, context-adoption gaps, and the #7924 door defect are named
in §2, §7.10, §9. A zero-trust claim that omits its gaps is marketing.

*Source: `archive/docs/architecture/domains/security/zero-trust.md` §5.*

### 10.3 SOC 2 control mapping

Access logs (CC7.2 system monitoring), zero-trust policies (CC6.1/CC6.6
logical access, encryption), change management (CC8.1), and vendor risk
(CC9.2) are mapped to mechanisms in this document. Explicitly **not
claimed**: formal SOC 2 attestation, controls without a mechanism, and
any control whose evidence is a document rather than a running check.

*Source: `archive/docs/architecture/domains/security/soc2-controls-1774.md`.*

### 10.4 Vendor risk

Vendors (identity providers, broker, model/data providers, cloud) are
registered with the data they touch, the boundary they sit behind
(ports/adapters), and the exit path. Out of scope, honestly: vendor
controls SecHub cannot observe are not asserted; a vendor behind a port
is replaceable, and replaceability is the mitigation.

*Source: `archive/docs/architecture/domains/security/vendor-risk-1774.md`.*

## 11. Decisions (ADR)

Decisions live in `docs/architecture/adr/security/` (never flat), indexed
from `docs/architecture/adr/index.md`. The IAAA decision record is
re-homed there (`iaaa-decisions-1757.md`). Standing decisions applied
above: PDP stays in-process behind a logical boundary with compiled
policy authoritative and snapshot configurable platform-only (#1755);
login-key cutover alias-forever + dual-read (#1759); session/step-up
values settled (#3113/#3102, design §3.14/§3.16); canonical audit store
(#5084); naming/registry form (plans §2.6). Open decisions are listed in
plans §6; none is decided by this document. Emergency-Authority Register
is DRAFT, not in force (#1568; D1–D13 pending).

*Source: `archive/docs/architecture/domains/security/iaaa-pdp-architecture-1755.md`;
`docs/architecture/adr/security/iaaa-decisions-1757.md`.*

## 12. Current vs target, risks, and named gaps

| Area | Current (truth) | Target (owner-gated) |
|---|---|---|
| Deployment | SupraHub only; SecHub profile-gated off | Configurable independent SecHub service in Compose/Miniflare, only after authorized extraction from a seen design |
| Consumption | Consumers partly import SupraSec / read `agentdb`; no per-request verdict door | All consumers on doors; verdict door; zero deep imports (mechanism-enforced) |
| Data | Ownership completion in progress; 36 copied tables were the defect | One owner per table, doors only, no projections (#7911) |
| Context | One context exists; adoption gaps (§7.10) | Handlers read context; roles carried; re-lookups removed |
| Registry | 72 routes / 70 operations; legacy verb-terminal paths; #7924 defect file-only | #7925 spec-based registry (design only today) |
| Detection/response | **Not built** (#3765) | Detection/containment system; slices filed, not built |
| Rate limiting | Partial; MCP/A2A gaps (#5047/#5048/#5051) | Single program, per-user/service/agent limits |
| Agent identity | Custom unregistered DID label (overclaim); real layer is agent access control | Real DIDs did:web/did:key (#5066) |
| Field-level encryption | Not built | Encrypted security state behind ports |
| IdP | Providers behind adapters; Zitadel leads evaluation (#7722) | #7736 only after SupraHub-first fixes + authorized extraction |

Risks: building deployment before consumption (the #7910 lesson);
presenting census/recommendation as behavior/direction; documented-not-
working doors; rules without mechanisms; scope drift from narrow
requests. Mitigations are the standing rules in plans §2: fix SupraHub
first, discuss after each PR, verify live, label whose call a claim is,
runtime-pin doors, mechanism for every rule.

### Staged channel credentials

Staged: deployed, no reader yet — `SLACK_APP_ID`, `SLACK_APP_TOKEN`,
and `SLACK_VERIFICATION_TOKEN` are synced by the deployment secret
job so enabling the channel later is configuration only. They
configure nothing until a reader lands; absence is a reported
fail-closed state, never a claimed channel.

---

*SecHub architecture — consolidates 16 sources, cited per section.
Issue #8003. #CISO-bhdm*
