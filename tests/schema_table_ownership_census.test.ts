import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import * as path from "node:path";
import { getTableName, is } from "drizzle-orm";
import { SQLiteTable } from "drizzle-orm/sqlite-core";
import * as schema from "../src/data/drizzleSchema";

// Table-ownership census pin (owner ruling 2026-12-17, hub reallocation).
//
// One owner per table, stated once: every sqliteTable is declared in
// exactly one capability schema file under
// src/data/schema/<hub>/<capability>.ts, and every capability file sits
// under its allocated hub per docs/supra/suprahub.md §1. Cross-capability
// FK imports are allowed; declarations are not — a table is owned by the
// capability whose file declares it, and no other file may declare it.
// Allocation drift (a file under the wrong hub, a duplicated table, a
// schema file for an unallocated capability) fails CI here instead of
// reaching review.
const read = (relativePath: string) =>
  readFileSync(path.resolve(__dirname, "..", relativePath), "utf8");

const suprahub = read("docs/supra/suprahub.md");

const isCapability = (token: string) =>
  /^Supra([A-Z][a-z]+|RSI|IVV)$/.test(token) && token !== "SupraWay";

function section(doc: string, startMarker: string, endMarker: string): string {
  const start = doc.indexOf(startMarker);
  expect(start, `missing section marker: ${startMarker}`).toBeGreaterThan(-1);
  const end = doc.indexOf(endMarker, start + startMarker.length);
  expect(end, `missing section marker: ${endMarker}`).toBeGreaterThan(-1);
  return doc.slice(start, end);
}

// §1 allocation: capability -> hub (the owns cell, cells[3]).
function parseAllocation(): Map<string, string> {
  const allocation = new Map<string, string>();
  for (const line of section(suprahub, "## 1.", "## 2.").split("\n")) {
    if (!line.startsWith("|")) continue;
    const cells = line
      .split("|")
      .map((cell) => cell.trim())
      .filter((cell) => cell.length > 0);
    // Hub cells may be markdown links ([BizHub](hubs/bizhub.md)).
    const hub = (cells[0] ?? "").match(/([A-Z][A-Za-z]*Hub)/)?.[1];
    if (!hub) continue;
    for (const token of (cells[3] ?? "").match(/Supra[A-Za-z]+/g) ?? []) {
      if (isCapability(token)) allocation.set(token, hub);
    }
  }
  return allocation;
}

const schemaRoot = path.resolve(__dirname, "..", "src/data/schema");

interface SchemaFile {
  hubDir: string;
  capability: string;
  relativePath: string;
  tables: string[];
}

function censusFiles(): SchemaFile[] {
  const files: SchemaFile[] = [];
  for (const hubDir of readdirSync(schemaRoot)) {
    const hubPath = path.join(schemaRoot, hubDir);
    expect(
      statSync(hubPath).isDirectory(),
      `schema file outside a hub directory: src/data/schema/${hubDir}`,
    ).toBe(true);
    for (const entry of readdirSync(hubPath)) {
      if (!entry.endsWith(".ts")) continue;
      const capability = entry.replace(/\.ts$/, "");
      const text = readFileSync(path.join(hubPath, entry), "utf8");
      const tables = [...text.matchAll(/sqliteTable\(\s*"([^"]+)"/g)].map(
        (match) => match[1]!,
      );
      files.push({
        hubDir,
        capability,
        relativePath: `src/data/schema/${hubDir}/${entry}`,
        tables,
      });
    }
  }
  return files;
}

describe("schema table-ownership census (#7895 hub reallocation)", () => {
  const allocation = parseAllocation();
  const files = censusFiles();

  it("§1 allocates every ownable capability exactly once", () => {
    // Derived, not literal (suprahub-SW-23): the ownable set is the
    // One-Way Register's capability list, itself derived from
    // suprahub.md §3B and census-asserted.
    const register = JSON.parse(read("tests/one_way_register.json")) as {
      capabilities: Array<{ name: string; ownerHub: string }>;
    };
    expect([...allocation.keys()].sort()).toEqual(
      register.capabilities.map((capability) => capability.name).sort(),
    );
    for (const capability of register.capabilities) {
      expect(
        allocation.get(capability.name),
        `${capability.name} hub: suprahub.md §1 vs One-Way Register`,
      ).toBe(capability.ownerHub);
    }
  });

  it("every capability schema file sits under its allocated hub", () => {
    for (const file of files) {
      const capability = [...allocation.keys()].find(
        (name) => name.toLowerCase() === file.capability,
      );
      expect(
        capability,
        `${file.relativePath} is not a §1-allocated capability`,
      ).toBeDefined();
      expect(
        file.hubDir,
        `${file.relativePath} must live under ${allocation.get(capability!)!.toLowerCase()}/ per suprahub.md §1`,
      ).toBe(allocation.get(capability!)!.toLowerCase());
    }
  });

  it("every sqliteTable is declared in exactly one capability file", () => {
    const declaredIn = new Map<string, string>();
    for (const file of files) {
      expect(
        file.tables.length,
        `${file.relativePath} declares no table`,
      ).toBeGreaterThan(0);
      for (const table of file.tables) {
        expect(
          declaredIn.has(table),
          `table ${table} declared in both ${declaredIn.get(table)} and ${file.relativePath}`,
        ).toBe(false);
        declaredIn.set(table, file.relativePath);
      }
    }
    expect(declaredIn.size).toBeGreaterThan(0);
  });

  it("the barrel exports exactly the censused tables", () => {
    const censused = new Set(files.flatMap((file) => file.tables));
    const exported = new Set<string>();
    for (const value of Object.values(schema)) {
      if (is(value, SQLiteTable)) exported.add(getTableName(value));
    }
    expect([...exported].sort()).toEqual([...censused].sort());
  });
});
