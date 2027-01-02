### SupraTap residency and one configuration — slice A (#7665)

- Provider contract, routing registry, lifecycle, conformance, health, fetch-outcome, and source adapters moved from `src/trading/dataProviders` into `src/supra/supratap` (`core/providers/`, `core/routing/`, `adapters/providers/`); consumers migrated to the one `@supra/tap` barrel; originals and the `src/data` provider delegate stubs archived path-mirrored with superseded-by markers.
- One configuration declaration (`config/feedJobConfiguration.ts`) with SupraSet resolution (stored setting > env knob > declared default); feed defaults derive from it.
- Cadence removed from feed definitions (freshness budget only); SupraTik declares the monthly feed schedule interval.
- Provider identity reads through the narrow `@supra/reg/catalogue` vocabulary surface; reconformed onto latest main including SupraQue residency (#9187), census regenerated.
- Census regenerated on latest main: nonResident 1756->1736, manualTest 2539->2538.
