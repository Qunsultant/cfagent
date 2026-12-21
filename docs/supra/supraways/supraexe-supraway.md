# SupraExe — SupraWays

Ways owned by SupraExe. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`supraexe-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../supraexe.md`](../supraexe.md). Catalogue index: [`../supraway.md`](../supraway.md).

## Governing ways

Governing ways that apply to this capability: the cross-cutting ways in the [catalogue index](../supraway.md) (singular responsibility, isolate, consume, unify, one-way building, AOP-by-default, split-on-touch, move-on-touch, capability-maintenance) and the substrate ways of SupraSec, SupraReg, SupraSet, SupraRec, and SupraWho.

SupraExe owns no capability-specific way yet; the governing ways above are its complete way set. A new SupraExe way joins this file as `supraexe-SW-1` with pattern and enforcement defined, approved on entry.

## Way: providers read, brokers execute (#8055)
Provider folders hold read-only data code; broker folders hold
account/execution distinction (execution in SupraExe, human approval
before trade). Same company twice, never one file both.
Enforcement: `tests/provider_broker_structure_pin_8055.test.ts`.
