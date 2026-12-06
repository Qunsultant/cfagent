/**
 * #7245 — the D1 referential-spine reconciler (migration 0109, #6115).
 *
 * Problem: `applyMigrations` runs statements one-by-one and inserts the
 * `_migrations` marker LAST, so a mid-migration failure leaves a
 * half-migrated DB with no marker — and migration 0109 is not resumable:
 * it re-creates 26 tables via rename → create → copy → drop, so a retry
 * after a partial run fails at the first statement whose precondition no
 * longer holds (live: `ALTER TABLE agent_bundle_purchases RENAME TO
 * agent_bundle_purchases_legacy` failing because the rename already ran).
 * Every lazy `applyMigrations(db, ALL_MIGRATIONS)` ensure then fails the
 * read it was guarding (DataHub Feeds/Providers, Engine Tuning, the
 * schedules list), and the `job_run_records` identity index — re-created
 * only in 0109's LATE index section — is missing, so every ledger insert
 * fails.
 *
 * This module converges ANY partial 0109 state to the 0109 end state. It
 * is DATA-DRIVEN: it reads the 0109 catalogue entries
 * (`D1_MIGRATION_CODES[109]` + `D1_CATALOGUE`, the single source of truth
 * for 0109's target state) and, for each entry, decides from
 * `sqlite_master` whether its effect is already present; only the missing
 * effects run, in catalogue order. It is IDEMPOTENT: on a complete DB it
 * is a no-op, and on a fresh DB it produces the 0109 end state (the same
 * state the migration itself produces). It never changes 0109's catalogue
 * statements — the migration's source of truth stays untouched. Copies
 * run VERBATIM, including the fail-closed tenant CASE: a row whose
 * tenant cannot be resolved yields NULL, which the NOT NULL rejects —
 * the copy fails loudly, exactly as the original migration does (#6115:
 * "never a silent wrong tenant"). The reconciler never substitutes a
 * default tenant or platform for unresolvable data; a ghost row is a
 * human disposition, not a value to invent — and never silently dropped
 * either: `INSERT OR IGNORE` would skip the offending row (it suppresses
 * NOT NULL violations too), so the copy is a plain INSERT. Race
 * tolerance for two reconcilers copying at once comes from `applyWhen`'s
 * on-error re-check against the copy guard (a live table with rows means
 * the winner's copy already landed), not from weakening the statement.
 *
 * Concurrency: each action is guard → run → on-error re-check (the
 * `applyWhen` helper). Two reconcilers racing converge: the loser's
 * redundant statement either no-ops under its guard or fails in a way
 * the re-check recognizes as "the end state already holds" (for a
 * copy, a live table with rows means the winner's copy landed).
 *
 * Runs under the caller's `PRAGMA foreign_keys = OFF` session (the
 * migration runner sets it before invoking this module); this module
 * never issues the pragma itself.
 *
 * #7296 — empty-shell convergence: a partial 0109 apply under the old
 * (pre-#7245) runner left production with `agent_referral_codes` in
 * its pre-0109 shape while `agent_referral_codes_legacy` also exists
 * — a state the migration cannot produce (the live table was
 * re-created as an empty shell after its rename). The reconciler now
 * converges exactly that state: a live table in a non-0109 shape
 * with a legacy table present AND zero rows is dropped before its
 * 0109 re-create, so the verbatim copy restores the rows from legacy
 * and the legacy drop completes the table. A non-empty live table
 * still fails closed — the guard never weakens.
 */
import { sql } from "drizzle-orm";
import { D1_CATALOGUE, D1_MIGRATION_CODES } from "./schemaComponent/d1Catalogue";
import type { MigrationDb } from "./migrationRunner";

/** The migration this module reconciles: 0109, the D1 referential spine (#6115). */
export const REFERENTIAL_SPINE_MIGRATION_VERSION = 109;

