/**
 * Issue #7631 — SupraHub capability structure index pin.
 *
 * Every ownable capability (34, docs/supra/suprahub.md) has exactly
 * one index entry; every "exists"/"created" home is on disk with
 * core/ ports/ adapters/ doors/ and an index.ts barrel; every such
 * capability has its @supra/<alias> in tsconfig; in-flight homes
 * are registered, not duplicated (none in flight: SupraSec and
 * SupraReg homes are on main).
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { getTableName, is } from "drizzle-orm";
import { SQLiteTable } from "drizzle-orm/sqlite-core";
import * as schema from "../src/data/drizzleSchema";
import { describe, expect, it } from "vitest";
import { SUPRA_CAPABILITY_HOMES, SUPRA_IN_FLIGHT_HOMES } from "../src/supra/structureIndex";

const root = join(__dirname, "..");

describe("supra structure index (#7631)", () => {
  it("lists every counted ownable capability exactly once (count derived from count home)", () => {
    // Derived from docs/supra/suprahub.md count home, never a literal;
    // generated-census debt retires when SupraReg generation emits the count.
    const suprahub = readFileSync(join(root, "docs/supra/suprahub.md"), "utf8");
    const stated = suprahub.match(/Ownable capability count: (\d+)\./);
    expect(stated, "missing count-home total").not.toBeNull();
    const expected = Number(stated?.[1]);
    expect(SUPRA_CAPABILITY_HOMES).toHaveLength(expected);
    const names = SUPRA_CAPABILITY_HOMES.map((h) => h.capability);
    expect(new Set(names).size).toBe(expected);
    expect(names).not.toContain("SupraRef"); // draft, not counted until landed
    const base = SUPRA_CAPABILITY_HOMES.filter((h) => h.group !== "extension");
    expect(base).toHaveLength(17); // base on main (suprapod.md); owner base decision pending
  });

  it("every exists/created home has core/ports/adapters/doors + barrel", () => {
    for (const h of SUPRA_CAPABILITY_HOMES) {
      if (h.status === "in-flight") continue;
      for (const dir of ["core", "ports", "adapters", "doors"]) {
        // SupraVia doors retired to the generated gateway/ successor
        // (doors deprecated, #8523); gateway/ is the live surface.
        const surface = h.capability === "SupraVia" && dir === "doors" ? "gateway" : dir;
        expect(existsSync(join(root, h.home, surface)), `${h.capability} ${dir}`).toBe(true);
      }
      expect(existsSync(join(root, h.home, "index.ts")), `${h.capability} barrel`).toBe(true);
    }
  });

  it("every exists/created capability has its @supra alias in tsconfig", () => {
    const tsconfig = readFileSync(join(root, "tsconfig.json"), "utf8");
    for (const h of SUPRA_CAPABILITY_HOMES) {
      if (h.status === "in-flight") continue;
      if (h.capability === "SupraTap") continue; // barrel is feed/index.ts
      expect(tsconfig, h.alias).toContain(`"${h.alias}"`);
    }
  });

  it("in-flight homes are registered with their creating work", () => {
    const inFlight = SUPRA_CAPABILITY_HOMES.filter((h) => h.status === "in-flight");
    expect(inFlight.map((h) => h.capability).sort()).toEqual(["SupraKit", "SupraOps"]);
    for (const h of inFlight) {
      expect(SUPRA_IN_FLIGHT_HOMES[h.capability as keyof typeof SUPRA_IN_FLIGHT_HOMES]).toContain(
        "Qunsultant/cfagent#",
      );
    }
  });
});

describe("schema table-ownership census (#7895 hub reallocation)", () => {
  // Folded from the mirrored static pin this PR first carried:
  // existing-suite assertions, no new manual test file (Policy
  // Gate check (r) census). One owner per table, stated once:
  // every sqliteTable is declared in exactly one capability
  // schema file under src/data/schema/<hub>/<capability>.ts, and
  // every capability file sits under its allocated hub per
  // docs/supra/suprahub.md §1 (allocation is hub-side only;
  // capability homes do not restate it). Cross-capability FK
  // imports are allowed; declarations are not.
  const read = (relativePath: string) => readFileSync(join(root, relativePath), "utf8");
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
      const hub = (cells[0] ?? "").match(/([A-Z][A-Za-z]*Hub)/)?.[1];
      if (!hub) continue;
      for (const token of (cells[3] ?? "").match(/Supra[A-Za-z]+/g) ?? []) {
        if (isCapability(token)) allocation.set(token, hub);
      }
    }
    return allocation;
  }
  const schemaRoot = join(root, "src/data/schema");
  interface SchemaFile {
    hubDir: string;
    capability: string;
    relativePath: string;
    tables: string[];
  }
  function censusFiles(): SchemaFile[] {
    const files: SchemaFile[] = [];
    for (const hubDir of readdirSync(schemaRoot)) {
      const hubPath = join(schemaRoot, hubDir);
      expect(
        statSync(hubPath).isDirectory(),
        `schema file outside a hub directory: src/data/schema/${hubDir}`,
      ).toBe(true);
      for (const entry of readdirSync(hubPath)) {
        if (!entry.endsWith(".ts")) continue;
        const capability = entry.replace(/\.ts$/, "");
        const text = readFileSync(join(hubPath, entry), "utf8");
        const tables = [...text.matchAll(/sqliteTable\(\s*"([^"]+)"/g)].map((match) => match[1]!);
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
  const allocation = parseAllocation();
  const files = censusFiles();

  it("§1 allocates every ownable capability exactly once", () => {
    // Derived, not literal (suprahub-SW-23): the ownable set is
    // the One-Way Register's capability list, itself derived
    // from suprahub.md §3B and census-asserted.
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
    // The structure index is the hub-side registry view of the
    // same allocation — it must agree with §1 for every home.
    for (const home of SUPRA_CAPABILITY_HOMES) {
      expect(home.hub, `${home.capability} hub: structureIndex vs suprahub.md §1`).toBe(
        allocation.get(home.capability),
      );
    }
  });

  it("every capability schema file sits under its allocated hub", () => {
    for (const file of files) {
      const capability = [...allocation.keys()].find(
        (name) => name.toLowerCase() === file.capability,
      );
      expect(capability, `${file.relativePath} is not a §1-allocated capability`).toBeDefined();
      expect(
        file.hubDir,
        `${file.relativePath} must live under ${allocation.get(capability!)!.toLowerCase()}/ per suprahub.md §1`,
      ).toBe(allocation.get(capability!)!.toLowerCase());
    }
  });

  it("every sqliteTable is declared in exactly one capability file", () => {
    const declaredIn = new Map<string, string>();
    for (const file of files) {
      expect(file.tables.length, `${file.relativePath} declares no table`).toBeGreaterThan(0);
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
