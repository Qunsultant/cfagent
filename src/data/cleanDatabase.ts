/**
 * ENEO S7 (#6125/#6897, #8436) — clean semantics, CDO-owned.
 * Clean = drop all application tables incl. __drizzle_migrations,
 * recreate schema by Drizzle Kit migration SQL in journal order,
 * no rows carried, history restarts. Reseed is the SupraFlo job
 * composing smart-seeding (#7827); this module is schema only.
 * #CDO-mha7
 */
import { BusinessError } from "../outcomes/outcomeAspects";
import { GENERATED_SQL_MIGRATIONS } from "./migrations/index";

export interface CleanDb {
  prepare(sql: string): {
    all<T = unknown>(): Promise<{ results: T[] }>;
    run(): Promise<unknown>;
  };
  batch?(statements: unknown[]): Promise<unknown>;
  exec?(sql: string): Promise<unknown>;
}

export interface CleanResult {
  tablesDropped: number;
  tablesCreated: number;
  migrationsApplied: number;
  foreignKeyViolations: number;
}

export async function cleanDatabase(db: CleanDb | undefined): Promise<CleanResult> {
  if (!db) throw new BusinessError("CLEAN_DB_UNBOUND");
  const run = async (sql: string) => db.prepare(sql).run();
  await run("PRAGMA foreign_keys=OFF");
  const { results } = await db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
    )
    .all<{ name: string }>();
  for (const { name } of results) {
    await run(`DROP TABLE IF EXISTS "${name}"`);
  }
  await run(
    "CREATE TABLE IF NOT EXISTS __drizzle_migrations (id INTEGER PRIMARY KEY, hash TEXT NOT NULL, created_at INTEGER)",
  );
  let applied = 0;
  for (const migration of GENERATED_SQL_MIGRATIONS) {
    for (const stmt of migration.statements) {
      const trimmed = stmt.trim();
      if (!trimmed || /^--/.test(trimmed.replace(/--[^\n]*\n/g, "").trim() || "--")) {
        if (!trimmed.replace(/--[^\n]*/g, "").trim()) continue;
      }
      await run(trimmed);
    }
    await run(
      `INSERT INTO __drizzle_migrations (hash, created_at) VALUES ('${migration.tag}', ${migration.when})`,
    );
    applied += 1;
  }
  await run("PRAGMA foreign_keys=ON");
  const fk = await db.prepare("PRAGMA foreign_key_check").all();
  if (fk.results.length > 0) throw new BusinessError("CLEAN_FK_VIOLATION");
  const created = await db
    .prepare(
      "SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
    )
    .all<{ n: number }>();
  return {
    tablesDropped: results.length,
    tablesCreated: created.results[0]?.n ?? 0,
    migrationsApplied: applied,
    foreignKeyViolations: 0,
  };
}
