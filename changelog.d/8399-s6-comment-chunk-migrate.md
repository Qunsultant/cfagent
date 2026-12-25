### Fixed

- Docker `drizzle-kit migrate` fatal (#8399): S6 tenant-FK migration header comment was its own statement-breakpoint chunk, which libsql batch rejects — whole migrate rolled back on every volume. Header attached to first statement; preset-scope migration journaled (idx 20, renamed tag) so fresh DBs get `scope`/`cloned_from`; migration-registry gate now selected on any migration/config/entrypoint change.
