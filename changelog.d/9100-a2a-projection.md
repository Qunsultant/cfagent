### Added

- A2A projection of the one operation definition (#9100): `defineOperation` accepts an `a2a: { agent, operation }` declaration and `registerA2aOperations` derives card operations, envelope dispatch, error-token mapping and outcome text; the five hand A2A families (28 operations) consume the shared projection machinery instead of five copied implementations. A2A endpoint and per-surface auth unchanged.
