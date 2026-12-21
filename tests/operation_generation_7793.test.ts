// @vitest-environment node
/**
 * Issue #7793 / programme #7949 — operation generation parity pin
 * (pin-source: docs/supra/supraways/suprareg-supraway.md,
 * suprareg-SW-1).
 *
 * Derived invariant (SW-23, no literal counts): the generated
 * doors manifest, SupraReg operation seed rows, typed client and
 * OpenAPI operationIds are exactly the migrated operation
 * definitions (OPERATION_CATALOGUE) — one definition generates
 * every door/registration, and divergence in any generated output
 * fails here. The unmigrated legacy census is disjoint from the
 * migrated set and shrink-only (generator-enforced in gen:check,
 * which also proves served MCP parity); legacy is never claimed
 * as registered or at parity.
 */
import { describe, it, expect, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

import { OPERATION_CATALOGUE } from "../src/supra/suprareg/catalogue/operationCatalogue";
import {
  GENERATED_OPERATION_DOORS,
  OPERATION_SEED_ROWS,
} from "../src/supra/suprareg/catalogue/operations.generated";
import { getPlatformOpenApiDocument } from "../src/api/v2/platformApp";
import * as operationClient from "../src/client/v2/operationClient.generated";

const legacyCensus = JSON.parse(
  readFileSync(
    join(process.cwd(), "generated", "operations", "legacy-census.json"),
    "utf8",
  ),
) as { api: string[]; mcp: string[] };

describe("#7793 operation generation parity", () => {
  it("generated doors are exactly the migrated definitions", () => {
    expect(GENERATED_OPERATION_DOORS.length).toBe(OPERATION_CATALOGUE.length);
    expect(GENERATED_OPERATION_DOORS.length).toBeGreaterThan(0);
    const byId = new Map(GENERATED_OPERATION_DOORS.map((d) => [d.id, d]));
    for (const def of OPERATION_CATALOGUE) {
      const door = byId.get(`${def.slug}:${def.operation}`);
      expect(door, `${def.slug}:${def.operation} missing from generated doors`).toBeDefined();
      expect(door?.api).toEqual({
        name: def.apiName,
        method: def.method.toUpperCase(),
        path: def.path,
      });
      expect(door?.mcp).toEqual({ name: def.mcpName, scope: def.scope });
      expect(door?.canonicalApiName).toBe(def.canonicalApiName);
      expect(door?.canonicalMcpName).toBe(def.canonicalMcpName);
      expect(door?.hasInputSchema).toBe(Boolean(def.inputSchema));
      expect(door?.hasOutputSchema).toBe(Boolean(def.outputSchema));
      expect(door?.source).toBe(def.source);
    }
  });

  it("SupraReg operation seed rows derive from the same definitions", () => {
    expect(OPERATION_SEED_ROWS.length).toBe(OPERATION_CATALOGUE.length);
    const ids = new Set(OPERATION_SEED_ROWS.map((r) => r.id));
    expect(ids.size).toBe(OPERATION_SEED_ROWS.length);
    for (const row of OPERATION_SEED_ROWS) {
      expect(row.kind).toBe("operation");
      const door = GENERATED_OPERATION_DOORS.find(
        (d) => `operation:${d.id}` === row.id,
      );
      expect(door, `seed row ${row.id} has no generated door`).toBeDefined();
      expect(row.apiName).toBe(door?.api.name);
      expect(row.mcpName).toBe(door?.mcp.name);
      expect(row.method).toBe(door?.api.method);
      expect(row.path).toBe(door?.api.path);
      expect(row.scope).toBe(door?.mcp.scope);
    }
    const seedIndex = readFileSync(
      join(process.cwd(), "src", "supra", "suprareg", "seeding", "seedIndex.generated.ts"),
      "utf8",
    );
    expect(seedIndex).toContain("suprareg-operation-seeds");
  });

  it("typed client has one callable per migrated operation", () => {
    for (const door of GENERATED_OPERATION_DOORS) {
      const fn = (operationClient as Record<string, unknown>)[door.clientFunction];
      expect(typeof fn, `client function ${door.clientFunction}`).toBe("function");
    }
  });

  it("OpenAPI operationIds derive from the definitions", () => {
    const doc = getPlatformOpenApiDocument() as {
      paths: Record<string, Record<string, { operationId?: string }>>;
    };
    for (const door of GENERATED_OPERATION_DOORS) {
      const operation = doc.paths[door.api.path]?.[door.api.method.toLowerCase()];
      expect(operation, `${door.api.method} ${door.api.path} not served`).toBeDefined();
      expect(operation?.operationId).toBe(door.api.name);
    }
  });

  it("legacy census is disjoint from migrated operations", () => {
    const migratedRoutes = new Set(
      GENERATED_OPERATION_DOORS.map((d) => `${d.api.method} ${d.api.path}`),
    );
    const migratedTools = new Set(GENERATED_OPERATION_DOORS.map((d) => d.mcp.name));
    for (const route of legacyCensus.api) {
      expect(migratedRoutes.has(route), `legacy census lists migrated ${route}`).toBe(false);
    }
    for (const tool of legacyCensus.mcp) {
      expect(migratedTools.has(tool), `legacy census lists migrated ${tool}`).toBe(false);
    }
    expect(new Set(legacyCensus.api).size).toBe(legacyCensus.api.length);
    expect(new Set(legacyCensus.mcp).size).toBe(legacyCensus.mcp.length);
  });

  it("no hand catalogue, no separate surface indexing, manual generator archived", () => {
    const catalogue = readFileSync(
      join(process.cwd(), "src", "supra", "suprareg", "catalogue", "operationCatalogue.ts"),
      "utf8",
    );
    expect(catalogue).toContain("operationCatalogue.generated");
    expect(catalogue).not.toMatch(/const \w+Operations = \(\)/);
    const aggregator = readFileSync(
      join(process.cwd(), "src", "supra", "suprareg", "catalogue", "operationCatalogue.generated.ts"),
      "utf8",
    );
    expect(aggregator).toContain("GENERATED by `scripts/generate-operations.mjs`");
    expect(aggregator).toContain("_OPERATION_DECLARATIONS");
    expect(existsSync(join(process.cwd(), "scripts", "generate-openapi-types.mjs"))).toBe(false);
    expect(
      existsSync(
        join(process.cwd(), "archive", "scripts", "generate-openapi-types.deprecated.mjs"),
      ),
    ).toBe(true);
    const pkg = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8"));
    expect(pkg.scripts.build).toContain("generate-operations.mjs");
    expect(pkg.scripts["gen:check"]).toContain("generate-operations.mjs --check");
    expect(pkg.scripts["test:pins"]).toContain("operation_generation_7793.test.ts");
  });
});
