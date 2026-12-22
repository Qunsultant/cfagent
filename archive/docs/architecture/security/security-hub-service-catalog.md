# Security Hub — Service Catalog (what Security Hub offers each layer of the SupraStack)

**Owner directive (2026-11-29):** Security Hub must be able to provide ALL the security services needed by all other elements/layers of the SupraStack. This is the catalog. Each layer calls Security Hub over its API; Security Hub owns the service and the data behind it.

## The services Security Hub offers (one of each)

| # | Service | What it does |
|---|---|---|
| 1 | **Identity** | User identity (OIDC + all IDP attributes), service identity (svc_token), agent identity (DID — did:web/did:key, #5066) |
| 2 | **Authentication** | Verify who/what is calling: OIDC login, session validation, token verification, API-key verification, MCP-key verification |
| 3 | **Authorization (PDP)** | The policy decision point: "is X allowed to do Y?" — RBAC + FGA, default-deny, tenant-scoped |
| 4 | **Policy Administration (PAP)** | Define, version, and publish policies; obligations |
| 5 | **Membership / Tenancy** | Tenant/workspace membership, roles, grants, revocation |
| 6 | **Sessions** | Session creation, validation, revocation, per-user caps |
| 7 | **Audit** | The canonical audit store (append-only, hash-chained, D1) + audit queries; every security-relevant event |
| 8 | **Credentials** | Issuance, verification, rotation, revocation: service tokens, API keys, MCP keys, broker OAuth tokens |
| 9 | **Rate limiting / Quotas** | Per-user / per-service token bucket, per-user caps, report-run quotas |
| 10 | **Proposals / Approvals (HITL)** | Access requests, proposals, approvals, denials — human-in-the-loop gates |
| 11 | **Threat detection / Containment** | Detection and response (NOT BUILT — #3765 gap) |
| 12 | **Secrets** | Secure storage and retrieval of secrets (via Cloudflare secrets / env, brokered by Security Hub) |

## What each layer gets from Security Hub

| Layer / Element | Services Security Hub offers it | How it calls |
|---|---|---|
| **APIs (HTTP routes)** | Authentication (session/token verify), Authorization (PDP per route), Rate limiting, Audit (every call), Tenant scoping | Route handler calls Security Hub API before serving; PDP decision gates the route |
| **MCPs** | MCP client auth (API-key verify), Per-tool authorization (PDP per tool), Rate limiting (MCP TBAC), Audit | MCP server calls Security Hub API on each tool invocation; key verified + tool authorized + call audited |
| **Services** | Service identity (svc_token), Inter-service authorization (PDP: can A call B), Audit, Secrets | Service presents svc_token; Security Hub verifies + PDP-decides + audits |
| **DB (D1)** | Tenant isolation (tenant-scoped access), Data-access audit, Access control (who reads/writes which tables) | All data access goes through Security Hub-scoped queries; tenant enforced at the boundary, not by trust |
| **Workflows** | Dispatch authorization (PDP: who may start this workflow), Workflow identity, Tenant scoping, Audit (lifecycle events), Kill switch / global halt | Dispatch site calls Security Hub PDP BEFORE `workflow.create()`; workflow stamps the caller's identity + tenant; lifecycle audited |
| **Agents** | Agent identity (DID), Agent authorization (agentAccess: can this agent do this), Delegation (bounded), Audit | Agent presents its DID/service identity; Security Hub PDP decides; actions audited |
| **Jobs (scheduled)** | Job identity, Dispatch authorization, Audit, Quotas | Scheduler calls Security Hub PDP before dispatch; job runs under its own identity; audited |
| **UI / Client** | User authentication (OIDC), Session management, RBAC (role-based UI), Audit | Client signs in via OIDC; session validated by Security Hub; UI gates on roles from Security Hub |
| **Queues / Events (SupraQue)** | Event authentication, Publish/subscribe authorization (PDP), Audit | Publisher/subscriber authenticated + authorized by Security Hub before the event flows |
| **Scheduling (SupraTik)** | Schedule authorization (PDP: who may create/fire this schedule), Audit | Schedule creation and firing authorized by Security Hub; audited |

## Gaps — services a layer needs that Security Hub does NOT yet offer (must be built as part of the program)

| Gap | Layer affected | Status |
|---|---|---|
| **Workflow dispatch authorization** — no PDP check at `workflow.create()` today (verified 2026-11-29: dispatch checks bindings only; workflow trusts its params) | Workflows | NOT BUILT — must be added as part of #6803 (security-jobs scope) |
| **MCP rate limiting + TBAC** — MCP has no rate limiting and no token-based access control | MCPs | NOT BUILT — #5047 / #4994 filed, not built |
| **Threat detection / containment** — no detection/response system in code | All layers | NOT BUILT — #3765 gap (slices #4974–#4986 filed, not built) |
| **Field-level encryption for security state** | DB / Data | NOT BUILT — verified absent in the 2026-11-29 inventory |
| **A2A per-agent throttling** — A2A is a single shared key, no per-agent throttle | Agents / A2A | NOT BUILT — #5048 filed, not built |

**Design rule:** every layer consumes Security Hub over its API (Service Binding or fetch), presenting its identity (user session, service token, agent DID, MCP key). Security Hub performs the check and returns the verdict; the layer never decides security for itself and never touches security data directly. If Security Hub is unreachable, the layer fails closed (deny).
