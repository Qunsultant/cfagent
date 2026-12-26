# SupraMkt — SupraWays

Ways owned by SupraMkt. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`supramkt-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../supramkt.md`](../supramkt.md). Catalogue index: [`../supraway.md`](../supraway.md).

## Governing ways

Governing ways that apply to this capability: the cross-cutting ways in the [catalogue index](../supraway.md) (singular responsibility, isolate, consume, unify, one-way building, AOP-by-default, split-on-touch, move-on-touch, capability-maintenance) and the substrate ways of SupraSec, SupraReg, SupraSet, SupraRec, and SupraWho.

SupraMkt owns no capability-specific way yet; the governing ways above are its complete way set. A new SupraMkt way joins this file as `supramkt-SW-1` with pattern and enforcement defined, approved on entry.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 2 file(s) under `src/supra/supramkt/`
(index.ts, seeds/index.ts). Seed definitions live in `src/supra/supramkt/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.
