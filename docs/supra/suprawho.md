# SupraWho — the one execution-context carrier

**Status:** Capability document, 2026-12-01. Issue: #7013. **Owner:** CISO-bhdm / SecHub (owner-ratified 2026-12-15; program #7682). Identity-context only, consumed via port; who→allowed via SupraSec, audit via SupraAud.
**Capability map:** [`supralab.md`](supralab.md). **Contract:**
`src/security/executionContext.ts`. **Consolidation programme:** #6998 (open).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraWho owns the one execution-context carrier: the validated context that
answers who is executing, by whom the work was initiated or delegated, whom
the execution is for, and whose tenant/workspace/account scope it runs under.
Every door, workflow, agent, tool, and ledger write that needs acting
identity carries SupraWho's context; no surface invents its own identity
tuple.

SupraWho carries identity and scope. It does not decide trust policy
(SupraSec), execute work (SupraFlo), resolve configuration values (SupraSet),
register identities (SupraReg), or keep the run record (SupraRec stamps the
context facts a run used).

## Ownership (owner decision 2026-12-22)

| Owns | Does not own |
|---|---|
| Who executes: actor, tenant, selected account and mode | Permission decisions, adapters, data, configuration values |

Consumption flow: [`../architecture/enterprise/capability-flow.md`](../architecture/enterprise/capability-flow.md). Provider/broker homes and data modes: [`../architecture/solution/supratap-solution.md`](../architecture/solution/supratap-solution.md).

## 1. The carrier contract

`ExecutionContext` (`src/security/executionContext.ts`) is the single
validated contract. Its core fields name tenant, workspace, executing
principal, initiating principal, task, optional agent run/delegation, service,
optional connection/external account, environment, PDP policy version,
entitlement/approval references, and correlation id. The universal fields add
`sessionId`, `runId`, `platformId`, `traceId`, `dispatchMode`, and
`execMode`, so one shared resolution produces the same shape everywhere.

The rules are fail-closed:

- `resolveExecutionContext()` is the only constructor. It builds a context
  from server-side authoritative sources: the authenticated principal's
  memberships through the authorization PDP and a connection-binding
  authority. Client-supplied identifiers are requests to be checked, never
  facts.
- A context is frozen. Crossing a boundary it travels as data and must be
  revalidated at the point of use, so revocation or a swapped tenant denies.
- Delegation narrows, never widens. Narrowing can attach an agent
  run/delegation and can move live → sandbox; it cannot change tenant,
  workspace, initiator, task, correlation, connection, or approval/entitlement
  references, and it inherits universal fields verbatim.
- Consequential actions and live-environment execution require an approval
  reference at resolution time. Approval bypass is a resolution failure, not a
  downstream concern.
- Dispatch mode and exec mode are separate axes. `dispatchMode` reuses the
  one trigger vocabulary (`JOB_RUN_TRIGGERS`); `execMode` says whether the
  caller awaits the execution. Neither is defaulted into the other.

`UniversalEnvContext` (`src/config/environment.ts`) may carry an
`ExecutionContext` by reference. The env context does not supply identity
itself and does not read identity out of the composed context beyond the
principal reference; SupraSet resolves environment/configuration values,
SupraWho carries who the execution is.

## 2. Landed vs open

**Landed on main:**

- The validated `ExecutionContext` contract and universal field list are in
  `src/security/executionContext.ts` (#1078 contract code; the issue remains
  open for staged live wiring/enforcement).
- Commercial ledger-write wiring revalidates a carried context at the write
  boundary (`src/security/commercialExecutionContext.ts`), in observe mode
  where staged.
- MCP and pattern surfaces can carry the validated context resolved once at
  entry (`executionContext` on MCP/tool contexts).

**Open:**

- #1078 remains open: live wiring is staged observe/enforce, and the
  enforcement flip is a separate reviewed step. SupraWho does not claim every
  call site enforces the context today.
- #6998 is open: context + dependency-bundle consolidation — one
  ExecutionContext, composition-root bundles, route-context migration,
  workflow payload onto the carrier, and a census pin — is programme work.
  Many `*Context` types and local carriers still exist until that programme
  lands.
- #6739 is open: workflow user-login threading must be reworked onto the
  platform ExecutionContext carrier rather than published as a local
  threading shape. SupraWho does not claim that threading is landed.
- Legacy `ScreenerExecutionContext` (`{ userLogin, environment }`) still
  exists for schedule maintenance. It is a legacy local carrier to converge,
  not a second SupraWho contract.

## 2A. How it is used — door flow and consumers

The door flow, step by step:

1. A request hits a capability door: REST `/api/v2/<slug>/*` or MCP
   `<slug>_<operation>`.
2. SupraWho resolves the caller (session token, API key, or agent identity)
   from server-side authoritative sources into a principal: user, tenant,
   platform, workspace, roles. Client-supplied identifiers are requests to
   be checked, never facts.
3. SupraSec authorizes: SupraWho says *who*, SupraSec says *allowed or not*
   (memberships, bindings, privileges — IAAA) and owns secrets.
4. The principal travels with the call across every boundary as data and is
   revalidated at point of use; revocation or a swapped tenant denies.
