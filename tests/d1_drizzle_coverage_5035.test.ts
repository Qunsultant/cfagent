/**
 * Pinning test for #5035 — D1 catalogue Drizzle coverage & export map (D-3, D-11).
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { getTableName } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import * as drizzleSchema from "../src/data/drizzleSchema";
import {
  D1_CATALOGUE_ENTRIES,
  D1_MIGRATION_CODES,
} from "../src/data/schemaComponent/d1Catalogue";

function getDrizzleTables(): Map<string, unknown> {
  const tables = new Map<string, unknown>();
  for (const value of Object.values(drizzleSchema)) {
    if (value && typeof value === "object") {
      try {
        tables.set(getTableName(value as never), value);
      } catch {
        // Ignore non-table exports.
      }
    }
  }
  return tables;
}

function getCreateTableColumns(statement: string): string[] {
  const match = statement.match(
    /CREATE TABLE(?:\s+IF NOT EXISTS)?\s+[`"]?[a-zA-Z0-9_]+[`"]?\s*\(([\s\S]*)\)/i,
  );
  if (!match) return [];

  const definitions: string[] = [];
  let depth = 0;
  let quote: "'" | '"' | "`" | null = null;
  let current = "";
  const body = match[1];
  for (let index = 0; index < body.length; index += 1) {
    const character = body[index];
    if (quote) {
      current += character;
      if (character === quote) {
        if (body[index + 1] === quote) {
          current += body[index + 1];
          index += 1;
        } else {
          quote = null;
        }
      }
    } else if (character === "'" || character === '"' || character === "`") {
      quote = character;
      current += character;
    } else if (character === "(") {
      depth += 1;
      current += character;
    } else if (character === ")") {
      depth -= 1;
      if (depth < 0) break;
      current += character;
    } else if (character === "," && depth === 0) {
      definitions.push(current.trim());
      current = "";
    } else {
      current += character;
    }
  }
  if (current.trim()) definitions.push(current.trim());

  return definitions
    .filter((definition) => !/^(PRIMARY KEY|UNIQUE|FOREIGN KEY|CHECK|CONSTRAINT)\b/i.test(definition))
    .map((definition) => {
      const column = definition.match(/^(?:"([^"]+)"|`([^`]+)`|([a-zA-Z0-9_]+))/);
      return column?.[1] ?? column?.[2] ?? column?.[3] ?? "";
    })
    .filter(Boolean);
}

describe("#5035 D1 Drizzle coverage and table map", () => {
  it("D-3: every CREATE TABLE in D1_CATALOGUE_ENTRIES has a Drizzle sqliteTable definition", () => {
    const drizzleByTable = getDrizzleTables();

    const d1Tables = new Set<string>();
    for (const entry of D1_CATALOGUE_ENTRIES) {
      const m = entry.statement.match(/CREATE TABLE(?:\s+IF NOT EXISTS)?\s+[`"]?([a-zA-Z0-9_]+)[`"]?/i);
      if (m?.[1] && entry.kind === "schema" && entry.code.endsWith(".create_table")) {
        d1Tables.add(m[1]);
      }
    }

    const missing = [...d1Tables].filter((t) => !drizzleByTable.has(t)).sort();
    expect(missing).toEqual([]);
    expect(d1Tables.size).toBeGreaterThanOrEqual(220);
  });

  it("D-12: generated initial schema Drizzle columns match every externalized SQL table", () => {
    const drizzleByTable = getDrizzleTables();
    const entries = D1_CATALOGUE_ENTRIES.filter(
      (entry) => entry.kind === "schema" && entry.code.endsWith(".create_table") && entry.table,
    );
    // Issue #7402 (S3): migration 0008 is the first externalized D1
    // migration with an ALTER TABLE ADD COLUMN — the live table carries
    // the added column appended after the created columns, and so must
    // the Drizzle definition. The catalogue models the ALTER as
    // `alter_table_add_column_<column>`; apply it here, in catalogue
    // order, or the pin compares Drizzle against the stale initial
    // CREATE TABLE.
    const addedColumns = new Map<string, string[]>();
    for (const entry of D1_CATALOGUE_ENTRIES) {
      const m = entry.code.match(/\.alter_table_add_column_([a-zA-Z0-9_]+)$/);
      if (!m || entry.kind !== "schema" || !entry.table) continue;
      const cols = addedColumns.get(entry.table) ?? [];
      cols.push(m[1]);
      addedColumns.set(entry.table, cols);
    }

    // Issue #8015: predeploy migrations that are not in the Drizzle
    // journal (scripts/ci/predeploy-d1-migrate.mjs reads the files
    // directly) never enter the catalogue, so their ALTER TABLE ADD
    // COLUMN columns are derived from the migration files on disk —
    // generically, never a hand-listed column set.
    const journal = JSON.parse(
      readFileSync(
        resolve(process.cwd(), "src/data/migrations/meta/_journal.json"),
        "utf8",
      ),
    ) as { entries: Array<{ tag: string }> };
    const journalTags = new Set(journal.entries.map((entry) => entry.tag));
    const migrationsDir = resolve(process.cwd(), "src/data/migrations");
    for (const file of readdirSync(migrationsDir).sort()) {
      if (!file.endsWith(".sql")) continue;
      if (journalTags.has(file.replace(/\.sql$/, ""))) continue;
      const sql = readFileSync(resolve(migrationsDir, file), "utf8");
      for (const m of sql.matchAll(
        /ALTER TABLE [`"]?(\w+)[`"]? ADD COLUMN [`"]?(\w+)[`"]?/gi,
      )) {
        const cols = addedColumns.get(m[1]) ?? [];
        if (!cols.includes(m[2])) cols.push(m[2]);
        addedColumns.set(m[1], cols);
      }
    }

    for (const entry of entries) {
      const table = drizzleByTable.get(entry.table!);
      expect(table, `Drizzle mapping for ${entry.table}`).toBeDefined();
      const mappedColumns = getTableConfig(table as never).columns.map((column) => column.name);
      expect(mappedColumns, `columns for ${entry.table}`).toEqual([
        ...getCreateTableColumns(entry.statement),
        ...(addedColumns.get(entry.table!) ?? []),
      ]);
    }
  });

  it("D-11: resolves Drizzle exports cleanly from the per-capability schema files", () => {
    // #7895 split-on-touch: table definitions live in
    // src/data/schema/<hub>/<capability>.ts; drizzleSchema.ts is the barrel.
    const schemaDir = resolve(process.cwd(), "src/data/schema");
    const files: string[] = [];
    for (const hub of readdirSync(schemaDir, { withFileTypes: true })) {
      if (!hub.isDirectory()) continue;
      for (const entry of readdirSync(join(schemaDir, hub.name))) {
        if (entry.endsWith(".ts")) files.push(join(schemaDir, hub.name, entry));
      }
    }
    expect(files.length).toBeGreaterThanOrEqual(20);
    const src = files.map((f) => readFileSync(f, "utf8")).join("\n");
    const defs = [...src.matchAll(/export const (\w+)\s*=\s*sqliteTable\(\s*"([^"]+)"/g)];
    expect(defs.length).toBeGreaterThanOrEqual(100);
  });
});
