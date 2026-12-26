# SupraExe — the broker order execution capability

**Status:** Capability document, 2026-12-01. Issue: #7033.
**Capability map:** [`supralab.md`](supralab.md). **Execution account:**
[`supraflo.md`](supraflo.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraExe owns order placement, order lifecycle, and fills for every asset
type. It consumes real-time data through SupraTap and performs the order
side effect as an authorized step within a SupraFlo run — not as a second
engine, and with no broker/provider adapters of its own. Execution is
paper-first today; institutional routing algorithms are incomplete.

SupraExe does not size positions or set risk limits. SupraCap sizes;
SupraPre sets the limits that gate execution.

## Ownership (owner decision 2026-12-22)

| Owns | Does not own |
|---|---|
| Order placement, order lifecycle, fills, asset-type execution rules | Broker/provider adapters (consumes SupraTap real-time), sizing, risk limits |

Consumption flow: [`../architecture/enterprise/capability-flow.md`](../architecture/enterprise/capability-flow.md). Provider/broker homes and data modes: [`../architecture/solution/supratap-solution.md`](../architecture/solution/supratap-solution.md).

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

Broker execution exists (paper-first), with `TRADE_WORKFLOW` for
approval/lifecycle coordination, orders/fills/reconciliation records, and
real-time data consumed through SupraTap. Institutional routing
algorithms are incomplete.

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
| Broker execution | Orders, lifecycle, and fills; paper-first; approval/lifecycle coordination; orders/fills/reconciliation records | SupraTap real-time data; `TRADE_WORKFLOW`, supralab.md §3 |

**Qualities:** loosely coupled through named ports/doors/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.

**DO-exit D1 adapters (#7530):** `src/supra/supraexe/adapters/d1LadderStateAdapter.ts` landed in the capability home as portable ANSI SQL D1 adapters (no runtime DDL, no SQLite-specific SQL; census `docs/architecture/domains/data/do-adapter-census-7530.md`). Consumers move off the DO adapters in the consumer async-ification slice; until then these adapters are landed-but-not-yet-consumed, not a completed migration.
- #8059 broker seed rows still sit in `src/supra/supraexe/seeds/brokers.ts`,
  predating the 2026-12-22 decision; broker definitions belong with the
  SupraTap broker adapters and SupraReg catalogue metadata. Correcting the
  seed home is code work outside the document change.
## Providers vs brokers (owner decision 2026-12-22, supersedes #8055)

SupraExe holds no broker or provider adapters. Brokers live only in
`supratap/adapters/brokers/` and providers only in
`supratap/adapters/providers/`. SupraExe consumes SupraTap real-time data
and places orders only after SupraCap sizing, SupraPre risk clearance, and
human approval.

## Trading doors (Orchestrator extraction)

The eight trading tools (`propose_stock_trade`,
`propose_options_trade`, `get_trading_accounts`,
`get_trading_positions`, `get_trading_quote`,
`start_trade_approval`, `decide_trade_approval`,
`get_trade_approval_status`) are Declared Doors in
`src/supra/supraexe/doors/tradingMcpTools.ts` (framework via
`@supra/via/doors`, #8421) over
`tradingDoor.ts`, schemas in `core/tradingDoorSchemas.ts`.
Scopes mcp:trade / mcp:read and approval HITL on
start/decide are preserved; proposals remain preview-only and
settlement stays behind the approval workflow.

Approval ticket (#8388): slack_send_pre_trade_approval moved from
Orchestrator meshDoors to a SupraExe Declared Door
(`doors/approvalTicketDoor.ts`, declared in `tradingMcpTools.ts`).
Scope mcp:trade, HITL approval, sync; posts the ticket only.
proposerDid is derived server-side from the acting login, never
caller-supplied.
## DO exit batch (#8470)

Trading door executes in the Worker: `tradingDoor.ts` calls the
free-function trading executor (env, explicit acting login) directly;
no TradingAgent DO stub, no `tradingAgent` env port. Approval
start/decide ride the TRADE_WORKFLOW binding; settle stays
workflow-called only, money fail-closed preserved.

SupraPub conformance (#8446): approval ticket executor import repointed to SupraPub slack dispatch entry; no SupraExe behavior change, gateway definitions per #8523.

SupraExe Declared Doors migrated onto the one operation definition (#8578 slice 1): schema/permission/named service in `defineDoor`, names/scopes/HITL/execution unchanged.

## Tastytrade execution home (issue 8042)

Owner ruling: data in SupraTap, execution in SupraExe.
`src/supra/supraexe/adapters/brokers/tastytrade/platform.ts`
(`TastytradeTradingPlatform`) composes the SupraTap data platform and
adds the write path only: order preview (dry-run), human-approved
execution, placement, and cancel. Human approval before any trade.
## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 1 file(s) under `src/supra/supraexe/`
(seeds/index.ts). Seed definitions live in `src/supra/supraexe/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

Gateway #8769: operations defined once with `defineOperation`, API+MCP through the one Hono middleware gateway (`registerApiOperations`/`registerMcpOperations`); baseline `docs/architecture/standards/suprahub-development-process.md`.
