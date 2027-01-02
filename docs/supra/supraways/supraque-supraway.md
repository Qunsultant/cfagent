# SupraQue — SupraWays

Ways owned by SupraQue. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`supraque-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../supraque.md`](../supraque.md). Catalogue index: [`../supraway.md`](../supraway.md).

## Governing ways

Governing ways that apply to this capability: the cross-cutting ways in the [catalogue index](../supraway.md) (singular responsibility, isolate, consume, unify, one-way building, AOP-by-default, split-on-touch, move-on-touch, capability-maintenance) and the substrate ways of SupraSec, SupraReg, SupraSet, SupraRec, and SupraWho.

SupraQue owns no capability-specific way yet; the governing ways above are its complete way set. A new SupraQue way joins this file as `supraque-SW-1` with pattern and enforcement defined, approved on entry.

## Delivery-retry way (#7890)

Claim-check envelopes only; idempotent consumers re-enter the owning
capability's contract (`deliverOnce`); terminal drops dead-letter by
name into the existing DLQ. Enforcement:
`tests/supra/suprapub/component/suprapub-wiring.generated.contract.small.i2.test.ts`.
