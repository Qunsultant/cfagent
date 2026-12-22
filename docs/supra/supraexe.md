# SupraExe — the broker order execution capability

**Status:** Capability document, 2026-12-01. Issue: #7033.
**Capability map:** [`supralab.md`](supralab.md). **Execution account:**
[`supraflo.md`](supraflo.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraExe owns broker order execution: orders and fills. It performs the
broker-order side effect as an authorized step within a SupraFlo run — not as
a second engine. Execution is paper-first today; institutional routing
algorithms are incomplete.

SupraExe does not size positions or set risk limits. SupraCap sizes;
SupraPre sets the limits that gate execution.

## 1. Execution contract

1. **One order, one broker, one record.** An order names its broker, its
   terms, and its fill. Orders and fills reconcile in D1; an order without a
   record did not happen.
2. **Execution is a step, not an engine.** Broker orders execute as
   authorized steps inside a SupraFlo run, under lifecycle controls. SupraExe
   never runs its own job system beside SupraFlo's.
3. **Approval gates execution.** Order placement and cancellation pass
   through the approvals queue. An order without its gate is not an order.
4. **Paper-first.** Execution runs paper-first until live routing is proven.
   A live order that was never paper-proven is not an execution; it is a
   gamble.

## 2. Execution on main

Broker execution exists (paper-first) in Workers broker adapters, with
`TRADE_WORKFLOW` for approval/lifecycle coordination, D1 orders/fills/
reconciliation, and the `TradingAgent` DO where agent-backed. Institutional
routing algorithms are incomplete.

## 3. Boundaries

- **SupraExe vs SupraCap:** SupraCap sizes positions. SupraExe places the
  orders those sizes imply. Execution never sizes.
- **SupraExe vs SupraPre:** SupraPre sets risk limits and refuses by name.
  SupraExe executes inside those limits. A refusal stops execution; execution
  never overrides a refusal.
- **SupraExe vs SupraPay:** SupraPay gates and proves payment for priced
  actions. SupraExe executes broker orders. Payment proof is not an order
  and an order is not a payment.
- **SupraExe vs SupraFlo:** Orders execute as authorized steps within a
  SupraFlo run. SupraExe is the step's effect, not a second executor.

## 4. Landed vs open

**Landed on main:**

- Broker execution (paper-first) with approval/lifecycle coordination and
  D1 orders/fills/reconciliation.

**Open:**

- Institutional routing algorithms incomplete (supralab.md §4). The gap is a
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
| Broker execution | Orders and fills; paper-first; approval/lifecycle coordination; D1 orders/fills/reconciliation | Workers broker adapters; `TRADE_WORKFLOW`; `TradingAgent`, supralab.md §3 |

**Qualities:** loosely coupled through named ports/doors/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.

**DO-exit D1 adapters (#7530):** `src/supra/supraexe/adapters/d1LadderStateAdapter.ts` landed in the capability home as portable ANSI SQL D1 adapters (no runtime DDL, no SQLite-specific SQL; census `docs/architecture/data/do-adapter-census-7530.md`). Consumers move off the DO adapters in the consumer async-ification slice; until then these adapters are landed-but-not-yet-consumed, not a completed migration.
- #8059: broker seed list in `src/supra/supraexe/seeds/brokers.ts` — five rows (alpaca, etrade, public, tastytrade, ibkr), modes/account types evidenced by broker catalog, human approval before trade invariant, credential references only. Provider rows separate in SupraTap seeds.
## Providers vs brokers (#8055, owner 2026-12-20)

SupraExe is the broker execution home (`adapters/brokers/<name>/`):
orders, positions, balances, human approval before trade. Provider
data reads live in SupraTap/SupraRes `adapters/providers/<name>/`,
read-only. Standard structure complete incl. `seeds/`. Pin:
`tests/provider_broker_structure_pin_8055.test.ts`.
