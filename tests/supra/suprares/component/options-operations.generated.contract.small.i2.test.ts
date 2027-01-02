import { describe, expect, it } from "vitest";
import { OPTIONS_OPERATIONS } from "../../../../src/supra/suprares/doors/optionsRoutes";
import { GENERATED_OPERATION_DOORS } from "../../../../src/supra/suprareg/operations.generated";
import { SCREENER_DOOR_DEFINITIONS } from "../../../../src/supra/suprares/doors/screenerRoutes";
import { existsSync as existsSync7827 } from "node:fs";
import { SEED_INDEX as SEED_INDEX_7827 } from "../../../../src/supra/suprareg/seeding/seedIndex.generated";

/**
 * Generated mirrored contract (#8621): cases generated from the one
 * OPTIONS_OPERATIONS definitions (#7800) — every definition carries
 * uniform fields and appears in the generated doors manifest.
 */

describe("options operations generated contract (#7800/#8621)", () => {
  it.each(OPTIONS_OPERATIONS.map((op) => [op.operation, op] as const))(
    "%s carries uniform fields and a generated door",
    (_name, op) => {
      expect(op.capability).toBeTruthy();
      expect(op.slug).toBeTruthy();
      expect(op.apiName).toBeTruthy();
      expect(op.mcpName).toBeTruthy();
      expect(op.source).toContain("OPTIONS_OPERATIONS");
      const door = GENERATED_OPERATION_DOORS.find((d) => d.api.name === op.apiName);
      expect(door?.mcp.name).toBe(op.mcpName);
      expect(door?.api.path).toBe(op.path);
    },
  );
});

/**
 * Generated mirrored contract (#8578 slice 1): cases generated
 * from the one definition registry (SCREENER_DOOR_DEFINITIONS) — every door
 * carries schema/permission/named service and an immutable
 * operationId; projections derive from the definition.
 */

describe("SupraRes screener definitions one definition (#8578)", () => {
  it("every door is a frozen one definition with derived projections", () => {
    expect(SCREENER_DOOR_DEFINITIONS.length).toBeGreaterThan(0);
    for (const door of SCREENER_DOOR_DEFINITIONS) {
      expect(door.operationId).toBe(door.apiName);
      expect(Object.isFrozen(door)).toBe(true);
      expect(Object.isFrozen(door.schema)).toBe(true);
      expect(Object.isFrozen(door.permission)).toBe(true);
      expect(Object.isFrozen(door.service)).toBe(true);
      expect(door.service.name).toContain(".");
      expect(door.handler).toBe(door.service.execute);
      expect(door.hitl).toBe(door.permission.hitl);
      expect(door.inputSchema).toBeTruthy();
      expect(door.scope).toBe(
        "scope" in door.permission && door.permission.scope === "mcp:read" ? "read" : "write",
      );
    }
    expect(new Set(SCREENER_DOOR_DEFINITIONS.map((d) => d.operationId)).size).toBe(
      SCREENER_DOOR_DEFINITIONS.length,
    );
  });
});

describe("suprares seeding conformance (#7827)", () => {
  it("exactly one generated seed-index entry, path exists", () => {
    const entries = SEED_INDEX_7827.filter((e) => e.owner === "suprares");
    expect(entries).toHaveLength(1);
    expect(existsSync7827(entries[0].path)).toBe(true);
  });
});

// @generated from operation definitions (#8769) — DO NOT EDIT by hand; regenerate from definitions.

import { OPTIONS_COPILOT_DOORS } from "../../../../src/supra/suprares/doors/optionsCopilotMcpTools";

describe("suprares gateway definitions (#8769)", () => {
  it("every operation is one defineOperation definition with api/mcp names", () => {
    expect(OPTIONS_COPILOT_DOORS.length).toBeGreaterThan(0);
    for (const op of OPTIONS_COPILOT_DOORS) {
      expect(op.apiName.length).toBeGreaterThan(0);
      expect(op.mcpName.length).toBeGreaterThan(0);
      expect(op.permission).toBeDefined();
      expect(op.service.name.length).toBeGreaterThan(0);
    }
  });
});

describe("SupraRes consumes provider ports from the SupraTap barrel (#7665 slice A)", () => {
  it("exposes buildDataProviderPorts through @supra/tap", async () => {
    const tap = await import("@supra/tap");
    expect(typeof tap.buildDataProviderPorts).toBe("function");
  });
});
