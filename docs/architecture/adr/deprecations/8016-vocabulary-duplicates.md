# Deprecation ADR — vocabulary duplicate definitions retired (#8016)

- Status: Accepted (owner direction 2026-12-20, ADR-deprecations daily adopted)
- Date: 2026-12-20
- Deciders: owner (Venus); #CTO-mbshr (author, issue #8016, parent #7949)
- Implementing PR: #8052 (successor to #8024, closed superseded)
- Ledger cross-link: `docs/architecture/planning/transition/deprecations.md`
  entry "2026-12-20 — #8016 archives redundant vocabulary duplicates"
- Mechanism coordination: entry shape follows the ADR-deprecations
  mechanism owned by stream F; this file is one entry riding #8052,
  not a second mechanism. If stream F's landed shape differs, this
  entry re-conforms to it without changing the decision recorded here.

## Context

Sectors were defined three times, universes/providers/capabilities/
modes four times each (holistic duplication census 2026-12-20):
SupraReg catalogue picker lists, `config/vocabulary.json` axes +
provider×dataset matrix, `src/data/sectorIds.ts` (+ trading shim),
the trading `UNIVERSES` definition table, the hardcoded
`STOCK_SCREEN_PROVIDERS` narrowing, data-provider contract lists and
a static options-provider capability map could all drift
independently.

## Decision

One definition per vocabulary in the SupraReg catalogue
(`src/supra/suprareg/catalogue/*`): sectors, universes, providers
(read-only data list), brokers (separate account/execution list,
never conflated with providers), typed modes and capabilities.
Every other surface derives. Redundant duplicates are deprecated
and archived path-mirrored; unique code (selector/shard logic,
externalized defaults) moves or stays, never archives.

## Retired duplicates

| Retired definition | Archive path | Successor (surviving home) |
|---|---|---|
| `config/vocabulary.json` axes + provider×dataset matrix + conflations | `archive/config/vocabulary.deprecated.json` | `src/supra/suprareg/catalogue/vocabulary.ts` (derived axes/matrix); defaults stay live in `config/vocabulary.json` |
| `src/data/sectorIds.ts` sector leaf | `archive/src/data/sectorIds.deprecated.ts` | `src/supra/suprareg/catalogue/sectors.ts` (`SECTOR_IDS`/`SECTOR_GICS_NAME`/`SectorId`) |
| `src/trading/sectorIds.ts` shim | `archive/src/trading/sectorIds.deprecated.ts` | `src/supra/suprareg/catalogue/sectors.ts` |

## Zero-caller proof

- Sector leaves: no importer of `sectorIds` remains in `src/` or
  `tests/` (grep both ways, verified 2026-12-20; only comments and
  the singularity pin name the former path). Consumers migrated to
  catalogue imports (feed jobs, index list job, index membership,
  screener). In-place stubs define nothing and remain only because
  the snapshot push cannot delete files.
- Vocabulary axes/matrix: `src/config/vocabulary.ts` is
  reader/validator only over the catalogue derivation;
  `config/vocabulary.json` carries externalized defaults only.
- Enforcement: `tests/vocabulary_singularity_8016.test.ts`
  zero-duplicate pin (incl. provider/broker list separation) plus
  `tests/vocabulary_5515.test.ts` axis pins.

## Consequences

- Changing a sector/universe/provider/broker/mode/capability is one
  catalogue edit; pickers, door enums, feed matrix and trading
  registry derive.
- Deletion of the archived copies still needs zero consumers plus
  an owner decision plus a gate amendment; deletion is never part
  of a program slice (ledger rule).
