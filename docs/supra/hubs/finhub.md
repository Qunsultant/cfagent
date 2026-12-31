---
type: hub
hub: finhub
owner: CFO-qunso
status: active
version: 1.0.0
standards: [TOGAF-10, C4, ArchiMate-3.2]
links:
  master-entry: ../../index.md
  hubs-overview: README.md
issue: "#7665"
---

# FinHub — Finance and capital hub (CFO-qunso lane)

Owner lane: CFO-qunso (`lane:cfo-qunso`). Hub document created
2026-12-28 under the Composable Platform Program (#7665), completing
the hub-document set named in [`../suprahub.md`](../suprahub.md) §1,
where FinHub was listed with its hub document owed. Capability
detail stays in the capability documents; this document defines the
hub and links them. Hubs overview: [README.md](README.md).
Ownership table: [`../suprahub.md`](../suprahub.md) §1. Daily
optimization sequence:
[`../../plans/composable-platform-program.md`](../../plans/composable-platform-program.md).

## Purpose

FinHub is the finance and capital hub of SupraHub: how money is
gated, moved, billed, and reported — deterministically, with
arithmetic and authorization never agent-decided. It is the
`PLT-FINHUB` platform product in the hierarchy defined in
[`../suprahub.md`](../suprahub.md); products and features delivered
by its capabilities map to it in the SupraReg generated mapping,
both ways.

## 1. Capabilities owned

- **SupraPay** ([`../suprapay.md`](../suprapay.md)) — the one
  payments path: how a priced action is gated, charged or covered,
  verified, receipted, compensated when the paid work cannot
  start, and reconciled against the payments ledger. One
  derivation/idempotency path; credits credited and consumed are
  captured as counts (P0 proof assertion).
- **SupraRev** ([`../suprarev.md`](../suprarev.md)) — revenue
  reporting: what the platform earned, from which channels, in
  which amounts. It reports revenue; it does not collect it
  (SupraPay), allocate it (SupraCap), or judge performance
  (SupraAud).
- **SupraSub** ([`../suprasub.md`](../suprasub.md)) — billing
  servicing: subscriptions, invoices, and refunds as a commercial
  surface. Invoices and refunds are financial records; BizHub
  consumes the commercial plans, SupraPay moves the money.

## 2. Consumes

SupraCap (allocation context for finance), SupraExe (fills for
reconciliation), SupraRec (financial evidence in the one ledger),
SupraFlo/SupraTik (execution and scheduling, R2 residency),
SupraReg/SupraSet (one registry, one configuration),
SupraSec/SupraWho (security and identity context), SupraVia
(generated gateway operations; no hand-built gateway).

## 3. Daily optimization role

FinHub slices ride the daily loop in the plan: P0 payment/credits
journeys and negative paths, P4 payments convergence, P6 archive
resolution in touching PRs, P7 cost/risk measures on the
dashboard. Measures owned here: payment success/refusal counts by
name, credits credited/consumed counts, reconciliation breaks,
revenue-report freshness. Evidence feeds the OrgHub dashboard
trend; OrgHub owns the trend, FinHub owns its measures.

## 4. Boundaries

- Money movement is deterministic: gate, charge, verify, receipt,
  compensate, reconcile — one path, idempotent, ledger-evidenced.
- SupraSku is a listing capability only. FinHub may read a listing
  to know what is billed; planning, delivery, and tracking never
  live in a listing surface or product master — they live in the
  plan, the tracking register, and GitHub issues.
