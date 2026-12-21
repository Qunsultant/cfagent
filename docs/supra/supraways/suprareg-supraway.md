# SupraReg — SupraWays

Ways owned by SupraReg. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`suprareg-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../suprareg.md`](../suprareg.md). Catalogue index: [`../supraway.md`](../supraway.md).

## Governing ways

Governing ways that apply to this capability: the cross-cutting ways in the [catalogue index](../supraway.md) (singular responsibility, isolate, consume, unify, one-way building, AOP-by-default, split-on-touch, move-on-touch, capability-maintenance) and the substrate ways of SupraSec, SupraReg, SupraSet, SupraRec, and SupraWho.

SupraReg owns no capability-specific way yet; the governing ways above are its complete way set. A new SupraReg way joins this file as `suprareg-SW-1` with pattern and enforcement defined, approved on entry.

## suprareg-SW-1 — Generated operation registration

Pattern: every API operation and MCP tool is registered in SupraReg by
generation (`scripts/generate-operations.mjs` deriving the generated
operation index from the OpenAPI document + unified MCP catalogue),
never by a hand-maintained list and never by a manual codegen step.
Enforcement: `npm run build` regenerates; preflight and CI run
`npm run gen:check` fail-closed on drift; the census in
`tests/operation_generation_7793.test.ts` pins the wiring and the
archived manual generator.
