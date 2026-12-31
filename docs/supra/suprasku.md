# SupraSku — the product-management capability

**Status:** Capability document, 2026-12-01. Issue: #7019.
**Capability map:** [`supralab.md`](supralab.md). **Product master:**
[`product-master.md`](product-master.md).

## 1. Purpose

SupraSku owns the platform's products as managed items: the product master,
product codes (`PRD-<shortcode>`), the product lifecycle
(propose → build → optimize → retire), and the product↔capability mapping.
It answers **what** products exist and **which** capabilities each product
exercises. It executes nothing: SupraFlo executes, SupraTik decides when,
SupraQue carries signals.

- Issue titles validate `[Product: …]` against the product master (gitops
  title-governance amendment, in flight).
- A product without a code does not exist for planning purposes; a code
  without evidence is marked gateway-only or governance-only, never live.

## 2. Products and features

SupraSku's product is the product master itself
([`product-master.md`](product-master.md)): 23 products with codes,
evidence, features, capabilities exercised, and lifecycle status. Features:
code assignment, status tracking (live / gateway-only / governance-only /
retired), product↔capability mapping, and title validation input.

## 3. Cloudflare mapping

| Concern | Cloudflare surface today |
|---|---|
| Master document | Repository docs (`docs/supra/product-master.md`) |
| Product evidence | Worker routes + job catalogue (`src/supra/supraflo/core/jobDefinitionCatalog.ts`), D1 job stores |
| Runtime product state | D1 (definitions, schedules); R2 bucket for report bodies |

SupraSku is independently configurable (master content is data, edited by
PR) and independently deployable as documentation; any future runtime
registry surface ships as its own Worker route set under SupraVia
discipline, reading the same master.

## 4. ADD alignment

Aligned with `docs/architecture/enterprise/ADD.md` §7.2/§7.3: SupraSku is
a SupraHub capability with a named owner surface (the master); it does not
execute jobs (execution invariant preserved — SupraFlo remains the one
executor).

## 5. Governing rule

Every SupraSku change follows the platform governing rule: full-stack,
platform-wide, defined and implemented once and only once, reused without
duplication. One product, one code, one master row.

Commercial gateway (Phase B batch 1, #7388): 27 operations live in `src/supra/suprasku/gateway/commercialRoutes.ts` behind the barrel, categorized as SupraSku in the catalogue with response projection enforced — rule supravia-SW-9 in [`supraways/supravia-supraway.md`](supraways/supravia-supraway.md), programme state in [`supravia.md`](supravia.md).

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 2 file(s) under `src/supra/suprasku/`
(index.ts, seeds/index.ts). Seed definitions live in `src/supra/suprasku/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.
