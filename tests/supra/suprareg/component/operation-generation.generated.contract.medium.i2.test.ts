// @vitest-environment node
/**
 * Issue #7793 / #7800 amendment — operation generation parity pin
 * (pin-source: docs/supra/supraways/suprareg-supraway.md,
 * suprareg-SW-1).
 *
 * Derived invariant (SW-23, no literal counts): the generated
 * doors manifest, SupraReg operation seed rows, typed client and
 * OpenAPI operationIds are exactly the migrated operation
 * definitions read DIRECTLY from the capability door homes — one
 * definition + one Zod schema generates every door/registration,
 * with no catalogue file, no declaration aggregation and no
 * family adapter between definition and generation (owner ruling
 * 2026-12-21). On this base the migrated set is SupraDoc's
 * SUPRADOC_OPERATIONS plus SupraTap's index-list definition
 * (SUPRATAP_DOOR_OPERATIONS, #8045 on main) plus SupraRes options
 * screens (OPTIONS_OPERATIONS, #8031 on main) plus SupraPub doors
 * (SUPRAPUB_DOOR_OPERATIONS, COO coordination 2026-12-24, served
 * mcp:trade scope preserved end-to-end): a new operation
 * declares the uniform fields in its door home and migrates —
 * it is never indexed into the legacy census to make this pass.
 * Other capabilities' definitions land with #8072, which rebases
 * onto this generator. The unmigrated legacy
 * census is disjoint from the migrated set and shrink-only
 * (generator-enforced in gen:check, which also proves served MCP
 * parity); legacy is never claimed as registered or at parity.
 */
import { describe, it, expect, vi } from "vitest";
import { TEST_TIMEOUTS } from "../../../../config/timeouts";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

vi.mock("@cloudflare/ai-chat", () => ({
  AIChatAgent: class MockAIChatAgent {},
}));
vi.mock("agents", () => ({
  routeAgentRequest: async () => null,
  Agent: class MockAgent {},
}));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

import { SUPRADOC_OPERATIONS } from "../../../../src/supra/supradoc/doors/schema";
import { SUPRATAP_DOOR_OPERATIONS } from "../../../../src/supra/supratap/doors/indexListDoors";
import { OPTIONS_OPERATIONS } from "../../../../src/supra/suprares/doors/optionsRoutes";
import { SUPRAPUB_DOOR_OPERATIONS } from "../../../../src/supra/suprapub/doors/operations";
import { SUPRASOC_DOOR_OPERATIONS } from "../../../../src/supra/suprasoc/doors/operations";
import { SCREENER_DOOR_DEFINITIONS } from "../../../../src/supra/suprares/core/screenerOperations";
import {
  GENERATED_OPERATION_DOORS,
  OPERATION_SEED_ROWS,
} from "../../../../src/supra/suprareg/operations.generated";
import { getPlatformOpenApiDocument } from "../../../../src/api/v2/platformApp";
import * as operationClient from "../../../../src/client/v2/operationClient.generated";

/** The one definitions, read directly from their door homes. */
const DEFINITIONS = [
  ...Object.values(SUPRADOC_OPERATIONS),
  ...SUPRATAP_DOOR_OPERATIONS,
  ...OPTIONS_OPERATIONS,
  ...SUPRAPUB_DOOR_OPERATIONS,
  ...SUPRASOC_DOOR_OPERATIONS,
  ...SCREENER_DOOR_DEFINITIONS,
] as readonly {
  capability: string;
  slug: string;
  operation: string;
  apiName: string;
  mcpName: string;
  scope: string;
  method: string;
  path: string;
  description: string;
  source: string;
  inputSchema?: unknown;
  outputSchema?: unknown;
}[];

const legacyCensus = JSON.parse(
  readFileSync(
    join(process.cwd(), "src", "generated", "operations", "legacy-census.json"),
    "utf8",
  ),
) as { api: string[]; mcp: string[] };

