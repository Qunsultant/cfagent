/**
 * SupraPod public surface — the barrel, only importable entry.
 * Base platform every capability builds on; #7654 migration job
 * (DDL-only) lives here, SupraFlo executes it.
 */
export * from "./core/migrationJob";
