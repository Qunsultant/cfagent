### Added

- SupraRef one home, split from #9173; solution, SupraWay and plan point to the definition.
- Replaced the broker contract-test no-op copier with deterministic generation and drift checking; migrated the related section-nav suite with all test titles retained, shrinking manualTest census from 2554 to 2552.
- Regression RCA: the prior generator read its generated output and wrote the same bytes back, so generator changes were never reflected and drift could not fail CI; generation now emits both contracts and `gen:check` verifies them.
