# SupraPay — the one payments path

**Status:** Capability document, 2026-12-01. Issue: #7013.
**Capability map:** [`supralab.md`](supralab.md). **Ledger translation:**
`src/payments/ledger.ts`. **Price gate:** `src/data/priceCataloguePorts.ts`.

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraPay owns the one payments path: how a priced action is gated, charged or
covered, verified, receipted, compensated when the paid work cannot start,
and reconciled against the payments ledger. A paid action must not run on an
unapproved price, an unverified payment proof, or a receipt minted for a
payment that never happened.

SupraPay is the payments path, not the broker execution path. SupraExe routes
and executes broker orders; SupraCap sizes allocation; SupraPre gates trading
risk; SupraRec records run evidence. SupraPay answers whether the platform may
charge/cover the action and what payment evidence proves it.

## 1. What SupraPay owns

| Payment fact | SupraPay rule                                                                                                                                            |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Price        | Prices are operator data in the price catalogue. Only an approved effective price may be charged; a missing, invalid, or proposed price fails closed.    |
| Budget       | Agent spend is checked against BudgetGuard state derived from the payments ledger of record, not from a second spend store.                              |
| Proof        | A paid action runs only against verified payment/coverage evidence. Simulated or self-minted receipts are not payment proof.                             |
| Receipt      | A completed payment/coverage outcome records payer/actor attribution, amount, gateway/rail, idempotency key, status, and receipt linkage.                |
| Compensation | When covered/paid work cannot start, the compensation is the recorded credit/outcome the payment flow defines — never a silent free run dressed as paid. |
| Saga leg     | Paid screener → trade composition is a saga over SupraPay's payment leg; the saga never places an order itself and never invents what to trade.          |

## 2. Payments path today

### Price-catalogue gate

`PriceCatalogue` (`src/data/priceCataloguePorts.ts`) stores per-run and
premium prices as operator data. `getApprovedPrice` returns a chargeable
price only when the effective entry exists, is valid, and is approved. A
proposed price fails closed exactly like a missing one. Approving a price is
an operator/CPO act recorded with approver and time; no agent approves
prices.

Seed prices are write-time data only. The gate never reads a code constant as
a fallback price.

### Payments ledger and BudgetGuard

The payment ledger of record is `mas_transactions`. `src/payments/ledger.ts`
is the translation/transport layer between PaymentsAgent/BudgetGuard shapes
(cents, agent ids, idempotency keys) and that ledger. BudgetGuard state is
derived from ledger rows, so guard truth and ledger spend cannot diverge into
two stores.

Attribution is explicit: PaymentsAgent-origin rows carry
`payments-agent:<agentId>` session attribution and the BudgetGuard idempotency
key as `gatewayRef`; outbound agentic-payments spend is attributed to the
orchestrator identity the guard budget-checks. Inbound earnings and simulated
rows never count as spend. A payment that cannot reach the ledger owner fails
loud rather than recording into the void.

### Paid-run submission and receipts

Paid screen submission resolves catalogue price, budget, receipt contact, and
coverage/payment before starting the paid run. The mesh screen door refuses
by name when the budget check fails, when a required receipt email is absent
or malformed, or when payment/coverage does not land. One PaymentWorkflow run
is submitted per run-request; terminal payment outcomes name whether the
screen started, payment is still required, coverage is required, approval was
rejected, payment expired, or a replacement-run credit was issued.

Receipts name the payer from verified session/actor identity. Without a
verified payer, the paid action refuses rather than attributing payment to an
invented identity. NLQ paid actions likewise refuse when no verified x402
payment can be collected: nothing executes and no simulated receipt is minted.

### Saga composition

The cross-domain saga composes paid screener → journey approval → trade leg.
Saga blocks and legs are catalogued in `src/workflows/blocks/sagaBlocks.ts`
and `src/workflows/legRegistry.ts`; journey decisions refuse saga-id mismatch;
compensation disclosure is single-sourced in
`src/workflows/sagaCompensation.ts`; terminal outcomes are noticed and audited
through the saga terminal path. The saga proposes through existing trading
machinery and never places an order itself.

## 3. Landed vs open

**Landed on main:**

- Price-catalogue port with approved-price fail-closed charging reads.
- Payments ledger translation and BudgetGuard derivation from
  `mas_transactions`.
- Paid screen submission through PaymentWorkflow with named payment outcomes
  and receipt-email refusal states.
- Saga workflow blocks/legs, journey gate, compensation disclosure, and
  terminal outcome notices.

**Open:**

- #2041 remains open as the cross-domain saga enhancement record; SupraPay
  documents the payment leg and saga facts on main without claiming every
  saga outcome in #2041 is complete.
- #3554 (payment workflow stages onto the one engine) and #3555 (saga
  workflow stages onto the one engine) remain open. Payment and saga families
  are declared stage families today, but their full SupraFlo stage-runner
  adoption is not claimed complete.
- The payments ledger of record is still the OrchestratorAgent-owned
  `mas_transactions` store reached through the ledger translation layer. That
  is current fact, not a second SupraPay ledger contract; any D1 estate move
  follows the data programme rather than this docs slice.

## 4. Boundaries

- **SupraPay vs SupraExe:** SupraPay charges/covers priced platform actions
  and agent payments. SupraExe executes broker orders after trading gates.
- **SupraPay vs SupraPre:** SupraPre gates trading risk. SupraPay gates price
  approval, budget, payment proof, and coverage for paid actions.
- **SupraPay vs SupraCap:** SupraCap decides allocation/sizing. SupraPay does
  not size positions.
