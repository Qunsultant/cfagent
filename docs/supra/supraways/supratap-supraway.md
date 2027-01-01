# SupraTap — SupraWays

Ways owned by SupraTap. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`supratap-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../supratap.md`](../supratap.md). Catalogue index: [`../supraway.md`](../supraway.md).

## Governing ways

Governing ways that apply to this capability: the cross-cutting ways in the [catalogue index](../supraway.md) (singular responsibility, isolate, consume, unify, one-way building, AOP-by-default, split-on-touch, move-on-touch, capability-maintenance) and the substrate ways of SupraSec, SupraReg, SupraSet, SupraRec, and SupraWho.


### The seeding way (supratap-SW-1)

Seed data lives in seed FILES, one per seed area, under the owning capability; one permanent SupraFlo job reads those files and writes the rows into D1 idempotently; runtime reads are DB-first with a read-only file fallback, so an emptied DB never fails a run. The seed job runs on exactly three triggers — at deploy as a post-deploy step before serving traffic, on schedule via SupraTik (monthly) for drift repair, and on demand from UX — and records one SupraRec ledger row per run. Runtime code never writes seed data into the DB: no ensure-branch, no bootstrap seeder, no migration-time data load beyond the deploy-time DDL path for the same rows. The seed files are the single source: the door, the MCP commands, and the UX dropdowns all read the same seeded list, and a drift read (missing / stale / retired-live) is the job's input, never a second catalogue shape.

**Intent:** one seeding place, so the platform never serves an empty state for data that exists in code. **Determinism:** deterministic — the same seed files always produce the same rows; a second run writes zero rows. **Dispatch:** deploy post-deploy step, SupraTik schedule, on-demand trigger. **Residency:** R2 workflow. **Exec mode:** one `seed.run` step; idempotent writes, counted per area. **Attendance:** unattended. **Evidence:** the SupraRec ledger row per run carrying the per-area counts, plus the drift pin proving the seeded rows match the deploy-time DDL rows.

The way is defined by ADR 0047; its mechanism lands with #7523. Added 2026-12-10 by #7523.

**Enforcement:** the seeding job is the only writer of seed rows (runtime seeding writes are removed and pinned absent); the drift pin proves seeded rows match the deploy-time DDL rows; one SupraRec ledger row per run carries per-area counts. Added 2026-12-10 by #7523; renumbered from the former global SW-59 under the per-capability catalogue (owner direction 2026-12-11).

## Way: D1 adapter families bind one generic engine (issue 7980)

A data family moving off DO does not copy a per-family adapter: it
binds its drizzle table + id field to the one generic async D1
repository engine (`src/data/d1RepositoryAdapter.ts`), declares an
async port mirroring its sync vocabulary, and composes fail-closed
from `AGENT_DB`. Column maps derive from the drizzle schema (single
source); conformance censuses derive from the composition root's
port set (invariants, not hand counts). Adapter build and consumer
cutover are separate slices when consumers live in another PR's
files: partial wiring is dual residency and is refused. The events
family is reader-only by composition — no unchained writer may exist
beside the tamper-evidence audit chain.

- #8032: provider adapters live under `adapters/providers/<provider>/`, consumers barrel-only via `@supra/tap`; extraction method by method from outside locations, remainder archived with proof.
### The DO-exit adapter way (supratap-SW-DOEXIT)

SupraTap persistence adapters live in `src/supra/supratap/adapters/`, speak portable ANSI/ISO SQL only (no `INSERT OR IGNORE`/`REPLACE`, no SQLite functions, no `PRAGMA`, no runtime DDL — schema is pre-deploy), and store nothing in Durable Objects. Landed under #7530: `src/supra/supratap/adapters/d1EnrichmentAdapter.ts`.

**Enforcement:** #7533 pin (zero DO data/logic, zero SQLite-specific SQL); consumer async-ification moves callers, #7531 retires the DO adapters.

## Index-list refresh way (#8045)

