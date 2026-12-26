// @vitest-environment node
/**
 * Generated mirrored contract (#8621): cases generated from the one
 * OPTIONS_OPERATIONS definitions (#7800) through the one generation
 * pipeline. The uniform-fields / generated-doors-manifest contract
 * stays in options-operations.generated.contract.small.i2.test.ts;
 * this family carries the generated contract cases and the retired
 * flat manual test's preserved titles.
 *
 * Consumer of the one generation pipeline (#8612, pipeline #8163):
 * generated valid/invalid contract cases and the default-deny
 * permission matrix derive from the same definitions through
 * src/supra/supraops/generation — no private generator.
 *
 * Equivalence mapping for the retired manual test
 * tests/options_doors_8031.test.ts (deleted same PR on generated
 * equivalence, titles preserved verbatim below, assertion
 * superset — the SupraTik door-parity retirement pattern):
 * - "defines options operations once with generated paths" ->
 *   preserved, plus generatedOperationInvariants == [].
 * - "catalogue is the definitions, OpenAPI carries every
 *   operation" -> preserved, plus catalogueParityViolations == [].
 * - "unknown operation refuses by name, fail-closed" -> preserved.
 * - "delegates execution to the existing engine handler seam" ->
 *   preserved.
 * - "standard capability structure complete for SupraRes slice" ->
 *   preserved.
 * Superset beyond the manual file: generated valid cases parse /
 * invalid cases refuse per operation, permission matrix defaults
 * to deny. Named exceptions (#8578 fields absent on this
 * definition): persona/audience, tenant binding, HITL, audit —
 * missingSecurityMetadata names them; strict mode fails closed
 * until they land. One more named exception: the definition
 * input schemas are plain zod objects (unknown keys stripped,
 * not refused), so the generated undeclared-property invalid
 * case does not refuse yet; it is asserted as the known gap
 * below, never silently dropped, until the definition schemas
 * become strictObject.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

import { existsSync, readFileSync } from "node:fs";
import {
  OPTIONS_MCP_TOOL_METADATA,
  OPTIONS_OPERATIONS,
  executeOptionsOperation,
  optionsCatalogue,
} from "../../../../src/supra/suprares/doors/optionsRoutes";
import { getPlatformOpenApiDocument } from "../../../../src/api/v2/platformApp";
import {
  catalogueParityViolations,
  generateOperationContractCases,
  generatePermissionCases,
  generatedOperationInvariants,
  missingSecurityMetadata,
  type OperationDefinition,
} from "../../../../src/supra/supraops/generation";

const definitions: OperationDefinition[] = OPTIONS_OPERATIONS.map((op) => ({
  method: op.method.toUpperCase(),
  path: op.path,
  description: op.description,
  inputSchema: op.inputSchema,
  outputSchema: op.outputSchema,
  operation: op.operation,
  apiName: op.apiName,
  mcpName: op.mcpName,
  scope: op.scope,
}));

const options = { seed: 7895, validCasesPerOperation: 4, strictSecurityMetadata: false };

describe("options operation contract generated cases (#8612/#8621)", () => {
  it("generated valid cases parse and invalid cases refuse; permission matrix defaults to deny", () => {
    expect(generatedOperationInvariants(definitions)).toEqual([]);
    expect(catalogueParityViolations(definitions, optionsCatalogue())).toEqual([]);
    const cases = generateOperationContractCases(definitions, options);
    expect(cases.length).toBeGreaterThan(0);
    for (const testCase of cases) {
      const def = definitions.find((d) => `${d.method} ${d.path}` === testCase.operationKey);
      const parsed = def?.inputSchema.safeParse(testCase.input).success;
      if (testCase.name === "undeclared property refused (strict definition)") {
        // Named exception (see header): plain zod objects strip
        // unknown keys today. Asserting the gap keeps it visible;
        // when the schemas become strictObject this fails and the
        // exception comes out.
        expect(parsed, testCase.operationKey).toBe(true);
        continue;
      }
      expect(parsed, `${testCase.operationKey} ${testCase.name}`).toBe(testCase.kind === "valid");
    }
    for (const entry of generatePermissionCases(definitions)) {
      expect(entry.expected).toBe(entry.persona === "exact-scope" ? "allow" : "deny");
    }
    expect(missingSecurityMetadata(definitions).some((e) => e.includes("missing hitl"))).toBe(
      true,
    );
  });

});

describe("options one-definition doors (#8031)", () => {
  it("defines options operations once with generated paths", () => {
    expect(OPTIONS_OPERATIONS.map((o) => `${o.method.toUpperCase()} ${o.path}`)).toEqual([
      "POST /api/v2/options/screens",
      "GET /api/v2/options/screens",
    ]);
    for (const op of OPTIONS_OPERATIONS) {
      expect(op.apiName).toBe(`api_${op.name}`);
      expect(op.mcpName).toBe(`mcp_${op.name}`);
      expect(op.name.startsWith("options_")).toBe(true);
    }
    expect(OPTIONS_MCP_TOOL_METADATA.map((t) => t.name)).toEqual(
      OPTIONS_OPERATIONS.map((o) => o.mcpName),
    );
  });

  it("catalogue is the definitions, OpenAPI carries every operation", () => {
    expect(optionsCatalogue().map((e) => `${e.method} ${e.path}`)).toEqual(
      OPTIONS_OPERATIONS.map((o) => `${o.method.toUpperCase()} ${o.path}`),
    );
    const doc = getPlatformOpenApiDocument() as { paths: Record<string, Record<string, unknown>> };
    for (const op of OPTIONS_OPERATIONS) {
      expect(doc.paths[op.path]?.[op.method], `${op.method} ${op.path}`).toBeDefined();
    }
  });

  it("unknown operation refuses by name, fail-closed", async () => {
    const res = await executeOptionsOperation(
      "nope" as never,
      new Request("https://example.test/api/v2/options/screens", { method: "POST" }),
      {} as never,
      undefined,
      { userLogin: "tester", principalKind: "session" },
    );
    expect(res.status).toBe(404);
    const body = (await res.json()) as { code?: string };
    expect(body.code).toBe("FAILURE_OPTIONS_OPERATION_UNKNOWN");
  });

  it("delegates execution to the existing engine handler seam", async () => {
    const seen: string[] = [];
    const res = await executeOptionsOperation(
      "screen_run",
      new Request("https://example.test/api/v2/options/screens", {
        method: "POST",
        body: JSON.stringify({ underlyingSymbols: ["AAPL"] }),
        headers: { "content-type": "application/json" },
      }),
      {} as never,
      undefined,
      { userLogin: "tester", principalKind: "session" },
      {
        executeLegacy: async (request, path) => {
          seen.push(path, request.headers.get("x-user-login") ?? "");
          return Response.json({ status: "matches_found", contracts: [] });
        },
      },
    );
    expect(res.status).toBe(200);
    expect(seen).toEqual(["/trading/options/screen", "tester"]);
  });

  it("standard capability structure complete for SupraRes slice", () => {
    for (const dir of ["core", "ports", "adapters", "doors", "seeds"]) {
      expect(existsSync(`src/supra/suprares/${dir}`), dir).toBe(true);
    }
    expect(existsSync("src/supra/suprares/index.ts")).toBe(true);
    for (const f of ["optionsNames.ts", "optionsSchemas.ts", "optionsRoutes.ts"]) {
      expect(existsSync(`src/supra/suprares/doors/${f}`), f).toBe(true);
    }
    // No new logic outside Supra folders: wiring files only register.
    for (const f of ["src/api/v2/routes/marketDataRoutes.ts", "src/mcps/v2/server.ts"]) {
      const src = readFileSync(f, "utf8");
      expect(src).toContain("optionsRoutes");
      expect(src).not.toContain("options_screen_run");
    }
  });
});