- **SupraPay vs SupraRec:** SupraPay produces payment/receipt evidence.
  Run-related payment facts become run evidence through SupraRec records;
  the payments ledger remains the payment reconciliation record.
- **SupraPay vs SupraSub:** SupraSub owns billing servicing (subscription
  state, invoices, refunds); SupraPay owns the payment leg (price gate,
  proof, receipts). A refund approval is SupraSub's; the money movement
  that settles it is SupraPay's.
- **SupraPay vs SupraWho:** payer/actor attribution comes from SupraWho
  context or verified session identity. SupraPay never invents a payer.
- **SupraPay vs SupraPub:** SupraPub publishes run outputs. A payment receipt
  email or outcome notice may be delivered through channels, but the payment
  outcome itself is SupraPay's record.

## 5. W answers

SupraPay answers **How much** first. It also answers **Whether** a charge may
proceed, **Whom** the payment is attributed to/from, and **Whither** the
payment rail settles. That span is legitimate for a money path: amount,
authorization, attribution, and settlement destination are one payment fact,
while price approval and trading-risk decisions remain outside SupraPay.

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

| Product                     | Complete features                                                                                                                                                                                                                                                                                                                                                                                                     | Evidence                                                                                                |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Price catalogue             | Per-run families `stock`, `goal`, `options`, `strategy`; premium families `options-scan`, `market-research`, `stock-signals`; entry `id`, `family`, `priceUSD`, `updatedAtMs`, `approvalStatus` (`proposed`/`approved`), `approvedBy`, `approvedAtMs`, `productId`, `segment`, `version`, `effectiveFromMs`, `effectiveToMs`; `getPrice`, `getEntry`, `getApprovedPrice`; proposed/missing/invalid price fails closed | `src/data/priceCataloguePorts.ts`                                                                       |
| Payments ledger translation | `PaymentRecord` `id`, `agentId`, `operation`, `amountCents`, `timestamp`, `idempotencyKey`, `status` (`pending`/`verified`/`failed`); ledger row session `payments-agent:<agentId>`, action `micropayment`, gateway `x402`, gatewayRef idempotency key, status `completed`; fail-loud ledger-owner unbound/unreachable                                                                                                | `src/payments/ledger.ts`                                                                                |
| BudgetGuard derivation      | Derive daily spend and seen idempotency keys from `mas_transactions`; PaymentsAgent rows scoped by agent; agentic outbound x402/mpp spend attributed to `orchestrator`; inbound earnings and simulated rows excluded                                                                                                                                                                                                  | `deriveBudgetGuardState`                                                                                |
| Paid-run submission         | Catalogue price resolution; PaymentsAgent budget check; receipt-email in-turn/seam resolution; malformed/missing receipt-email refusal; one PaymentWorkflow per run-request; terminal outcomes `payment_required`, coverage-required, approval-rejected, expired, covered/paid-but-screen-failed credit, free-code no-credit, started                                                                                 | `src/agents/orchestrator/meshScreenDoor.ts`, `src/supra/supraflo/adapters/paymentWorkflowSubmission.ts` |
| Receipts/attribution        | Verified payer only; receipt email source stamped; usage reconciliation by `receiptId`/`tx_<receiptId>`; tenant never invented for x402/legacy rows                                                                                                                                                                                                                                                                   | #4435, `src/agents/orchestrator/usageEventsReconcile.ts`                                                |
| Saga payment leg            | Stage families `payment` and `saga`; saga blocks/legs; journey gate saga-id mismatch refusal; compensation disclosure single source; terminal outcome notice; trade leg never places order itself                                                                                                                                                                                                                     | `src/workflows/blocks/sagaBlocks.ts`, `src/workflows/saga*`, #2041 open                                 |
| One-engine adoption         | Payment stages onto one engine and saga stages onto one engine — open targets                                                                                                                                                                                                                                                                                                                                         | #3554, #3555                                                                                            |

**Qualities:** loosely coupled through named ports/doors/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.

Commercial doors (Phase B batch 1, #7388): 24 operations live in `src/supra/suprapay/doors/commercialRoutes.ts` behind the barrel, categorized as SupraPay in the catalogue with response projection enforced — rule supravia-SW-9 in [`supraways/supravia-supraway.md`](supraways/supravia-supraway.md), programme state in [`supravia.md`](supravia.md).

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 2 file(s) under `src/supra/suprapay/`
(index.ts, seeds/index.ts). Seed definitions live in `src/supra/suprapay/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

## SupraPay one-definition operations (#8030 successor, gateway #8769)

The ten payment operations (draft_payment, confirm_payment_draft,
get_payment_gateways, get_transactions, paid_options_screener,
paid_market_research, agentic_wallet_status, check_payment_budget,
get_payment_budget, get_payments_overview) are defined once in
`src/supra/suprapay/operations.ts` (schema + permission + service);
the one Hono middleware gateway generates `api_pay_<operation>`
REST/OpenAPI and `registerMcpOperations` generates the MCP tool
from the same definition. Scope stays `mcp:payments` exactly;
confirm_payment_draft keeps HITL confirm. Served MCP names are canonical `mcp_pay_<operation>`; chat, catalogue, budget-product and scope consumers rerouted in the same PR, no grandfathered names. Handlers live in `src/supra/suprapay/core/paymentOperations.ts`
(moved, never copied); the emptied agentic-payment command file is
archived path-mirrored zero-live. Legacy census shrinks by exactly
these ten MCP entries (268 -> 258).
