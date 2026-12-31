# SecHub — the security and trust platform

**Status:** Hub document, 2026-12-13; reallocation revision 2026-12-17. Program: Composable Platform
Program #7665; SupraSec #7666, SupraWho #7682 (owner-ratified CISO/SecHub ownership 2026-12-15). SupraAud #7667 and SupraIVV #7770 transferred to GRCHub by owner ruling 2026-12-17 (see [`grchub.md`](grchub.md)).
**Capability map:** [`supralab.md`](supralab.md). **Platform definition:**
[`suprahub.md`](suprahub.md) §1 (ownership), §3 (hub detail).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is
full-stack and platform-wide by default, defined and implemented once and
only once, and reused without duplication; exceptions require named grounds.

SecHub is the independently deployable security platform of SupraHub: one
hub, two capabilities — the substrate security core. It decides trust
for the whole platform and carries the validated execution context.
Audit verdicts and independent verification live in GRCHub (SupraAud,
SupraIVV) and are consumed through generated gateway operations. Every other hub consumes
SecHub through generated gateway operations; no hub reaches into its internals, and no security
logic lives outside it.

**Hub-document pattern:** this is the first hub document. The same pattern
is proposed for every hub — one `docs/supra/hubs/<hub>.md` per hub defining the
hub, its capabilities, generated gateway operations, deployment, and ownership, indexed once from
`suprahub.md`, with capability detail staying in the capability documents.
No duplication: this document defines the hub; capability documents define
the capabilities.

## 1. Capabilities owned

| Capability | Document | Owns |
|---|---|---|
| SupraSec | [`../suprasec.md`](../suprasec.md) | Identity, sessions, membership, authorization (RBAC+FGA PDP), throttle, crypto, broker-credential custody. Deterministic only: no agent classes, no stateful actors, no chat/turn logic. |
| SupraWho | [`../suprawho.md`](../suprawho.md) | Validated execution-context carrier (who / by whom / for whom / scope). Identity-context only, consumed via port; who→allowed via SupraSec, audit via GRCHub-owned SupraAud. Owner-ratified transfer from TekHub 2026-12-15. |

Capability detail lives in those documents and is not repeated here.

## 2. Generated gateway operations

Consumers reach SecHub only through generated gateway operations — V2 API and MCP generated from
one field-level zod schema per operation, same validation, authorization,
and audit on both transports:

