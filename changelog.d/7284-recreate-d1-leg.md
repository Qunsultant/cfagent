### Fixed

- Recreate D1 leg: chunked batches (50 statements per batch, reusing the migration runner's limit) and the ORM catalogue excluded from the recreate plan entirely (#7284) — the tenant apply no longer runs as one 131-statement batch past D1's batch limit, and no leg creates DO tables.
