# SupraPre — the pre-execution risk capability

**Status:** Capability document, 2026-12-01. Issue: #7033.
**Capability map:** [`supralab.md`](supralab.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraPre owns deterministic pre-execution and real-time risk: limits,
circuit breakers, kill switches. Its product is the refusal, by name: when a
limit fails, SupraPre refuses and names the invariant that failed. A refusal
is never silent and never bypassable from the UX.

SupraPre is not a policy engine for trading decisions. Guards refuse only on
safety invariants; trading judgment belongs elsewhere.

## Ownership (owner decision 2026-12-22)

| Owns | Does not own |
|---|---|
| Pre-execution risk limits, circuit breakers, kill switches, refusal by name | Sizing, data adapters, order placement |

Consumption flow: [`../architecture/enterprise/capability-flow.md`](../architecture/enterprise/capability-flow.md). Provider/broker homes and data modes: [`../architecture/solution/supratap-solution.md`](../architecture/solution/supratap-solution.md).

## 1. Guard contract

1. **Refusals are by name.** A refusal names the invariant that failed.
   A refusal without a name is not a refusal; it is an outage.
2. **Guards are deterministic.** The same inputs produce the same guard
   outcome. A non-deterministic guard is not a guard.
3. **Limits are versioned records.** Limits, refusals, and outcomes are
   versioned D1 records. A limit that lives only in code is drift.
4. **Honest status.** Guards exist; the full deterministic risk engine is
   incomplete. A guard that exists is claimed; an engine that does not is
   not.

## 2. Risk guards on main

Guards exist, in Workers deterministic guards with D1 versioned
limits/refusals/outcomes. The full deterministic risk engine is incomplete.

## 3. Boundaries

- **SupraPre vs SupraExe:** SupraPre gates SupraExe — pre-execution and
  real-time. Execution happens inside the limits; a refusal stops it.
- **SupraPre vs SupraCap:** SupraCap allocates within its mandate.
  SupraPre refuses on safety invariants. Allocation never overrides a
  refusal.
- **SupraPre vs SupraSec:** SupraSec decides trust policy (identity, access,
  membership). SupraPre refuses on safety invariants. A trust decision is
  not a risk refusal and a risk refusal is not a trust decision.
- **SupraPre vs SupraExp:** Refusals are shown by name in the UX, never
  overridden, never hidden. The UX renders the refusal; it does not decide
  it.

## 4. Landed vs open

**Landed on main:**

- Deterministic guards with D1 versioned limits/refusals/outcomes.

**Open:**

- Full deterministic risk engine incomplete (supralab.md §4). The gap is a
  stated boundary, not a tracked issue in this record.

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
| Risk guards | Limits; circuit breakers; kill switches; refusals by name; D1 versioned limits/refusals/outcomes | Workers deterministic guards, supralab.md §3 |

**Qualities:** loosely coupled through named ports/gateway/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.
