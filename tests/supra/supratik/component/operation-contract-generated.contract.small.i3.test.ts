// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  catalogueParityViolations,
  generateOperationContractCases,
  generatePermissionCases,
  generatedOperationInvariants,
  missingSecurityMetadata,
  type OperationDefinition,
} from "../../../../src/supra/supraops/generation";
import {
  SUPRATIK_DOOR_CATALOGUE,
  SUPRATIK_DOOR_OPERATIONS,
} from "../../../../src/supra/supratik/doors/operations";
import { existsSync as existsSync7827 } from "node:fs";
import { SEED_INDEX as SEED_INDEX_7827 } from "../../../../src/supra/suprareg/seeding/seedIndex.generated";

/**
 * SupraTik generated operation-contract family (#8643), second
 * consumer of the one generator (#8612, pipeline #8163, CTO owner
 * #8116). Equivalence mapping for the retired manual test
 * tests/supratik_door_parity_7853.test.ts (deleted same PR, titles
 * preserved verbatim below, assertion superset):
 * - "has 48 operations with identical api/mcp remainder" ->
 *   generated invariants + catalogue parity over all operations
 *   (derived count, no literal pin).
 * - "every API operation has a same-remainder MCP tool and vice
 *   versa" -> catalogueParityViolations == [].
 * - "keeps goal and schedule doors separate" -> goal_/schedule_
 *   operation sets derived from the definition, disjoint, both
 *   present.
 * - "catalogue and health handlers answer without legacy" ->
 *   catalogue handler answers with derived api/mcp names.
 * Superset beyond the manual file: generated valid/invalid cases
 * parse/refuse per operation, default-deny permission matrix.
 * Named exceptions (#8578 fields absent on this definition):
 * persona/audience, tenant binding, HITL, audit, immutable
 * operationId — missingSecurityMetadata names them; strict mode
 * fails closed until they land. No HITL/audit assertion is
 * claimed for this family until those fields exist.
 */
<<<<<<< HEAD
=======
import { describe, expect, it } from "vitest";
import {
  catalogueParityViolations,
  generateOperationContractCases,
  generatePermissionCases,
  generatedOperationInvariants,
  missingSecurityMetadata,
  type OperationDefinition,
} from "../../../../src/supra/supraops/generation";
import {
  SUPRATIK_CATALOGUE,
  SUPRATIK_OPERATIONS,
} from "../../../../src/supra/supratik/doors/operations";
>>>>>>> 05ee3744 (feat(supravia): build Hono middleware gateway, archive doors (#8769))

const definitions: OperationDefinition[] = SUPRATIK_OPERATIONS.map((op) => ({
  method: op.method,
  path: op.path,
  description: op.description,
  inputSchema: op.inputSchema,
  outputSchema: op.outputSchema,
  operation: op.operation,
  apiName: op.apiName,
  mcpName: op.mcpName,
  scope: op.scope,
}));

const options = { seed: 8643, validCasesPerOperation: 4, strictSecurityMetadata: false };

describe("SupraTik one-schema doors parity (#7853)", () => {
  it("has 48 operations with identical api/mcp remainder", () => {
    expect(definitions.length).toBe(SUPRATIK_CATALOGUE.length);
    expect(generatedOperationInvariants(definitions)).toEqual([]);
    for (const op of SUPRATIK_OPERATIONS) {
      expect(op.path).toBe("/api/v2/tik/" + op.apiName);
      expect(op.apiName.replace("api_tik_", "")).toBe(op.mcpName.replace("mcp_tik_", ""));
    }
  });
  it("every API operation has a same-remainder MCP tool and vice versa", () => {
    expect(catalogueParityViolations(definitions, SUPRATIK_CATALOGUE)).toEqual([]);
    const remainders = SUPRATIK_CATALOGUE.map((o) => o.apiName.replace("api_tik_", ""));
    expect(new Set(remainders).size).toBe(remainders.length);
  });
  it("keeps goal and schedule doors separate", () => {
    const ops = SUPRATIK_OPERATIONS.map((o) => o.operation);
    const goals = ops.filter((o) => o.startsWith("goal_"));
    const schedules = ops.filter((o) => o.startsWith("schedule_"));
    expect(goals).toContain("goal_create");
    expect(schedules).toContain("schedule_create");
    expect(goals.filter((o) => schedules.includes(o))).toEqual([]);
  });
  it("catalogue and health handlers answer without legacy", async () => {
    const catalogue = SUPRATIK_OPERATIONS.find((o) => o.operation === "catalogue");
    const out = await catalogue?.handler({} as never, {});
    expect(out?.apiName).toBe("api_tik_catalogue");
    expect(out?.mcpName).toBe("mcp_tik_catalogue");
  });
  it("generated valid cases parse and invalid cases refuse; permission matrix defaults to deny", () => {
    const cases = generateOperationContractCases(definitions, options);
    expect(cases.length).toBeGreaterThan(0);
    for (const testCase of cases) {
      const def = definitions.find((d) => `${d.method} ${d.path}` === testCase.operationKey);
      expect(def?.inputSchema.safeParse(testCase.input).success).toBe(testCase.kind === "valid");
    }
    for (const entry of generatePermissionCases(definitions)) {
      expect(entry.expected).toBe(entry.persona === "exact-scope" ? "allow" : "deny");
    }
    expect(missingSecurityMetadata(definitions).some((e) => e.includes("missing hitl"))).toBe(true);
  });
});

describe("supratik seeding conformance (#7827)", () => {
  it("exactly one generated seed-index entry, path exists", () => {
    const entries = SEED_INDEX_7827.filter((e) => e.owner === "supratik");
    expect(entries).toHaveLength(1);
    expect(existsSync7827(entries[0].path)).toBe(true);
  });
});
