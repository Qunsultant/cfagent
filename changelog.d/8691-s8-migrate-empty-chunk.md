### Fixed

- Docker `drizzle-kit migrate` fatal (#8691): ENEO S8 migration ended with a trailing statement-breakpoint (empty chunk), which libsql batch rejects — whole migrate rolled back on every volume. Trailing breakpoint removed; flat migration-registry test retired into generated mirrored SupraRec suite (titles preserved), selector gate path updated.