Provider is seed data: add a provider by seed row (adapterKind,
indices, freshnessDays) + one strategy adapter in
`adapters/providers/<provider>/`; the job skeleton never changes.
Working outside code moves in as-is whole-file; consumers use the
@supra/tap barrel (door via @supra/tap/doors, server-only).
- #8059: seed rows complete and separate — providers in SupraTap seeds, brokers in SupraExe seeds; folder↔row pin enforced.
- #8547 (owner ruling 2026-12-24, providers enabled all the time): configured providers with credentials/public endpoints and an existing adapter seed `lifecycleState: "enabled"` + `enabled: true` so a fresh DB resolves through the registry gate with no manual lifecycle act; descriptor-only rows (public/tastytrade/ibkr, no data adapter yet) seed `registered` + disabled and never resolve. Existing DB rows are untouched (insert-missing-only seeding).
## Way: providers read, brokers execute (#8055)
Provider folders hold read-only data code; broker folders hold
account/execution distinction (execution in SupraExe, human approval
before trade). Same company twice, never one file both.
Enforcement: `tests/provider_broker_structure_pin_8055.test.ts`.
## Way: provider code moves in as-is (issue 8043)

Working provider code moves whole into `adapters/providers/<provider>/`,
imports/barrel only, no rewrite in the move PR; existing tests prove
behaviour unchanged; superseded location archived mirrored with marker.
Adapter move-in way (#8046): working provider code moves as-is into
`adapters/providers/<provider>/` and broker data code into
`adapters/brokers/<broker>/` (Public is a broker, never a provider),
consumers repoint to the one barrel,
old home archives mirrored with a ledger entry, pin proves homes +
zero old-path imports. No new agent/DO code; deterministic only.

## Way: broker data code lives in the broker home (issue 8044)

A broker source's data strategy, config, trace, and types live in
`src/supra/supratap/adapters/brokers/<broker>/`, moved as-is whole-file,
consumed barrel-only; providers live only in `adapters/providers/`
(Yahoo/Nasdaq/iShares/Wikipedia). The seed row (adapterKind + precedence)
is the registration; adding/moving a source never adds a job or a second
code path. Orders and credentials never enter the data adapter home.

## Way: broker homes and provider ports (issue 8042)

Broker data code lives in `adapters/brokers/<broker>/`, provider
code only in `adapters/providers/`, config defaults in `seeds/`,
and the provider port family in `ports/` + `adapters/`; credentials
live in SupraSec identity, never in the data home. Whole-file
move-in, behaviour unchanged, legacy paths delegate-only pending
#8050. Enforcement: generated mirrored provider-homes contract
retiring the flat E*TRADE move-in test on generated equivalence.

## Tastytrade data/execution split (issue 8042)

Owner ruling: data in SupraTap, execution in SupraExe. The SupraTap
Tastytrade platform is data-only (`TastytradeDataPlatform`:
status/accounts/positions/quotes/order history); order preview
(dry-run), execution, placement, and cancel live in
`src/supra/supraexe/adapters/brokers/tastytrade/platform.ts`, composing
the data platform. No execution export remains in SupraTap.
## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 16 file(s) under `src/supra/supratap/`
(adapters/brokers, adapters/d1ProviderCaptureAdapter.ts, adapters/d1ProviderConfigAdapter.ts, adapters/inMemoryProviderCaptureAdapter.ts, adapters/inMemoryProviderConfigAdapter.ts, client.ts, feed/catalog, feed/pipeline). Seed definitions live in `src/supra/supratap/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.


## Way: one parameterized acquisition job

Never add a per-source or per-dataset acquisition runner. Declare
universe, dataset, primary source, gap-fill source, freshness
budget, shard size, and concurrency with its parallel cap as run
parameters; add a dataset as a strategy row and a source as an
adapter behind the acquisition ports. Gap-fill requests only
missing symbols and fields, completed values carry source and
live/delayed provenance, and a missing or stale universe refuses
by name or dispatches hydration as its own job.

Consume the job through the `feed.acquire` step on the composed pipeline registry; never call the runner through a parallel dispatch or embed universe hydration in a data run. A dataset without a bound adapter leg refuses by name — bind the leg, never substitute another dataset or source.
