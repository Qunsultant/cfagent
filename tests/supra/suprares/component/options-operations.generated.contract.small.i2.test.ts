/**
 * Generated mirrored contract (#8621): cases generated from the one
 * OPTIONS_OPERATIONS definitions (#7800) — every definition carries
 * uniform fields and appears in the generated doors manifest.
 */
import { describe, expect, it } from "vitest";
import { OPTIONS_OPERATIONS } from "../../../../src/supra/suprares/doors/optionsRoutes";
import { GENERATED_OPERATION_DOORS } from "../../../../src/supra/suprareg/operations.generated";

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
