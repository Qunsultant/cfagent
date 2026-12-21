# SupraKno — SupraWays

Ways owned by SupraKno. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`suprakno-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../suprakno.md`](../suprakno.md). Catalogue index: [`../supraway.md`](../supraway.md).

## Governing ways

Governing ways that apply to this capability: the cross-cutting ways in the [catalogue index](../supraway.md) (singular responsibility, isolate, consume, unify, one-way building, AOP-by-default, split-on-touch, move-on-touch, capability-maintenance) and the substrate ways of SupraSec, SupraReg, SupraSet, SupraRec, and SupraWho.

SupraKno owns no capability-specific way yet; the governing ways above are its complete way set. A new SupraKno way joins this file as `suprakno-SW-1` with pattern and enforcement defined, approved on entry.

## suprakno-SW-1 — transcripts are D1 records

Pattern: a chat transcript or message log is stored once, in D1
`mas_messages` behind `src/data/d1MessageAdapter.ts`, session-scoped
and fail-closed; agents hold no transcript storage. Enforcement:
`tests/transcript_d1_7977.test.ts` pins the Orchestrator composition
(no DO-KV actor session, no DO orm message writes) and adapter
isolation/upsert semantics.
