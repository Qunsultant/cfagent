### Fixed

- DB evolution fingerprint excludes legacy `_migrations` bookkeeping table; baseline-squash adopt works on pre-baseline Docker DBs (journal 35/1) (#8399). Harvested from CDO PR #8934; CPO keeps DB evolution, CDO collaborates.