- **Identity operations** — federated login, step-up, session lifecycle,
  revocation. The identity-provider layer sits behind the SupraSec identity
  port (adapter per provider; Zitadel leading, Logto comparator, #7722), so
  the provider is replaceable without touching consumers.
- **Authorization operations** — PDP decisions with obligations, membership and
  role administration, bounded agent delegation.
- **Evidence operations** — every security decision stamps actor/context
  evidence into SupraRec; verdicts over that evidence are GRCHub's
  (SupraAud), consumed through its generated gateway operations. SecHub writes no verdicts.
- **Administration operations** — operator surfaces for membership, sessions,
  logged-in users, and policy, admin-gated and audited.
- **Operation paths (#7780)** — security JSON operations live under
  `/api/v2/sec/...`, registered only from
  `src/supra/suprasec/gateway/`; legacy security URLs are removed (no
  aliases/redirects). Browser/callback paths (`/login`, `/auth/*`,
  `/.well-known/*`) remain canonical.

A future thin SecAgent (#7721) drives these same operations over MCP with
no code change: the agent owns chat, SecHub owns operations.

## 3. Deployment

**Default today (owner 2026-12-17): one hub, SupraHub only.**
SecHub is wanted in future, not now. The default stack start
runs `suprahub` (+ local model sidecar); security runs in-process
(`SECHUB_MODE=in-process`, the default) and `sechubdb` is not
created or used. The `sechub` compose service is profile-gated
(`profiles: [sechub]`) — configurable, never either/or. Future
enablement is a configuration change only:
enabling the `sechub` profile with `SECHUB_MODE=standalone`
(exact commands: technical documentation,
`docs/architecture/technical/`).
Prerequisite before enabling: table ownership settled (#7911) —
one owner per table, non-owners via generated gateway operations only, no
projections/read-models; today the 36 security tables exist in
both `agentdb` and `sechubdb`, so standalone must not be enabled
until duplication is removed.

SecHub deploys independently as its own service in the container
stack (#7433, standalone platform #6808; technology detail in
`docs/architecture/technical/`): own service,
own database and volume, zero stateful-actor bindings, consumed over
API/MCP only. Inside the monolith today, the same boundary holds by
construction — capability home `src/supra/suprasec/`, barrel-only imports
via `@supra/sec`, census pins proving no deep reach-ins — so extraction to
the standalone service is a deployment change, not a rewrite.

**Standalone service (#7781, SupraSec extraction PR 3).** The `sechub`
compose service runs `src/sechubWorkerEntry.ts` under
own service configuration (loopback
`127.0.0.1:8788`; technology detail in
`docs/architecture/technical/`), own database `sechubdb` (the 36 security tables,
`src/supra/suprasec/data/`), own volume, zero stateful-actor /
workflow / queue bindings. The entry serves only the existing
SupraSec generated gateway operations — `/login`, `/auth/*`,
`/.well-known/oauth-client-id-metadata-document`, `/api/v2/sec/*`,
`/api/v2/me`, `/api/v2/tokens/*`, `/api/v2/auth/*`, the internal
`POST /api/v2/sec/session/resolve`, and `/healthz`; everything else
404s. When `SECHUB_INTERNAL_TOKEN` is configured every non-health
request must present it (`x-sechub-internal-token`, fail-closed
403); session-resolve refuses 503 when no token is configured.

SupraHub consumption is one config switch (`SECHUB_MODE`,
`defaults.sechub` in `src/config/environment.config.json`):
`in-process` (default) dispatches the operations inside SupraHub,
unchanged; `standalone` proxies security paths to SecHub through
the client port (`src/supra/suprasec/gateway/sechubClient.ts`),
fail-closed 503 when unconfigured/unreachable — never a silent
in-process fallback that would split session state across two databases
databases. An unrecognized mode value fails closed to standalone.

Honest remainder: in standalone mode the security *paths* cross
only through the client port, but SupraHub code still imports
SupraSec operation handlers/core in-process for non-path consumers (caller
resolution, execution context, MCP tools, PDP checks inside other
capabilities); those move behind the port (session-resolve is the
first) in follow-on slices. Independence proof still owed at
runtime: compose up both services, sign in through the proxy, and
verify session/membership state lands only in `sechubdb`.

## 4. Ownership

- **Hub owner:** CISO (CISO-bhdm lane). Material risk acceptance stays with
  the human security-accountable executive.
- **SupraSec home:** built with CBO under #7577; boundary agreed in
  #agentic-org before shared-surface slices.
- **Daily governance:** SecHub capability programs (#7666, #7682) report
  movement or named blockers daily under the Composable Platform Program
  rotation (#7665).

## 5. Boundaries

- Within SecHub: SupraSec decides trust (allowed), SupraWho carries the validated context (who) — one security boundary, no duplicate logic. Verdicts and independent proof are GRCHub's (SupraAud, SupraIVV), consumed through generated gateway operations.
- SecHub enforces policy at the generated gateway operation; SupraPre refuses on safety
  invariants. A trust decision is not a risk refusal.
- Sign-in gates every surface; SupraExp renders identity state, never
  decides it.
- GRCHub proves change correctness before merge (SupraIVV) and keeps
  audit verdict records (SupraAud). SecHub consumes both through generated gateway operations;
  neither writes security state, and SecHub writes neither verdicts nor
  verification evidence.
## Consolidation note

This document is the rename/consolidation of the former CISO lane
platform document (owner directive 2026-12-13; that source no longer
exists as a live path — this hub document is its successor): the hub
definition above merged with the CISO lane substance below, one home, no
duplication. Other lanes consolidate into hub documents
(`docs/supra/hubs/<hub>.md`) the same way, indexed from
[`../suprahub.md`](../suprahub.md) and the hubs overview
([README.md](README.md)). Stale items corrected on consolidation:
SessionStore DO deleted (PR #7705 merged 2026-12-13); SupraAud transferred
to GRCHub (owner ruling 2026-12-17); deployment is the container stack (technical detail in
`docs/architecture/technical/`).

## 6. Areas building / optimizing / retiring

- **Building:** #6803 security-out-of-DO program — Sessions (#6837, DO path
  removal #6989), Memberships (#7036), Audit (#7080; audit capability now GRCHub-owned — security evidence seams remain SecHub's), Credentials (#7126),
  Proposals (#7143) done; Quotas (#7173, PR #7178 in flight) next to close.
  Enables: one security platform, the platform database as the only system of record, SupraHub
  consuming Security Hub over its API, zero data migration (re-create through UX).
- **Building:** IAAA with Auth0 epic #945 — stable identities, federated login +
  sessions + step-up, tenant/workspace membership, RBAC+FGA default-deny
  authorization, bounded agent delegation, attributable audit,
  lifecycle/revocation. Enables: one identity and authorization model for the
  whole platform.
- **Building:** DID program #5066 — real `did:web` / `did:key` + VC 2.0,
  replacing the custom unregistered `did:agent:openaimp:*` label. Enables:
  verifiable agent identities instead of an overclaimed label.
- **Optimizing:** Observability #5080 — Grafana Cloud, OTel spans, canonical
  audit store, coded-message catalog. Enables: security events observable in
  one place, with alerts to the operations channel and email.
- **Optimizing:** Rate limiting / quotas (#2842 tiers Free/Plus/Pro; #5047 MCP,
  #5048 A2A filed). Enables: one user cannot burn unbounded compute; tiers
  mean something.
- **Retiring:** SessionStore DO (program close, #6803) — deleted when the last
  family leaves it. Enables: no security state in a DO, ever.
- **Retiring:** DO-backed quota sync path (#7173 retires it); `mas_events`
  audit store (fold into the canonical database audit store, #5264); the legacy
  store-operator gate alongside IAAA. Enables: one of everything, no second
  store to reconcile.

## 7. Gaps and prioritized plan

| # | Gap | Close it | Enables |
|---|-----|----------|---------|
| 1 | #6803 not closed — the 5 gaps + #6808 + delegations + SessionStore DO deletion remain | Close slice by slice, then delete the DO | One security platform, database-only, a hub consuming Security Hub |
| 2 | #6818 workflow dispatch authorization — dispatch is not authorized | Build authorization at dispatch | No unauthorized workflow runs |
| 3 | #5047 / #4994 MCP rate limiting + TBAC — MCP has no rate limiting | Build per-agent throttle + TBAC | MCP cannot be abused unbounded |
| 4 | #3765 threat detection / containment — no system in code | Build detection + response | Threats detected and contained |
| 5 | #5048 A2A per-agent throttling — one shared key, no per-agent throttle | Build per-agent throttle | A2A abuse bounded |
| 6 | #6808 Security Hub independent deployment — code spread across `src/security/`, `src/client/`, routes | Consolidate into one security folder + own deployment | Security Hub independently deployable |
| 7 | Delegations residual — `sessionStore(env)` still serves delegations | Inventory + move to the platform database | Zero `SESSION_STORE` in security code |
| 8 | Threat detection + Secrets UX — nothing exists (#7074, #7075) | Build the UX | Operators can see threats and manage secrets |
| 9 | #6164 display of stored IDP attributes — deferred until after #6803 | Build after #6803 closes | Users page shows stored IDP attributes |
| 10 | §15 owed / close-outs owed on #5164, #5138, #6238/#6259, #6236 (blocked on the stale-identity cleanup) | Post §15 / close per the brief | No open issue without its completion record |

## 8. Sub-issues under #7048 One-Way (filed under #7066)

#7048 (CPO, "One-Way process: one register, one workflow, one way to build") is
the machine check for "defined once and only once": one register
(`tests/one_way_register.json` + `docs/architecture/enterprise/one-way-register.md`), a census
test that fails the build on a duplicate, workflow wiring, recipes, workerd tests,
drift inventory. The SupraSec one-ways are filed as sub-issues of parent #7066
(SupraSec One-Way), itself under #7048. Each registers one of this platform's
canonical one-ways (canonical location, forbidden alternatives, owning lane,
enforcing test):

1. **#7067 one PDP** — one policy decision point. Value: every authorization
   decision goes through the same PDP; no second decision path.
2. **#7068 one canonical audit store** — database table `iaaa_audit_events` is the only
   audit store. Value: one audit record; `mas_events` folds in, no second store.
3. **#7069 one credential shape** — one credential model across service tokens,
   API keys, broker tokens, agent grants. Value: one credential lifecycle;
   no per-type store to drift.
4. **#7070 one rate limiter / quota** — one quota port (`createD1QuotaPort`).
   Value: every residency charges the same #2842 pool; no second counter.
5. **#7071 one revocation meaning** — one revocation semantic across tokens,
   grants, sessions, delegations. Value: revocation means the same everywhere;
   no partial-revocation gap.
6. **#7072 one real DID** — real `did:web` / `did:key` + VC 2.0. Value: agent
   identities are verifiable; the custom label goes.
7. **#7073 one policy source** — the PAP-owned policy snapshot is the only
   policy source. Value: one policy to read; no second representation.
8. **#7074 threat detection** — one detection / containment system. Value:
   threats are detected and contained in one place; no gap.
9. **#7075 Secrets UX** — one secrets management surface. Value: secrets are
   managed through UX; no out-of-band secret handling.
10. **#7076 SupraSec doc refresh** — `suprasec.md` §2 is stale (still says the
    SessionStore DO holds sessions/credentials/proposals). Value: the doc
    matches the database-only reality.

Overall value: without register entries for this platform's one-ways, the census
test cannot catch duplicates in this lane's area. Each entry turns "defined once"
from a convention into a failing build. Field encryption (#6819) was delivered
inside #7126 (AES-256-GCM, key from secret `IAAA_FIELD_ENCRYPTION_KEY`, missing
key fails closed) — check whether #6819 can close.

## 9. References

- Fleet operating plan: `docs/plans/agentic-fleet-operating-plan.md`
- Security-out-of-DO program: #6803 (Phase 0 #6804; slices #6837, #6989, #7036,
  #7080, #7126, #7143, #7173)
- Security Hub service catalog (12 services):
  `docs/architecture/domains/security/sechub-architecture.md`
- IAAA epic: #945; DID program: #5066; Observability: #5080
- One-Way process: #7048 (CPO); SupraSec One-Way parent #7066
- Platform definition: `docs/supra/suprahub.md`; capability owners:
  `config/brand.json`


## Document index

SecHub documents — plans, architecture, design, this hub document,
fleet memory, capability documents, and SupraWays — are listed in one
place only: the master index [docs/index.md](../../index.md). This
document does not duplicate that listing.

SecHub not deployed (profile-gated off); no extraction until owner authorizes; fix SupraHub first. #CISO-bhdm
