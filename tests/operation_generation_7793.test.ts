// @vitest-environment node
/**
 * Issue #7793 — automated API/MCP generation + SupraReg registration.
 * pin-source: scripts/generate-operations.mjs derivation (OpenAPI
 * document + unified MCP catalogue); invariants only, no literal
 * operation counts (SW-23).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  OPERATION_INDEX,
  operationIndexEntries,
} from "../src/supra/suprareg/catalogue/operations.generated";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

describe("operation generation automation (#7793)", () => {
  it("registers both surfaces in the SupraReg generated index, ids unique and sorted", () => {
    const api = operationIndexEntries("api");
    const mcp = operationIndexEntries("mcp");
    expect(api.length).toBeGreaterThan(0);
    expect(mcp.length).toBeGreaterThan(0);
    expect(api.length + mcp.length).toBe(OPERATION_INDEX.length);
    const ids = OPERATION_INDEX.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual([...ids].sort((a, b) => a.localeCompare(b)));
    for (const entry of api) {
      expect(entry.method).toBeTruthy();
      expect(entry.path).toBeTruthy();
    }
    for (const entry of mcp) {
      expect(entry.endpoint).toMatch(/^\/mcp/);
    }
  });

  it("generation is wired into build, preflight and CI — never manual-only", () => {
    const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
    expect(pkg.scripts["gen:operations"]).toContain("generate-operations.mjs");
    expect(pkg.scripts.build).toContain("generate-operations.mjs");
    expect(pkg.scripts.gen).toContain("generate-operations.mjs");
    expect(pkg.scripts["gen:check"]).toContain("generate-operations.mjs --check");
    expect(read("scripts/ci/preflight.mjs")).toContain("gen:check");
    // CI fast gates run test:pins (this suite) + build (regenerates);
    // the workflow file itself is not editable by the GitHub App
    // integration (403 on push), so CI enforcement rides those steps.
    expect(pkg.scripts["test:pins"]).toContain("operation_generation_7793");
    expect(read(".github/workflows/ci.yml")).toContain("test:pins");
  });

  it("the manual API-only generator is archived, one generator remains", () => {
    expect(existsSync(path.join(ROOT, "scripts/generate-openapi-types.mjs"))).toBe(false);
    expect(
      existsSync(path.join(ROOT, "archive/scripts/generate-openapi-types.deprecated.mjs")),
    ).toBe(true);
    expect(existsSync(path.join(ROOT, "scripts/generate-operations.mjs"))).toBe(true);
  });
});