5. No principal means refusal at the door, by name. No capability does its
   own auth lookup; no surface invents its own identity tuple.

Who consumes it, and how:

- **Every capability door** — resolves who is calling before SupraSec
  authorizes.
- **SupraSec** — authorization input (memberships/bindings/privileges) and
  scoped secret issuance against the principal.
- **SupraRec** — actor attribution stamped on every ledger/run record.
- **SupraSet** — config reads/writes scoped by tenant/workspace from the
  principal.
- **SupraPub** — sender identity stamped on delivery; recipient resolution
  scoped to the principal's tenant.
- **SupraPay / SupraSub** — payer/subscriber identity on charges and
  subscriptions.
- **SupraFlo / SupraTik** — run/schedule ownership: who initiated, delegated,
  and whom the run is for; delegation narrows, never widens.
- **Agents** — lane identity (for example COO-spr9) plus user context,
  carried into every tool/API call the agent makes.
- **Login/session flows** — GitHub/Google sign-in maps to a SupraWho
  principal; sessions are references to it, not a second identity store.

Identity is consumed without authorization too (SupraRec attribution,
SupraPub sender, SupraPay payer) — which is why SupraWho stays an
independent capability rather than folding into SupraSec. Its home hub is
SecHub (owner-ratified 2026-12-15, program #7682; COO recommended SecHub,
CISO confirmed): identity is a security primitive, and one hub owns
who → allowed → secret with one audit surface. Consumers read through the
port either way, so the home costs no consumer change.

## 3. Boundaries

- **SupraWho vs SupraSec:** SupraSec owns identity/access policy and the PDP
  decision. SupraWho carries the validated result, including the policy
  version it was evaluated under.
- **SupraWho vs SupraVia:** SupraVia owns ingress doors and explicit routes.
  A door resolves/carries SupraWho context; the route itself is not the
  identity carrier.
- **SupraWho vs SupraFlo:** SupraFlo executes under a context and stamps run
  identity facts. Execution semantics remain SupraFlo's.
- **SupraWho vs SupraRec:** SupraRec records tenant/platform/user/session and
  correlation/trace facts on run records. Recording the fact is not resolving
  the context.
- **SupraWho vs SupraPay:** SupraPay consumes payer/actor identity for payment
  gates and receipts. A payment row's attribution must name the SupraWho
  actor; SupraPay does not mint identity.

## 4. W answers

SupraWho answers **Who**, **By whom**, **Whom**, and **Whose**. That span is
legitimate: a carrier capability exists to carry actor, initiator/delegator,
beneficiary/scope, and ownership facts together without deciding policy,
execution, or payment outcomes.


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

| Product | Complete features | Evidence |
|---|---|---|
| ExecutionContext contract | Fields `tenantId`, `workspaceId`, `principalId`, `principalType`, `initiatingPrincipalId`, `taskId`, `agentRunId`, `delegationId`, `serviceId`, `connectionId`, `externalAccountId`, `environment` (`sandbox`/`live`), `policyVersion`, `entitlementReference`, `approvalReference`, `correlationId`, `sessionId`, `runId`, `platformId`, `traceId`, `dispatchMode`, `execMode` (`sync`/`async`) | `src/security/executionContext.ts` |
| Context resolution | Only constructor `resolveExecutionContext`; PDP membership authority; connection-binding authority; client identifiers checked not trusted; frozen context; serialize/parse boundary carriage; revalidation at point of use | `src/security/executionContext.ts` |
| Deny codes | `INVALID_FIELD`, `INITIATOR_MISMATCH`, `PDP_DENIED`, `CONNECTION_NOT_BOUND`, `APPROVAL_REQUIRED`, `ENVIRONMENT_ESCALATION`, `CONNECTION_CHANGE`, `REFERENCE_CHANGE` | `ContextDenyCode` |
| Delegation narrowing | Attach agent run/delegation; live→sandbox only; cannot change tenant/workspace/initiator/task/correlation/connection/approval/entitlement; universal fields inherited verbatim | `narrowExecutionContext` contract |
| UniversalEnvContext composition | Carries `executionContext` by reference; platform/tenant/user dimensions; per-setting sources; env context never supplies identity itself | `src/config/environment.ts` |
| Commercial ledger-write context | Resolve/serialize/revalidate for ledger writes; malformed-context observation; revalidation-denied observation; observe-mode staging | `src/security/commercialExecutionContext.ts` |
| MCP/tool context carriage | Validated context resolved once at MCP entry where wired; `executionContext` on MCP/tool contexts | `src/mcps/openaimp/*`, `src/patterns/interfaces.ts` |
| Consolidation targets | One ExecutionContext, composition-root bundles, route-context migration, workflow payload onto carrier, census pin — open | #6998, #6739, #1078 |

**Qualities:** loosely coupled through named ports/doors/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.


SecHub documents: [plans](../plans/sechub-plans.md) · [architecture](../architecture/domains/security/sechub-architecture.md) · [design](../architecture/solution/sechub-solution.md) · [hub](hubs/sechub.md). Capability document not absorbed (#8003). #CISO-bhdm
