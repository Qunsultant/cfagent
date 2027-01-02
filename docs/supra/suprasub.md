# SupraSub — the billing-servicing capability

**Status:** Capability document, 2026-12-01. Issue: #7033.
**Capability map:** [`supralab.md`](supralab.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraSub owns billing servicing: subscriptions, invoices, and refunds as a
commercial surface. A subscription is a plan, a period, a price binding, and a
billing policy; an invoice is the record of what a period cost; a refund is a
policy decision executed under approval. SupraSub services the commercial
relationship; it does not collect the money. **Billing servicing is not the
payment leg:** SupraPay owns the payment path (price gate, proof, receipts).
SupraSub decides what a subscriber owes and what a refund returns; SupraPay
moves the money.

SupraSub does not execute jobs, approve prices, or allocate capital. SupraFlo
executes the billing jobs; the operator catalogue approves prices; SupraCap
decides allocation.

## 1. Servicing contract

1. **One subscription, one plan binding.** A subscription binds a plan to a
   Stripe price id through `stripePriceByPlan`, the operator-mapped binding
   between a plan and its price. A plan with no mapped price fails closed at
   checkout — it never invents a price.
2. **Policy is data, not code.** Billing periods, dunning retries, grace
   days, downgrade timing, and proration live in the billing policy
   (`PROPOSED_SEED_BILLING_POLICY`, D1-backed), editable through UX. A
   billing rule that lives only in code is drift.
3. **Refunds are policy decisions.** A refund kind is approved or not by
   policy; approval configures policy only and never requests, approves, or
   executes a refund by itself. Execution stays human-in-the-loop.
4. **Honest status.** A billing path marked live must name its verification.
   A checkout that fails closed for lack of a mapped price is not a live
   checkout.

## 2. Billing servicing on main

The Billing tab and servicing panel are live (`BillingServicingPanel`,
`BillingPolicySection`, `UsageBillingSection`, `billingPolicyApi`, D1 billing
policy adapter). Subscription checkout exists as
`POST /payments/agentic/commercial/subscription/billing-checkout` (mint a
subscription-mode Stripe session) and `billing-purchase` (fulfil from a
retrieved session) in `src/agents/routes/agenticPayments.ts`. The seed policy
starts with `stripePriceByPlan: {}` — empty until the operator maps a price
through UX — so subscription checkout fails closed until configured. Both
refund kinds (subscription, pay-per-run) are approved by policy; the owner
live steps for the first Test-Subs checkout remain open (#2405 line 6).

## 3. Boundaries

- **SupraSub vs SupraPay:** SupraSub services subscriptions, invoices, and
  refunds. SupraPay gates and proves payment and moves the money. A checkout
  is SupraSub's surface over SupraPay's payment leg; a receipt is SupraPay's
  proof of SupraSub's charge.
- **SupraSub vs SupraSku:** SupraSku owns products and product codes.
  SupraSub services subscriptions to those products. A product without a
  code has nothing to subscribe to; a subscription without a product is not
  a subscription.
- **SupraSub vs SupraCap:** SupraCap decides allocation of capital across
  strategies. SupraSub services what subscribers owe; it does not decide
  where capital goes.
- **SupraSub vs SupraSec:** Membership and access policy is SupraSec's.
  SupraSub reads who may be billed; it does not decide who may access.

## 4. Landed vs open

**Landed on main:**

- Billing tab, servicing panel, billing policy (D1-backed, UX-editable).
- Subscription checkout routes (`billing-checkout`, `billing-purchase`).
- Both refund kinds approved by policy.

**Open:**

- #2405 line 6 — owner live steps for the first Test-Subs subscription
  checkout: the operator must map a Stripe price id (`stripePriceByPlan` is
  empty by seed) before checkout can succeed.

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
| Billing servicing | Billing tab; servicing panel; policy section; usage billing; D1-backed billing policy, UX-editable | `BillingServicingPanel`, `BillingPolicySection`, `UsageBillingSection`, `billingPolicyApi` |
| Subscription checkout | Mint subscription-mode Stripe session; fulfil from retrieved session; operator-mapped price binding; fails closed without a mapped price | `POST /payments/agentic/commercial/subscription/billing-checkout`, `billing-purchase`, `stripePriceByPlan: {}` seed |
| Refunds | Subscription + pay-per-run refund kinds approved by policy; approval configures policy only; execution stays human-in-the-loop | Billing policy, #2405 line 6 open |

**Qualities:** loosely coupled through named ports/doors/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.

Commercial doors (Phase B batch 1, #7388): 21 operations live in `src/supra/suprasub/doors/commercialRoutes.ts` behind the barrel, categorized as SupraSub in the catalogue with response projection enforced — rule supravia-SW-9 in [`supraways/supravia-supraway.md`](supraways/supravia-supraway.md), programme state in [`supravia.md`](supravia.md).

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 2 file(s) under `src/supra/suprasub/`
(index.ts, seeds/index.ts). Seed definitions live in `src/supra/suprasub/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

## Residency (#7665 slice 2)

Subscription/entitlement implementation is resident in `src/supra/suprasub/` behind `@supra/sub`: billing service, ports and Stripe/in-memory adapters, subscription and trial activation, usage billing, premium quota, and billing customer/policy/subscription data ports with D1/in-memory adapters. Former services/data paths are archived `.deprecated.ts` superseded-by.

Client surface: pure billing-view vocabulary is on the browser-safe `@supra/sub/client` entry; subscription/billing operations stay server-side behind `@supra/sub`.
