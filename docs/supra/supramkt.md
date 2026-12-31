# SupraMkt — the marketing capability

**Status:** Capability document, 2026-12-01. Issue: #7033.
**Capability map:** [`supralab.md`](supralab.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraMkt owns marketing: the demand side of the platform. Ads, the curated
partner marketplace, developer sponsorships, and the deal feed are SupraMkt
surfaces. It brings the audience; it does not decide what the products are,
does not publish run outputs, and does not collect payment.

SupraMkt does not execute jobs or render UX. SupraFlo executes the marketing
jobs; SupraExp renders the Marketing Hub; SupraPub owns run-output
publication; SupraPay owns the payment leg.

## 1. Marketing contract

1. **One marketplace, one listing.** A partner listing, a sponsorship, and a
   deal are each one entry in one marketplace. A deal listed twice in two
   homes is drift.
2. **Sponsored content is labelled.** An affiliate card or ad unit renders as
   sponsored. Sponsored content that presents as editorial is not marketing;
   it is deception.
3. **Marketing is demand, not product.** SupraMkt presents products; it does
   not define them. A product without a SupraSku code has nothing to market.
4. **Honest status.** A marketing surface marked live must name its evidence
   (tab, route, or card on main). A retired route is not a live surface.

## 2. Marketing on main

The Marketing Hub is live (`MarketingHubHome`, `marketingHubView`, nav
`marketing-hub`). The standalone `ads` route was retired in #4682 and
redirects to `?tab=marketing-hub&view=ads`; its description survives as the
hub's scope: "Curated partner marketplace, developer sponsorships, and deal
feed." The sponsored surface is affiliate/ad-unit cards: `AssociatesAdCard`
(Amazon Associates, #6976), `AmazonAdUnit`, `GoogleAdUnit`, `HouseAdCard`.
The Revenue Analytics tab reports the yield these surfaces earn (SupraRev).

## 3. Boundaries

- **SupraMkt vs SupraSku:** SupraSku owns products and product codes.
  SupraMkt presents products to the audience. Marketing without a product
  code is marketing nothing.
- **SupraMkt vs SupraExp:** SupraExp renders the Marketing Hub. SupraMkt
  owns the marketing content, listings, and demand. The UX does not become
  the marketplace.
- **SupraMkt vs SupraPub:** SupraPub owns run-output publication outcomes to
  Slack/email/webhook/store. SupraMkt owns marketing publication (ads,
  marketplace, deal feed). A run output is not an ad and an ad is not a run
  output.
- **SupraMkt vs SupraRev:** SupraMkt earns the yield. SupraRev reports it.
  The yield figure in a revenue report is SupraRev's; the surface that earned
  it is SupraMkt's.
- **SupraMkt vs SupraPay:** Sponsored placements may carry payment, but
  SupraMkt never moves money. Any payment is SupraPay's leg.

## 4. Landed vs open

**Landed on main:**

- Marketing Hub with marketplace/sponsorship/deal-feed scope.
- Sponsored surface: affiliate/ad-unit cards (#6976).
- Ads route retired and redirected (#4682).

**Open:**

- No open issue carries marketing gaps. No campaign-management surface
  exists in code — the sponsored surface is cards and curated listings, not
  a self-serve campaign manager; that is a boundary, not tracked work.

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
| Marketing Hub | Curated partner marketplace; developer sponsorships; deal feed | `MarketingHubHome`, `marketingHubView`, nav `marketing-hub` |
| Sponsored surface | Affiliate cards; ad units (Amazon Associates, Google, house) | `AssociatesAdCard` (#6976), `AmazonAdUnit`, `GoogleAdUnit`, `HouseAdCard` |
| Ads route | Retired; redirects to `?tab=marketing-hub&view=ads` | #4682 |

**Qualities:** loosely coupled through named ports/gateway/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.

Commercial gateway (Phase B batch 1, #7388): 10 operations live in `src/supra/supramkt/gateway/commercialRoutes.ts` behind the barrel, categorized as SupraMkt in the catalogue with response projection enforced — rule supravia-SW-9 in [`supraways/supravia-supraway.md`](supraways/supravia-supraway.md), programme state in [`supravia.md`](supravia.md).

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 2 file(s) under `src/supra/supramkt/`
(index.ts, seeds/index.ts). Seed definitions live in `src/supra/supramkt/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.
