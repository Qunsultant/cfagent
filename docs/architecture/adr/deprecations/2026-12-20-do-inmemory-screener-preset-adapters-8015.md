# ADR deprecation — DO/in-memory screener preset adapters (#8015)

**Status:** Deprecated and archived, 2026-12-20. Carried by PR #8026 (issue #8015).
**Ledger:** `docs/architecture/transition/deprecations.md` — "DO/in-memory screener preset adapters (#8015)".

## Context

Preset CRUD wrote the D1 ledger (`mas_screener_presets`, #7838) while
run-time resolution read a parallel DO-SQLite adapter, and an
in-memory adapter + `ScreenerPresetPort` remained wired in the
orchestrator table ports — a preset saved through the API was not
the row a scheduled run resolved.

## Decision

One D1 preset ledger. The DO-SQLite adapter and the in-memory
adapter/port are retired; default presets are SupraReg catalogue
definitions seeded as `scope='system'` D1 rows, user versions are
`scope='user'` clones (`cloned_from`).

- **Successor:** `src/data/d1ScreenerPresetsAdapter.ts` (CRUD,
  `getD1ScreenerPresetResolutionRow`, `seedSystemScreenerPresets`);
  resolution `src/services/screenerPresetResolution.ts`
  (`resolvePresetFilterFromD1`); defaults
  `src/supra/suprareg/catalogue/screenerPresets.ts`.
- **Zero-caller proof:** both ways in `src/` at archive time —
  ports composition, tableSchema ensure, and scheduled resolution
  re-pointed in the same PR; grep-verified no remaining importers
  of the retired modules.
- **Archive path:** `archive/src/data/doSqliteScreenerPresetAdapter.deprecated.ts`
  (path-mirrored, superseded-by header). In-memory class removed
  with its port (test-only shape, no unique capability).
- **Deletion condition:** `archive/` is the end state; deletion
  from `archive/` only via a Policy Gate amendment.
