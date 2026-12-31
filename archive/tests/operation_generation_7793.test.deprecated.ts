// @deprecated superseded-by: tests/supra/suprareg/component/operation-generation.generated.contract.medium.i2.test.ts (superseded delta from #8072 preserved path-mirrored zero-live, #7793)
// @vitest-environment node
/**
 * Issue #7793 / programme #7949 — operation generation parity pin
 * (pin-source: docs/supra/supraways/suprareg-supraway.md,
 * suprareg-SW-1).
 *
 * Derived invariant (SW-23, no literal counts): the generated
 * gateway manifest, SupraReg operation seed rows, typed client and
 * OpenAPI operationIds are exactly the migrated operation
 * definitions read DIRECTLY from the capability gateway homes — one
 * definition generates every gateway/registration, with no
 * catalogue file, no declaration aggregation and no family
 * adapter between definition and generation (owner ruling
 * 2026-12-21). Divergence in any generated output fails here.
 * The unmigrated legacy census is disjoint from the migrated set
 * and shrink-only (generator-enforced in gen:check, which also
 * proves served MCP parity); legacy is never claimed as
 * registered or at parity.
 */
import { describe, it, expect, vi } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

import { SUPRADOC_OPERATIONS } from "../src/supra/supradoc/gateway/schema";
import { SUPRALIN_GATEWAY_OPERATIONS } from "../src/supra/supralin/gateway/operations";
import { SUPRAPUB_GATEWAY_OPERATIONS } from "../src/supra/suprapub/gateway/operations";
import { SCREENER_OPERATIONS } from "../src/supra/suprares/gateway/screenerRoutes";
import { SUPRASEC_GATEWAY_OPERATIONS } from "../src/supra/suprasec/gateway/operations";
import { SUPRASET_GATEWAY_OPERATIONS } from "../src/supra/supraset/gateway/operations";
import { SUPRATIK_GATEWAY_OPERATIONS } from "../src/supra/supratik/gateway/operations";
import {
  GENERATED_OPERATION_GATEWAYS,
  OPERATION_SEED_ROWS,
} from "../src/supra/suprareg/operations.generated";
import { getPlatformOpenApiDocument } from "../src/api/v2/platformApp";
import * as operationClient from "../src/client/v2/operationClient.generated";

/** The one definitions, read directly from their gateway homes. */
const DEFINITIONS = [
  ...Object.values(SUPRADOC_OPERATIONS),
  ...SUPRALIN_GATEWAY_OPERATIONS,
  ...SUPRAPUB_GATEWAY_OPERATIONS,
  ...SCREENER_OPERATIONS,
  ...SUPRASEC_GATEWAY_OPERATIONS,
  ...SUPRASET_GATEWAY_OPERATIONS,
  ...SUPRATIK_GATEWAY_OPERATIONS,
] as readonly {
  capability: string;
  slug: string;
  operation: string;
  apiName: string;
  mcpName: string;
  scope: "read" | "write";
  method: string;
  path: string;
  description: string;
  source: string;
  inputSchema?: unknown;
  outputSchema?: unknown;
}[];

const legacyCensus = JSON.parse(
  readFileSync(
    join(process.cwd(), "generated", "operations", "legacy-census.json"),
    "utf8",
  ),
) as { api: string[]; mcp: string[] };

