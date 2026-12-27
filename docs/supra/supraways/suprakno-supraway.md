# SupraKno — SupraWays

Ways owned by SupraKno. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`suprakno-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../suprakno.md`](../suprakno.md). Catalogue index: [`../supraway.md`](../supraway.md).

## Governing ways

Governing ways that apply to this capability: the cross-cutting ways in the [catalogue index](../supraway.md) (singular responsibility, isolate, consume, unify, one-way building, AOP-by-default, split-on-touch, move-on-touch, capability-maintenance) and the substrate ways of SupraSec, SupraReg, SupraSet, SupraRec, and SupraWho.

SupraKno owns no capability-specific way yet; the governing ways above are its complete way set. A new SupraKno way joins this file as `suprakno-SW-1` with pattern and enforcement defined, approved on entry.

### The DO-exit adapter way (suprakno-SW-DOEXIT)

SupraKno persistence adapters live in `src/supra/suprakno/adapters/`, speak portable ANSI/ISO SQL only (no `INSERT OR IGNORE`/`REPLACE`, no SQLite functions, no `PRAGMA`, no runtime DDL — schema is pre-deploy), and store nothing in Durable Objects. Landed under #7530: `src/supra/suprakno/adapters/d1CanonicalReportStoreAdapter.ts`, `src/supra/suprakno/adapters/d1LearningsAdapter.ts`, `src/supra/suprakno/adapters/d1StockCopilotStoreAdapter.ts`, `src/supra/suprakno/adapters/d1StockCopilotSurfaceAdapter.ts`, `src/supra/suprakno/adapters/d1WorkspaceStoreAdapter.ts`.

**Enforcement:** #7533 pin (zero DO data/logic, zero SQLite-specific SQL); consumer async-ification moves callers, #7531 retires the DO adapters.

## suprakno-SW-1 — transcripts are D1 records

Pattern: a chat transcript or message log is stored once, in D1
`mas_messages` behind `src/data/d1MessageAdapter.ts`, session-scoped
and fail-closed; agents hold no transcript storage. Enforcement:
`tests/transcript_d1_7977.test.ts` pins the Orchestrator composition
(no DO-KV actor session, no DO orm message writes) and adapter
isolation/upsert semantics.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 3 file(s) under `src/supra/suprakno/`
(adapters/d1CanonicalReportStoreAdapter.ts, index.ts, seeds/index.ts). Seed definitions live in `src/supra/suprakno/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

Seed-manifest residency (#8550): knowledge-corpus seed data lives in `src/supra/suprakno/seeds/`, imported via `@supra/kno`; code never imports from `docs/` (Policy Gate check (y)).