describe("#7793 operation generation parity (migrated set)", () => {
  it("generated doors are exactly the migrated definitions", () => {
    expect(GENERATED_OPERATION_DOORS.length).toBe(DEFINITIONS.length);
    expect(GENERATED_OPERATION_DOORS.length).toBeGreaterThan(0);
    const byId = new Map(GENERATED_OPERATION_DOORS.map((d) => [d.id, d]));
    for (const def of DEFINITIONS) {
      const door = byId.get(`${def.slug}:${def.operation}`);
      expect(
        door,
        `${def.slug}:${def.operation} missing from generated doors`,
      ).toBeDefined();
      expect(door?.api).toEqual({
        name: def.apiName,
        method: def.method.toUpperCase(),
        path: def.path,
      });
      // Served mcp:-prefixed scopes normalize prefix-only; trade preserved.
      expect(door?.mcp).toEqual({
        name: def.mcpName,
        scope: def.scope.replace(/^mcp:/, ""),
      });
      expect(door?.canonicalApiName).toBe(`api_${def.slug}_${def.operation}`);
      expect(door?.canonicalMcpName).toBe(`mcp_${def.slug}_${def.operation}`);
      expect(door?.hasInputSchema).toBe(Boolean(def.inputSchema));
      expect(door?.hasOutputSchema).toBe(Boolean(def.outputSchema));
      expect(door?.source).toBe(def.source);
      expect(def.path.startsWith("/api/v2/"), def.path).toBe(true);
      expect(def.description.trim().length).toBeGreaterThan(0);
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
  });

  it("typed client has one callable per migrated operation", () => {
    for (const door of GENERATED_OPERATION_DOORS) {
      const fn = (operationClient as Record<string, unknown>)[
        door.clientFunction
      ];
      expect(typeof fn, `client function ${door.clientFunction}`).toBe(
        "function",
      );
    }
  });

  it("OpenAPI operationIds derive from the definitions", () => {
    const doc = getPlatformOpenApiDocument() as {
      paths: Record<string, Record<string, { operationId?: string }>>;
    };
    for (const door of GENERATED_OPERATION_DOORS) {
      const operation =
        doc.paths[door.api.path]?.[door.api.method.toLowerCase()];
      expect(
        operation,
        `${door.api.method} ${door.api.path} not served`,
      ).toBeDefined();
      // View ops share a served route; operationId is a sibling definition.
      const siblings = GENERATED_OPERATION_DOORS.filter(
        (d) => d.api.method === door.api.method && d.api.path === door.api.path,
      ).map((d) => d.api.name);
      expect(siblings).toContain(operation?.operationId);
    }
  });

  it("legacy census is disjoint from migrated operations", () => {
    const migratedRoutes = new Set(
      GENERATED_OPERATION_DOORS.map((d) => `${d.api.method} ${d.api.path}`),
    );
    const migratedTools = new Set(
      GENERATED_OPERATION_DOORS.map((d) => d.mcp.name),
    );
    for (const route of legacyCensus.api) {
      expect(
        migratedRoutes.has(route),
        `legacy census lists migrated ${route}`,
      ).toBe(false);
    }
    for (const tool of legacyCensus.mcp) {
      expect(
        migratedTools.has(tool),
        `legacy census lists migrated ${tool}`,
      ).toBe(false);
    }
    expect(new Set(legacyCensus.api).size).toBe(legacyCensus.api.length);
    expect(new Set(legacyCensus.mcp).size).toBe(legacyCensus.mcp.length);
  });

  it(
    "generator reads definitions directly and is wired into build/gen:check/pins",
    { timeout: TEST_TIMEOUTS.operationGenerationGenCheckMs },
    () => {
      const generator = readFileSync(
        join(process.cwd(), "scripts", "generate", "generate-operations.mjs"),
        "utf8",
      );
      expect(generator).toContain("scanDefinitionRegistries");
      expect(generator).not.toMatch(
        /_OPERATION_DECLARATIONS|OPERATION_CATALOGUE/,
      );
      const pkg = JSON.parse(
        readFileSync(join(process.cwd(), "package.json"), "utf8"),
      );
      expect(pkg.scripts.build).toContain("gen:check");
      expect(pkg.scripts["gen:operations"]).toContain(
        "generate-operations.mjs",
      );
      expect(pkg.scripts["gen:check"]).toContain(
        "generate-operations.mjs --check",
      );
      expect(pkg.scripts["test:pins"]).toContain(
        "operation-generation.generated.contract.medium.i2.test.ts",
      );
      const preflight = readFileSync(
        join(process.cwd(), "scripts", "ci", "preflight.mjs"),
        "utf8",
      );
      expect(preflight).toContain('"gen:check"');
      // CI enforcement: this suite runs in CI via test:pins, and the
      // generator --check below fails closed on any hand-edit of the
      // generated manifest/client/OpenAPI or a grown legacy census.
      // (The workflow file itself is not editable by the GitHub
      // integration — 403 on push — so enforcement rides the existing
      // pin job + preflight gen:check, no second mechanism.)
      execFileSync(
        process.execPath,
        ["scripts/generate/operations/generate-operations.mjs", "--check"],
        {
          cwd: process.cwd(),
          stdio: "pipe",
          timeout: TEST_TIMEOUTS.operationGenerationGenCheckMs,
        },
      );
    },
  );
});
