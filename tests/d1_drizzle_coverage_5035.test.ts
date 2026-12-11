/**
 * Pinning test for #5035 — D1 catalogue Drizzle coverage & export map (D-3, D-11).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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

    for (const entry of entries) {
      const table = drizzleByTable.get(entry.table!);
      expect(table, `Drizzle mapping for ${entry.table}`).toBeDefined();
      const mappedColumns = getTableConfig(table as never).columns.map((column) => column.name);
      // Later DDL migrations add columns by ALTER (0008 mas_async_jobs):
      // the table's full shape is creation + catalogue column-adds.
      const addedColumns = D1_CATALOGUE_ENTRIES.filter(
        (e) => e.table === entry.table && e.code.includes(".alter_table_add_column_"),
      ).map((e) => e.code.split(".alter_table_add_column_")[1]);
      expect(mappedColumns, `columns for ${entry.table}`).toEqual([
        ...getCreateTableColumns(entry.statement),
        ...addedColumns.filter((c) => !getCreateTableColumns(entry.statement).includes(c)),
      ]);
    }
  });

  it("D-11: resolves Drizzle exports cleanly from drizzleSchema.ts", () => {
    const src = readFileSync(resolve(process.cwd(), "src/data/drizzleSchema.ts"), "utf8");
    const defs = [...src.matchAll(/export const (\w+)\s*=\s*sqliteTable\(\s*"([^"]+)"/g)];
    expect(defs.length).toBeGreaterThanOrEqual(100);
  });
});
