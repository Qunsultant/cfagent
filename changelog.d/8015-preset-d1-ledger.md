### Changed

- **Screener presets have one D1 ledger (#8015):** run-time preset resolution now reads the same D1 store preset CRUD writes, instead of the parallel DO-SQLite adapter — a preset saved through the API is the row a scheduled run resolves. The DO adapter is archived (zero callers both ways) and the in-memory preset port is removed.
