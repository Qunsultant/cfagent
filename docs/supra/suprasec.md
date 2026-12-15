# SupraSec — the security and trust capability

**Status:** Capability document, 2026-12-01. Issue: #7033.
**Capability map:** [`supralab.md`](supralab.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraSec owns security and trust: identity, access, membership, policy
enforcement, and threat detection. It guards the platform. A security finding
cannot be overruled by an agent seeking release — that is the CISO boundary
(platforms.md §2), and it holds for every lane.

SupraSec does not execute jobs, decide when work fires, or carry the
execution context. It decides trust; SupraWho carries the context that trust
decision travels in.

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

| Product | Complete features | Evidence |
|---|---|---|
| SecurityHub / IAAA | Identity; access; membership; policy enforcement | Workers identity/policy enforcement; D1 policy/membership/session/credential/audit state; supralab.md §3 |

**Qualities:** loosely coupled through named ports/doors/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.
