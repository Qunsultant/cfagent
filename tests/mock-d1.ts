/**
 * Shared test-only D1Database stand-in over node:sqlite.
 *
 * Extracted verbatim from tests/audit_policy_ports.test.ts (#2183)
 * so agent-harness tests (e.g. the payments route tests) can bind
 * a working AGENT_DB without duplicating the mock. Test helper
 * only — never imported by src/.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SPINE_SEED_AREAS } from "../src/supra/suprareg/core/seedRows";

const MIGRATIONS_DIR = path.resolve(__dirname, "../src/data/migrations");
const DDL_DIR = path.resolve(__dirname, "../src/data/ddl/d1");

let cachedInitSql: string | null = null;
function getCachedInitSql(): string {
  if (cachedInitSql !== null) return cachedInitSql;
  // Journal-derived (#8399 baseline squash): apply every journal
  // migration in order (one baseline today), record its tag.
  const journal = JSON.parse(
    readFileSync(path.join(MIGRATIONS_DIR, "meta/_journal.json"), "utf8"),
  ) as { entries: { tag: string }[] };
  const parts = journal.entries.map((e) =>
    readFileSync(path.join(MIGRATIONS_DIR, `${e.tag}.sql`), "utf8").replaceAll(
      "--> statement-breakpoint",
      ";",
    ),
  );
  const bookkeepingSql = readFileSync(path.join(DDL_DIR, "bookkeeping.sql"), "utf8").replaceAll(
    "--> statement-breakpoint",
    ";",
  );
  const names = journal.entries.map((e) => `('${e.tag}.sql')`).join(", ");
  const tags = journal.entries.map((e) => `('${e.tag}', 1)`).join(", ");
  cachedInitSql =
    `PRAGMA foreign_keys = OFF;\n` +
    parts.map((sql) => `${sql};\n`).join("") +
    `${bookkeepingSql};\n` +
    `CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP);\n` +
    `INSERT OR IGNORE INTO d1_migrations (name) VALUES ${names};\n` +
    `INSERT OR IGNORE INTO __drizzle_migrations (hash, created_at) VALUES ${tags};\n`;
  return cachedInitSql;
}

/**
 * Provision an in-memory SQLite D1 stand-in with the pre-deployed Drizzle 3NF
 * schema and seeds (#7331). Test-only helper; mirrors pre-deploy migrations.
 */
export function seedSpineRows(sqlite: DatabaseSync): void {
  for (const area of SPINE_SEED_AREAS) {
    const stmt = sqlite.prepare(
      `INSERT OR IGNORE INTO ${area.table} (${area.columns.join(", ")}) VALUES (${area.columns.map(() => "?").join(", ")})`,
    );
    for (const row of area.rows) stmt.run(...(row as never[]));
  }
}

export function initTestD1Sqlite(sqlite: DatabaseSync): void {
  sqlite.exec(getCachedInitSql());
  // #7654 startup gate seeding leg: migration DDL-only, spine
  // seed rows inserted by the seeding mechanism (fixture mirrors
  // a gated production DB).
  seedSpineRows(sqlite);
}

/** Minimal D1Database stand-in over node:sqlite (test-only). */
export class MockD1Database {
  readonly sqlite = new DatabaseSync(":memory:");
  constructor(options?: { empty?: boolean }) {
    if (!options?.empty) {
      initTestD1Sqlite(this.sqlite);
    }
  }
  prepare(sql: string) {
    const db = this.sqlite;
    const statement = {
      // Real D1PreparedStatement exposes run/all/first/raw unbound too.
      async run() {
        return statement.bind().run();
      },
      async all() {
        return statement.bind().all();
      },
      async first() {
        return statement.bind().first();
      },
      async raw() {
        return statement.bind().raw();
      },
      bind(...params: unknown[]) {
        return {
          async run() {
            const info = db.prepare(sql).run(...(params as any[]));
            return {
              success: true,
              meta: {
                changes: info.changes,
                last_row_id: info.lastInsertRowid,
              },
              results: [],
            };
          },
          async all() {
            return { results: db.prepare(sql).all(...(params as any[])) };
          },
          async first() {
            return db.prepare(sql).get(...(params as any[])) ?? null;
          },
          async raw() {
            return db
              .prepare(sql)
              .all(...(params as any[]))
              .map((row: any) => Object.values(row));
          },
        };
      },
    };
    return statement;
  }
  async batch(statements: any[]) {
    const results: any[] = [];
    this.sqlite.exec("BEGIN");
    try {
      for (const stmt of statements) {
        results.push(await stmt.run());
      }
      this.sqlite.exec("COMMIT");
    } catch (err) {
      this.sqlite.exec("ROLLBACK");
      throw err;
    }
    return results;
  }
}
