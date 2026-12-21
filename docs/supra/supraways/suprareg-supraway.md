# SupraReg — SupraWays

Ways owned by SupraReg. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`suprareg-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../suprareg.md`](../suprareg.md). Catalogue index: [`../supraway.md`](../supraway.md).

## Governing ways

Governing ways that apply to this capability: the cross-cutting ways in the [catalogue index](../supraway.md) (singular responsibility, isolate, consume, unify, one-way building, AOP-by-default, split-on-touch, move-on-touch, capability-maintenance) and the substrate ways of SupraSec, SupraReg, SupraSet, SupraRec, and SupraWho.

## suprareg-SW-1 — one vocabulary definition, derived everywhere

Pattern: sectors, universes, providers, brokers, modes and capabilities
are defined once in `src/supra/suprareg/catalogue/*`. Every other
surface derives — the server vocabulary reader, client pickers, door
enums, feed matrix, trading registry tables. A redundant duplicate
definition is deprecated in place and archived path-mirrored with
zero-caller proof both ways; unique code moves to its one home, never
archives. Defaults stay externalized configuration, not code literals.

Enforcement: `tests/vocabulary_singularity_8016.test.ts` (zero-duplicate
pin, #8016) plus the axis pins in `tests/vocabulary_5515.test.ts`.
