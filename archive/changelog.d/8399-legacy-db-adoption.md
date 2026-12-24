<!-- @deprecated #8439 — successor: changelog.d/8439-remove-custom-migration.md -->
### Fixed

- Docker startup on an existing (pre-Drizzle Kit) volume no longer fatals in `drizzle-kit migrate`: the entrypoint adopts the legacy database (reconciles missing schema objects, stamps `__drizzle_migrations`) before Drizzle Kit applies, and a migrate failure now surfaces exit code and database path instead of null stdout/stderr (#8399).