export interface ReferentialSpineReconcileSummary {
  mastersCreated: number;
  tablesRecreated: number;
  copiesRun: number;
  legacyDropped: number;
  indexesCreated: number;
  /**
   * #7296 — empty live shells dropped before their 0109 re-create:
   * a live table in a non-0109 shape with a legacy table present
   * and zero rows is a re-created shell, not a second truth.
   */
  emptyShellsDropped: number;
  /** Entries whose effect was already present (nothing ran for them). */
  alreadyComplete: number;
}

interface SchemaSnapshot {
  tables: Map<string, string>;
  indexes: Set<string>;
}

const IDENTIFIER = /^[A-Za-z0-9_]+$/;

function assertIdentifier(value: string, what: string): void {
  if (!IDENTIFIER.test(value)) {
    throw new Error(
      `migrationReconciler: refusing to interpolate a non-identifier ${what} ("${value}") into SQL.`,
    );
  }
}

function normalizeSql(statement: string): string {
  return statement.replace(/\s+/g, " ").trim();
}

async function readSchema(db: MigrationDb): Promise<SchemaSnapshot> {
  const rows = await db.all<{ type: string; name: string; sql: string }>(sql`
    SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'
  `);
  const tables = new Map<string, string>();
  const indexes = new Set<string>();
  for (const row of rows) {
    if (row.type === "table") tables.set(row.name, row.sql ?? "");
    if (row.type === "index") indexes.add(row.name);
  }
  return { tables, indexes };
}

async function tableRowCount(db: MigrationDb, table: string): Promise<number> {
  assertIdentifier(table, "table");
  const rows = await db.all<{ n: number }>(sql.raw(`SELECT COUNT(*) AS n FROM ${table}`));
  return rows[0]?.n ?? 0;
}

/**
 * Guard → run → on-error re-check. Runs `statement` only when `guard()`
 * says the effect is missing; if the run throws, re-checks the guard —
 * a concurrent reconciler may have produced the end state in between,
 * in which case the error is swallowed (the state, not the error, is
 * the truth). Anything else rethrows.
 */
