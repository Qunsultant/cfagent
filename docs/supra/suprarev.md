# SupraRev — the revenue-reporting capability

**Status:** Capability document, 2026-12-01. Issue: #7033.
**Capability map:** [`supralab.md`](supralab.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraRev owns revenue reporting: what the platform earned, from which
channels, in which amounts. The Revenue Analytics tab is its surface — ad
network yield, CPM/CPC metrics, external ads, and the revenue summary. It
reports revenue; it does not collect it, decide how to allocate it, or judge
whether it is good.

SupraRev does not execute jobs, charge anyone, or move money. SupraFlo
executes the jobs that generate reportable activity; SupraPay owns the payment
leg that collects money; SupraCap decides allocation; SupraAud judges
performance.

## 1. Reporting contract

1. **One revenue record per earning event.** Revenue is reported from the
   records that earned it — ad impressions, sponsored placements, premium
   charges — never from a second tally kept beside the ledger.
2. **Reports read; they never write money state.** A revenue report is a
   read over SupraRec records and payment facts. Reporting must not create,
   adjust, or settle a payment.
3. **Amounts are exact.** Revenue amounts use the platform's exact money
   arithmetic; a report never rounds away cents it cannot account for.
4. **Honest status.** A revenue figure marked live must name its source
   table or record. A figure with no source stays an estimate and is labelled
   as one.

## 2. Revenue reporting on main

The Revenue Analytics tab (`src/client/chat/tabs/RevenueTab.tsx`) is live:
ad yield, external ads, and the revenue summary, backed by
`fetchRevenueSummary` and the ad-unit components (`GoogleAdUnit`,
`AmazonAdUnit`, `HouseAdCard`). The nav entry carries the `Yield` badge and
the description "Platform monetization engine, ad network yield, CPM/CPC
metrics, and ledger".

## 3. Boundaries

- **SupraRev vs SupraPay:** SupraPay collects and proves payment (price
  gate, proof, receipts). SupraRev reports what was earned. A receipt is
  SupraPay's proof; the revenue line that cites it is SupraRev's report.
- **SupraRev vs SupraCap:** SupraCap decides allocation of capital across
  strategies. SupraRev reports revenue; it does not decide where money goes.
- **SupraRev vs SupraKno:** SupraKno owns reports and search as institutional
  memory. SupraRev owns revenue content: a revenue report is filed in
  SupraKno's memory, but what counts as revenue is SupraRev's definition.
- **SupraRev vs SupraAud:** SupraAud judges performance and alpha decay.
  SupraRev reports amounts; it does not judge whether they are good.
- **SupraRev vs SupraMkt:** SupraMkt owns the marketing surfaces that earn
  ad yield (ads, marketplace, deal feed). SupraRev reports the yield those
  surfaces earned; it does not run them.

## 4. Landed vs open

**Landed on main:**

- Revenue Analytics tab with ad yield, external ads, and revenue summary.

**Open:**

- No open issue carries revenue-reporting gaps. The surface reports what
  exists; it does not forecast revenue and it does not attribute revenue per
  product — those are boundaries, not tracked work.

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
| Revenue Analytics | Ad network yield; CPM/CPC metrics; external ads; revenue summary; `Yield` nav badge | `src/client/chat/tabs/RevenueTab.tsx`, nav `revenue` route |

**Qualities:** loosely coupled through named ports/doors/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.

Commercial doors (Phase B batch 1, #7388): 1 operations live in `src/supra/suprarev/doors/commercialRoutes.ts` behind the barrel, categorized as SupraRev in the catalogue with response projection enforced — rule supravia-SW-9 in [`supraways/supravia-supraway.md`](supraways/supravia-supraway.md), programme state in [`supravia.md`](supravia.md).

## Residency (#7665 slice 2)

Monetization implementation is resident in `src/supra/suprarev/` behind `@supra/rev`: cfpay and native monetization plus ads-revenue mode values. Former services/config paths are archived `.deprecated.ts` superseded-by. Referral attribution/codes remain a SupraSoc boundary decision, not claimed here.

Client surface: pure monetization-gate vocabulary is on the browser-safe `@supra/rev/client` entry; revenue operations stay server-side behind `@supra/rev`.