describe("#7793 operation generation parity", () => {
  it("generated gateway are exactly the migrated definitions", () => {
    expect(GENERATED_OPERATION_GATEWAYS.length).toBe(DEFINITIONS.length);
    expect(GENERATED_OPERATION_GATEWAYS.length).toBeGreaterThan(0);
    const byId = new Map(GENERATED_OPERATION_GATEWAYS.map((d) => [d.id, d]));
    for (const def of DEFINITIONS) {
      const gateway = byId.get(`${def.slug}:${def.operation}`);
      expect(gateway, `${def.slug}:${def.operation} missing from generated gateway`).toBeDefined();
      expect(gateway?.api).toEqual({
        name: def.apiName,
        method: def.method.toUpperCase(),
        path: def.path,
      });
      expect(gateway?.mcp).toEqual({ name: def.mcpName, scope: def.scope });
      expect(gateway?.canonicalApiName).toBe(`api_${def.slug}_${def.operation}`);
      expect(gateway?.canonicalMcpName).toBe(`mcp_${def.slug}_${def.operation}`);
      expect(gateway?.hasInputSchema).toBe(Boolean(def.inputSchema));
      expect(gateway?.hasOutputSchema).toBe(Boolean(def.outputSchema));
      expect(gateway?.source).toBe(def.source);
      // Uniform definition fields, valid at the source.
      expect(def.path.startsWith("/api/v2/"), def.path).toBe(true);
      expect(def.description.trim().length).toBeGreaterThan(0);
      const legacy = [`${def.slug}_${def.operation}`, def.operation];
      expect(
        [`api_${def.slug}_${def.operation}`, ...legacy].includes(def.apiName),
        `${def.source} apiName ${def.apiName}`,
      ).toBe(true);
      expect(
        [`mcp_${def.slug}_${def.operation}`, ...legacy].includes(def.mcpName),
        `${def.source} mcpName ${def.mcpName}`,
      ).toBe(true);
    }
    const mcpNames = DEFINITIONS.map((d) => d.mcpName);
    expect(new Set(mcpNames).size).toBe(mcpNames.length);
    const routes = DEFINITIONS.map((d) => `${d.method} ${d.path} ${d.apiName}`);
    expect(new Set(routes).size).toBe(routes.length);
  });

  it("SupraReg operation seed rows derive from the same definitions", () => {
    expect(OPERATION_SEED_ROWS.length).toBe(DEFINITIONS.length);
    const ids = new Set(OPERATION_SEED_ROWS.map((r) => r.id));
    expect(ids.size).toBe(OPERATION_SEED_ROWS.length);
    for (const row of OPERATION_SEED_ROWS) {
      expect(row.kind).toBe("operation");
      const gateway = GENERATED_OPERATION_GATEWAYS.find(
        (d) => `operation:${d.id}` === row.id,
      );
      expect(gateway, `seed row ${row.id} has no generated gateway`).toBeDefined();
      expect(row.apiName).toBe(gateway?.api.name);
      expect(row.mcpName).toBe(gateway?.mcp.name);
      expect(row.method).toBe(gateway?.api.method);
      expect(row.path).toBe(gateway?.api.path);
      expect(row.scope).toBe(gateway?.mcp.scope);
    }
    const seedIndex = readFileSync(
      join(process.cwd(), "src", "supra", "suprareg", "seeding", "seedIndex.generated.ts"),
      "utf8",
    );
    expect(seedIndex).toContain("suprareg-operation-seeds");
  });

  it("typed client has one callable per migrated operation", () => {
    for (const gateway of GENERATED_OPERATION_GATEWAYS) {
      const fn = (operationClient as Record<string, unknown>)[gateway.clientFunction];
      expect(typeof fn, `client function ${gateway.clientFunction}`).toBe("function");
    }
  });

  it("OpenAPI operationIds derive from the definitions", () => {
    const doc = getPlatformOpenApiDocument() as {
      paths: Record<string, Record<string, { operationId?: string }>>;
    };
    for (const gateway of GENERATED_OPERATION_GATEWAYS) {
      const operation = doc.paths[gateway.api.path]?.[gateway.api.method.toLowerCase()];
      expect(operation, `${gateway.api.method} ${gateway.api.path} not served`).toBeDefined();
      expect(operation?.operationId).toBe(gateway.api.name);
    }
  });

  it("legacy census is disjoint from migrated operations", () => {
    const migratedRoutes = new Set(
      GENERATED_OPERATION_GATEWAYS.map((d) => `${d.api.method} ${d.api.path}`),
    );
    const migratedTools = new Set(GENERATED_OPERATION_GATEWAYS.map((d) => d.mcp.name));
    for (const route of legacyCensus.api) {
      expect(migratedRoutes.has(route), `legacy census lists migrated ${route}`).toBe(false);
    }
    for (const tool of legacyCensus.mcp) {
      expect(migratedTools.has(tool), `legacy census lists migrated ${tool}`).toBe(false);
    }
    expect(new Set(legacyCensus.api).size).toBe(legacyCensus.api.length);
    expect(new Set(legacyCensus.mcp).size).toBe(legacyCensus.mcp.length);
  });

  it("no intermediate catalogue/declaration layer remains in src", () => {
    const supra = join(process.cwd(), "src", "supra");
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? walk(path) : [path];
      });
    for (const file of walk(supra).filter((f) => f.endsWith(".ts"))) {
      const rel = relative(process.cwd(), file);
      expect(rel.endsWith("gatewayCatalogue.ts"), `${rel} is a gatewayCatalogue file`).toBe(false);
      const text = readFileSync(file, "utf8");
      expect(text, `${rel} aggregates declarations`).not.toMatch(
        /_OPERATION_DECLARATIONS|OPERATION_CATALOGUE/,
      );
    }
    for (const gone of [
      "src/supra/suprareg/catalogue/operationCatalogue.ts",
      "src/supra/suprareg/catalogue/operationCatalogue.generated.ts",
      "src/supra/suprareg/catalogue/operations.ts",
      "src/supra/suprareg/catalogue/operationGateways.ts",
      "src/supra/suprareg/catalogue/operations.generated.ts",
      "src/supra/supradoc/gateway/operationDeclarations.ts",
      "src/supra/supratik/supratikCatalogue.ts",
      "scripts/generate-openapi-types.mjs",
    ]) {
      expect(existsSync(join(process.cwd(), gone)), `${gone} still live`).toBe(false);
    }
    for (const archived of [
      "archive/src/supra/suprareg/catalogue/operationCatalogue.deprecated.ts",
      "archive/src/supra/suprareg/catalogue/operations.deprecated.ts",
      "archive/src/supra/supralin/gatewayCatalogue.deprecated.ts",
      "archive/src/supra/supraset/gatewayCatalogue.deprecated.ts",
      "archive/src/supra/suprasec/gatewayCatalogue.deprecated.ts",
      "archive/src/supra/supravia/gatewayCatalogue.deprecated.ts",
      "archive/src/supra/supratik/supratikCatalogue.deprecated.ts",
      "archive/scripts/generate-openapi-types.deprecated.mjs",
    ]) {
      expect(existsSync(join(process.cwd(), archived)), `${archived} missing`).toBe(true);
    }
    const generator = readFileSync(
      join(process.cwd(), "scripts", "generate-operations.mjs"),
      "utf8",
    );
    expect(generator).toContain("scanDefinitionRegistries");
    expect(generator).not.toMatch(/_OPERATION_DECLARATIONS|OPERATION_CATALOGUE/);
    const pkg = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8"));
    expect(pkg.scripts.build).toContain("generate-operations.mjs");
    expect(pkg.scripts["gen:check"]).toContain("generate-operations.mjs --check");
    expect(pkg.scripts["test:pins"]).toContain("operation_generation_7793.test.ts");
  });

  it("every literal registerTool name in a capability home is a definition", () => {
    const supra = join(process.cwd(), "src", "supra");
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? walk(path) : [path];
      });
    const mcpNames = new Set(DEFINITIONS.map((d) => d.mcpName));
    for (const file of walk(supra).filter((f) => f.endsWith(".ts"))) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/registerTool\(\s*"([a-z][a-z0-9_]*)"/g)) {
        expect(
          mcpNames.has(m[1]),
          `${relative(process.cwd(), file)} registers undefined tool ${m[1]}`,
        ).toBe(true);
      }
    }
  });
});
