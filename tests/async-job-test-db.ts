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
import { buildExternalD1CatalogueEntries } from "../src/data/externalDdl";

export function asyncJobTestDb(sql: { exec(query: string, ...params: unknown[]): unknown }, sharedFull?: FullMockD1Database) {
  const jobs = new MockD1Database(sql);
  const full = sharedFull ?? new FullMockD1Database();
  return {
    prepare(query: string) {
      return /mas_async_jobs/.test(query) ? jobs.prepare(query) : full.prepare(query);
    },
  };
}


/**
 * Pre-deployment schema provisioning for harness stores (#7331:
 * runtime ensure is a no-op; migration 0007 owns the D1 schema).
 * Applies the catalogue creation (full current shape), then each
 * catalogue column-add against a legacy table, then the indexes —
 * exactly what predeploy + recreate do to a real store.
 */
export function ensureAsyncJobTestSchema(sql: {
  exec(query: string, ...params: unknown[]): unknown;
}): void {
  const entries = buildExternalD1CatalogueEntries().filter(
    (e) => e.table === "mas_async_jobs",
  );
  const ordered = [
    ...entries.filter((e) => e.code.endsWith(".create_table")),
    ...entries.filter((e) => e.code.includes(".alter_table_add_column_")),
    ...entries.filter((e) => e.code.includes("create_index") || e.code.includes("create_unique_index")),
  ];
  for (const entry of ordered) {
    try {
      sql.exec(entry.statement);
    } catch {
      // Column already present on a current-shape table: the
      // pre-deployment migration is likewise a no-op there.
    }
  }
  // Columns the initial creation carries but no ALTER adds
  // (tenant_id) are missing on a legacy-shaped harness table:
  // add each create-shape column; duplicates are the no-op above.
  // The catalogue create statement ends with ");" — strip the
  // trailing semicolon first, or the body regex (which anchors
  // ")" at end-of-string) matches nothing and no column is added.
  const create = entries.find((e) => e.code.endsWith(".create_table"));
  const createStatement = (create?.statement ?? "").trim().replace(/;+$/, "");
  const body = createStatement.match(/\(([\s\S]*)\)\s*$/)?.[1] ?? "";
  for (const def of body.split(",")) {
    const trimmed = def.trim();
    const name = trimmed.match(/^[`"]?(\w+)[`"]?/)?.[1];
    if (!name || /^(PRIMARY|FOREIGN|CONSTRAINT|UNIQUE|CHECK)$/i.test(name)) continue;
    try {
      sql.exec(`ALTER TABLE mas_async_jobs ADD COLUMN ${trimmed}`);
    } catch {
      // Already present.
    }
  }
}
