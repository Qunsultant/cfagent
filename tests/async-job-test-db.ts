/**
 * #7505 test binding: mas_async_jobs statements land on the harness's
 * own sql double (seeded rows / row assertions stay on one store);
 * every other table (commercial tenant resolution, audit, run
 * ledger) lands on the fully-migrated mock D1. Production binds the
 * one AGENT_DB for all of them.
 *
 * Kept out of tests/mock-sql.ts: the full mock D1 imports
 * node:sqlite, which cannot bundle in jsdom/workers-pool tests that
 * import the pure MockSqlStorage.
 */
import { MockD1Database as FullMockD1Database } from "./mock-d1";
import { MockD1Database } from "./mock-sql";

export function asyncJobTestDb(sql: { exec(query: string, ...params: unknown[]): unknown }, sharedFull?: FullMockD1Database) {
  const jobs = new MockD1Database(sql);
  const full = sharedFull ?? new FullMockD1Database();
  return {
    prepare(query: string) {
      return /mas_async_jobs/.test(query) ? jobs.prepare(query) : full.prepare(query);
    },
  };
}
