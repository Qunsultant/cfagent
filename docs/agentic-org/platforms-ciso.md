# Security & trust platform — CISO lane

Owner lane: CISO-bhdm (`lane:ciso`). Companion to the fleet operating plan
(`docs/agents/operating-plan.md`); this doc holds the CISO lane's substance so the
overall plan holds no lane's work.

## 1. What SupraHub platform this lane owns

**The Security & trust platform (Security Hub).** The owned SupraHub capability is
**SupraSec** (security and trust — identity, access, membership, policy
enforcement, and threat detection): `config/brand.json` names the owner **CISO**
and the platform **"Security & trust platform"**, route tab `security-hub`.
SupraPre (pre-execution safety) is CRO-owned (Risk platform); SupraLin (lineage) is
CDO/CRO-owned; this lane consumes both and does not own them. No other SupraHub
platform is owned by this lane.

## 2. Capabilities, runtime, dependencies

**Capabilities:** SupraSec (owned), SupraRec (one ledger — the canonical audit
store), SupraReg (one registry), SupraSet (one configuration), SupraWho
(identity), SupraFlo (the only executor — security operations run as jobs where
applicable), SupraPub (delivery of security alerts and notifications), SupraTik
(scheduled security jobs, e.g. resource rollups and cap alerts).
**Runtime:** Cloudflare Worker + D1. Security Hub is a Worker-based platform
backed by D1, exposing the security API over HTTP; SupraHub consumes it over
that API (Service Binding preferred, direct `fetch()` otherwise), presenting a
service identity — the PDP decides, and callers fail closed if Security Hub is
unreachable. No DOs for security work: a Durable Object keeps only the agent
chat turn. No security API, service, MCP, or job runs in a DO, and no security
data lives in a DO.
**Non-SupraHub products:** none directly owned. Security Hub guards every
product (trading, payments, research) through the IAAA gate; it owns no product
of its own.
**Common capabilities used:** SupraRec, SupraReg, SupraSet, SupraWho, SupraPub
— the single substrate for runs, bindings, config, identity, and delivery.
**Not used, with why:** SupraBox (sandboxing — security enforcement is policy
evaluation, not sandboxed execution), SupraSim (simulation — not in security
scope), SupraCap/SupraExe (live capital/execution — guarded by SupraSec, not
owned), SupraSyn (tool synthesis — not in security scope), SupraKno/SupraAud
(RSI — separate scope).

## 3. Areas building / optimizing / retiring

- **Building:** #6803 security-out-of-DO program — Sessions (#6837, DO path
  removal #6989), Memberships (#7036), Audit (#7080), Credentials (#7126),
  Proposals (#7143) done; Quotas (#7173, PR #7178 in flight) next to close.
  Enables: one security platform, D1 as the only system of record, SupraHub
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
  one place, with alerts to Slack and email.
- **Optimizing:** Rate limiting / quotas (#2842 tiers Free/Plus/Pro; #5047 MCP,
  #5048 A2A filed). Enables: one user cannot burn unbounded compute; tiers
  mean something.
- **Retiring:** SessionStore DO (program close, #6803) — deleted when the last
  family leaves it. Enables: no security state in a DO, ever.
- **Retiring:** DO-backed quota sync path (#7173 retires it); `mas_events`
  audit store (fold into the canonical D1 audit store, #5264); the legacy
  store-operator gate alongside IAAA. Enables: one of everything, no second
  store to reconcile.

## 4. Gaps and prioritized plan

| # | Gap | Close it | Enables |
|---|-----|----------|---------|
| 1 | #6803 not closed — the 5 gaps + #6808 + delegations + SessionStore DO deletion remain | Close slice by slice, then delete the DO | One security platform, D1-only, a hub consuming Security Hub |
| 2 | #6818 workflow dispatch authorization — dispatch is not authorized | Build authorization at dispatch | No unauthorized workflow runs |
| 3 | #5047 / #4994 MCP rate limiting + TBAC — MCP has no rate limiting | Build per-agent throttle + TBAC | MCP cannot be abused unbounded |
| 4 | #3765 threat detection / containment — no system in code | Build detection + response | Threats detected and contained |
| 5 | #5048 A2A per-agent throttling — one shared key, no per-agent throttle | Build per-agent throttle | A2A abuse bounded |
| 6 | #6808 Security Hub independent deployment — code spread across `src/security/`, `src/client/`, routes | Consolidate into one security folder + own deployment | Security Hub independently deployable |
| 7 | Delegations residual — `sessionStore(env)` still serves delegations | Inventory + move to D1 | Zero `SESSION_STORE` in security code |
| 8 | Threat detection + Secrets UX — nothing exists (#7074, #7075) | Build the UX | Operators can see threats and manage secrets |
| 9 | #6164 display of stored IDP attributes — deferred until after #6803 | Build after #6803 closes | Users page shows stored IDP attributes |
| 10 | §15 owed / close-outs owed on #5164, #5138, #6238/#6259, #6236 (blocked on the stale-identity cleanup) | Post §15 / close per the brief | No open issue without its completion record |

## 5. Sub-issues under #7048 One-Way (filed under #7066)

#7048 (CPO, "One-Way process: one register, one workflow, one way to build") is
the machine check for "defined once and only once": one register
(`tests/one_way_register.json` + `docs/architecture/one-way-register.md`), a census
test that fails the build on a duplicate, workflow wiring, recipes, workerd tests,
drift inventory. The SupraSec one-ways are filed as sub-issues of parent #7066
(SupraSec One-Way), itself under #7048. Each registers one of this platform's
canonical one-ways (canonical location, forbidden alternatives, owning lane,
enforcing test):

1. **#7067 one PDP** — one policy decision point. Value: every authorization
   decision goes through the same PDP; no second decision path.
2. **#7068 one canonical audit store** — D1 `iaaa_audit_events` is the only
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
    matches the D1-only reality.

Overall value: without register entries for this platform's one-ways, the census
test cannot catch duplicates in this lane's area. Each entry turns "defined once"
from a convention into a failing build. Field encryption (#6819) was delivered
inside #7126 (AES-256-GCM, key from secret `IAAA_FIELD_ENCRYPTION_KEY`, missing
key fails closed) — check whether #6819 can close.

## 6. References

- Fleet operating plan: `docs/agents/operating-plan.md`
- Security-out-of-DO program: #6803 (Phase 0 #6804; slices #6837, #6989, #7036,
  #7080, #7126, #7143, #7173)
- Security Hub service catalog (12 services):
  `docs/architecture/security/security-hub-service-catalog.md`
- IAAA epic: #945; DID program: #5066; Observability: #5080
- One-Way process: #7048 (CPO); SupraSec One-Way parent #7066
- Platform definition: `docs/supra/suprahub.md`; capability owners:
  `config/brand.json`
