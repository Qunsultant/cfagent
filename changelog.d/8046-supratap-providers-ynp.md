### Changed
- SupraTap provider homes (#8046): Nasdaq listings, Public data reads, and Yahoo data-mode moved as-is into `src/supra/supratap/adapters/providers/{nasdaq,public,yahoo}/`, strategy registry keyed by seed adapterKind, barrel-only consumers, old locations archived with ledger.
