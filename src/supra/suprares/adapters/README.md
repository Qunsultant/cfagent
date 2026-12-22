# suprares adapters/

## Providers vs brokers (#8055)
`providers/` = data, read-only. `brokers/` = account/execution distinction, human approval before trade. Same company twice, never one file both. Boundary per folder README; pin `tests/provider_broker_structure_pin_8055.test.ts`. Distinction is by **source**: provider data comes from a data source; broker data comes through a brokerage account. Both are read-only as data; execution is SupraExe only.
