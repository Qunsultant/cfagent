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
  without evidence is marked door-only or governance-only, never live.

## 2. Products and features

SupraSku's product is the product master itself
([`product-master.md`](product-master.md)): 23 products with codes,
evidence, features, capabilities exercised, and lifecycle status. Features:
code assignment, status tracking (live / door-only / governance-only /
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

Commercial doors (Phase B batch 1, #7388): 27 operations live in `src/supra/suprasku/doors/commercialRoutes.ts` behind the barrel, categorized as SupraSku in the catalogue with response projection enforced — rule supravia-SW-9 in [`supraways/supravia-supraway.md`](supraways/supravia-supraway.md), programme state in [`supravia.md`](supravia.md).