async function applyWhen(
  db: MigrationDb,
  statement: string,
  guard: () => Promise<boolean>,
  describe: string,
): Promise<boolean> {
  if (await guard()) return false;
  try {
    await db.run(sql.raw(statement));
  } catch (error) {
    if (await guard()) return false;
    throw new Error(
      `migrationReconciler: ${describe} failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return true;
}

function spineEntries(): Array<{ code: string; statement: string; table: string; index?: string; kind: string }> {
  const codes = D1_MIGRATION_CODES[REFERENTIAL_SPINE_MIGRATION_VERSION];
  if (!codes) {
    throw new Error(
      `migrationReconciler: no D1 catalogue section for migration version ${REFERENTIAL_SPINE_MIGRATION_VERSION} — cannot reconcile a spine with no recorded target state.`,
    );
  }
  return codes.map((code) => {
    const entry = D1_CATALOGUE.get(code);
    if (!entry) {
      throw new Error(
        `migrationReconciler: catalogue code "${code}" has no entry — cannot reconcile a spine whose target state is unrecorded.`,
      );
    }
    return { code, statement: entry.statement, table: entry.table, index: entry.index, kind: entry.kind };
  });
}

/**
 * Complete migration 0109 from whatever partial state exists. Idempotent:
 * on a complete DB it is a no-op; on a fresh DB it produces the 0109 end
 * state. Returns what ran, so callers (and tests) can see the convergence.
 */
export async function reconcileReferentialSpine(
  db: MigrationDb,
): Promise<ReferentialSpineReconcileSummary> {
  const summary: ReferentialSpineReconcileSummary = {
    mastersCreated: 0,
    tablesRecreated: 0,
    copiesRun: 0,
    legacyDropped: 0,
    indexesCreated: 0,
    emptyShellsDropped: 0,
    alreadyComplete: 0,
  };
  // The 0109 CREATE per re-created table, for the rename guard's shape
  // check: a live table already in its 0109 shape must never be renamed.
  const createByTable = new Map<string, string>();
  for (const entry of spineEntries()) {
    if (entry.code.endsWith(".create_table_m0109")) createByTable.set(entry.table, entry.statement);
  }
  for (const entry of spineEntries()) {
    const { code, statement, table } = entry;
    if (code.includes(".alter_table_rename_to_") && code.endsWith("_legacy")) {
      // Rename <t> → <t>_legacy: ONLY when the live table exists in its
      // OLD shape and the legacy table does not. Every other state skips:
      // live missing (nothing to rename), legacy exists (rename already
      // happened), live already in its 0109 shape (renaming it would
      // churn the table and — SQLite rewrites FK references in dependent
      // tables on ALTER TABLE RENAME — corrupt their stored sql).
      const legacy = `${table}_legacy`;
      const ran = await applyWhen(
        db,
        statement,
        async () => {
          const schema = await readSchema(db);
          if (!schema.tables.has(table)) return true;
          if (schema.tables.has(legacy)) return true;
          const create = createByTable.get(table);
          if (create !== undefined) {
            const live = schema.tables.get(table);
            if (live !== undefined && normalizeSql(live) === normalizeSql(create)) return true;
          }
          return false;
        },
        `rename ${table} to ${legacy}`,
      );
      if (!ran) summary.alreadyComplete += 1;
      continue;
    }
    if (code.endsWith(".create_table_m0109")) {
      // Re-create the live table: only when it is missing, or when the
      // live table is the OLD shape (its stored sql differs from the
      // catalogue CREATE — the rename has not run for this table yet;
      // the rename entry above runs first in catalogue order, so by
      // the time this entry is reached the live table is gone).
      //
      // #7296 — empty-shell convergence: a live table in a non-0109
      // shape with a legacy table present is a state this migration
      // cannot produce, and the guard below fails closed on it —
      // UNLESS the live table is EMPTY. An empty live table holds no
      // truth: it is a shell re-created after the rename (the legacy
      // table holds the rows), so dropping it loses nothing and lets
      // the 0109 create + verbatim copy + legacy drop converge the
      // table deterministically. A NON-empty live table still throws
      // below: two live copies is a human disposition, never a guess.
      const shell = await readSchema(db);
      const shellLive = shell.tables.get(table);
      if (
        shellLive !== undefined &&
        normalizeSql(shellLive) !== normalizeSql(statement) &&
        shell.tables.has(`${table}_legacy`) &&
        (await tableRowCount(db, table)) === 0
      ) {
        assertIdentifier(table, "table");
        await db.run(sql.raw(`DROP TABLE ${table}`));
        summary.emptyShellsDropped += 1;
      }
      const ran = await applyWhen(
        db,
        statement,
        async () => {
          const schema = await readSchema(db);
          const live = schema.tables.get(table);
          if (live === undefined) return false;
          const equal = normalizeSql(live) === normalizeSql(statement);
          if (equal) return true;
          // Old-shape live table with a legacy table present is a state
          // this migration cannot produce — fail closed with the table
          // name rather than guessing which copy is the truth. (Note:
          // SQLite rewrites FK references in dependent tables on ALTER
          // TABLE RENAME, so a stored sql naming a *_legacy table means
          // a rename ran after this table was re-created — prior churn
          // or manual intervention, never the 0109 order itself: every
          // FK target's rename precedes its dependents' creates.)
          // #7296: an EMPTY live table never reaches this throw — the
          // shell-drop above converges it first. Reaching here means
          // the live table holds rows: two live copies, human
          // disposition, never a guess.
          if (schema.tables.has(`${table}_legacy`)) {
            throw new Error(
              `migrationReconciler: table "${table}" exists in its pre-0109 shape while "${table}_legacy" also exists — refusing to guess which copy is the truth.`,
            );
          }
          return false;
        },
        `re-create table ${table}`,
      );
      if (ran) summary.tablesRecreated += 1;
      else summary.alreadyComplete += 1;
      continue;
    }
    if (code.startsWith("seed.") && code.endsWith(".insert_copy_from_legacy")) {
      // Copy legacy → live: only when the legacy table exists and the
      // live table is empty. A single INSERT ... SELECT is atomic in
      // SQLite, so a failed copy leaves the live table empty, never
      // partial — the guard is exact. The catalogue statement runs
      // VERBATIM (fail-closed CASE preserved — an unresolvable tenant
      // fails loudly, #6115). No OR IGNORE: it would silently skip the
      // offending row (it suppresses NOT NULL violations too) and lose
      // it when the legacy table is dropped. A concurrent duplicate
      // copy is tolerated by applyWhen's re-check, not by weakening
      // the statement.
      const legacy = `${table}_legacy`;
      const ran = await applyWhen(
        db,
        statement,
        async () => {
          const schema = await readSchema(db);
          if (!schema.tables.has(legacy)) return true;
          // The live table always exists by copy time (the create entry
          // precedes the copy in catalogue order). If it does not, do
          // NOT skip silently — attempt the copy and fail loudly on the
          // missing table rather than dropping the legacy rows uncopied.
          if (!schema.tables.has(table)) return false;
          return (await tableRowCount(db, table)) > 0;
        },
        `copy ${legacy} into ${table}`,
      );
      if (ran) summary.copiesRun += 1;
      else summary.alreadyComplete += 1;
      continue;
    }
    if (code.endsWith("_legacy.drop_table")) {
      // Drop the legacy table: only when it exists.
      const legacy = table;
      const ran = await applyWhen(
        db,
        statement,
        async () => !(await readSchema(db)).tables.has(legacy),
        `drop legacy table ${legacy}`,
      );
      if (ran) summary.legacyDropped += 1;
      else summary.alreadyComplete += 1;
      continue;
    }
    if (code.includes(".create_index_") || code.includes(".create_unique_index_")) {
      // Indexes: only when the index name is absent from sqlite_master.
      // (The catalogue statements all use IF NOT EXISTS, but the
      // explicit check makes the reconciler correct regardless.)
      const index = entry.index;
      if (!index) {
        throw new Error(
          `migrationReconciler: catalogue code "${code}" creates an index but names none — refusing to reconcile an unnamed index.`,
        );
      }
      const ran = await applyWhen(
        db,
        statement,
        async () => (await readSchema(db)).indexes.has(index),
        `create index ${index}`,
      );
      if (ran) summary.indexesCreated += 1;
      else summary.alreadyComplete += 1;
      continue;
    }
    if (code.endsWith(".create_table")) {
      // One of the six new masters: only when the table is missing.
      // (New tables — existence means 0109 created them.)
      const ran = await applyWhen(
        db,
        statement,
        async () => (await readSchema(db)).tables.has(table),
        `create master table ${table}`,
      );
      if (ran) summary.mastersCreated += 1;
      else summary.alreadyComplete += 1;
      continue;
    }
    throw new Error(
      `migrationReconciler: catalogue code "${code}" matches no known 0109 entry shape — refusing to reconcile a spine whose target state changed shape.`,
    );
  }
  return summary;
}

/**
 * True when the DB is at the 0109 end state: every master exists, every
 * re-created table exists in its 0109 shape with no legacy table left,
 * and every 0109 index exists. (Row counts are not checked: a live table
 * with no legacy table is complete whether the copy moved rows or the
 * table was fresh.)
 */
export async function isReferentialSpineComplete(db: MigrationDb): Promise<boolean> {
  const schema = await readSchema(db);
  for (const entry of spineEntries()) {
    const { code, statement, table } = entry;
    if (code.endsWith(".create_table")) {
      if (!schema.tables.has(table)) return false;
      continue;
    }
    if (code.endsWith(".create_table_m0109")) {
      const live = schema.tables.get(table);
      if (live === undefined) return false;
      if (normalizeSql(live) !== normalizeSql(statement)) return false;
      if (schema.tables.has(`${table}_legacy`)) return false;
      continue;
    }
    if (code.includes(".create_index_") || code.includes(".create_unique_index_")) {
      if (!entry.index || !schema.indexes.has(entry.index)) return false;
      continue;
    }
  }
  return true;
}
