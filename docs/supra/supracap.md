# SupraCap — the capital allocation capability

**Status:** Capability document, 2026-12-01. Issue: #7033.
**Capability map:** [`supralab.md`](supralab.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraCap owns capital and position allocation across strategies: allocation
decisions — how much, how many positions, whether to allocate within its
mandate. It sizes; it never places an order.

SupraCap does not place orders. SupraExe places the orders that allocation
implies.

## Ownership (owner decision 2026-12-22)

| Owns | Does not own |
|---|---|
| Capital allocation and position sizing within mandate | Data adapters, risk refusal, order placement |

Consumption flow: [`../architecture/enterprise/capability-flow.md`](../architecture/enterprise/capability-flow.md). Provider/broker homes and data modes: [`../architecture/solution/supratap-solution.md`](../architecture/solution/supratap-solution.md).

## 1. Allocation contract

1. **Allocation is a decision with a mandate.** An allocation decision names
   its amount, its position count, and the mandate it allocates within.
   Allocation outside the mandate is not allocation; it is a refusal waiting
   to happen.
2. **Sizing is deterministic.** Allocation services are deterministic; the
   same inputs produce the same sizes. A non-deterministic size is not a
   size.
3. **Records are D1.** Portfolio, position, and allocation records live in
   D1. An allocation without a record did not happen.
4. **Honest status.** Position sizing exists; dynamic multi-strategy
   allocation is incomplete. A capability that does not yet allocate
   dynamically does not claim to.

## 2. Allocation on main

Position sizing exists, in Workers deterministic allocation services with D1
portfolio/position/allocation records. Dynamic multi-strategy allocation is
incomplete.

## 3. Boundaries

- **SupraCap vs SupraExe:** SupraCap sizes positions. SupraExe places the
  orders. Allocation never places an order.
- **SupraCap vs SupraPre:** SupraPre refuses on safety invariants.
  SupraCap allocates within its mandate. A refusal stops allocation;
  allocation never overrides a refusal.
- **SupraCap vs SupraAud:** SupraAud judges performance. SupraCap allocates
  on the basis of mandates, not on the basis of re-judging a verdict.
- **SupraCap vs SupraRev:** SupraRev reports what was earned. SupraCap
  decides where capital goes next. Reporting is not allocation.

## 4. Landed vs open

**Landed on main:**

- Position sizing with D1 portfolio/position/allocation records.

**Open:**

- Dynamic multi-strategy allocation incomplete (supralab.md §4). The gap is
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
| Capital allocation | Allocation decisions; position sizing; D1 portfolio/position/allocation records | Workers deterministic allocation services, supralab.md §3 |

**Qualities:** loosely coupled through named ports/gateway/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.
