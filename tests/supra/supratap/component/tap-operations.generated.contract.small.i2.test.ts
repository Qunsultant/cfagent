/**
 * Generated mirrored contract (#8621): cases generated from the one
 * SUPRATAP_DOOR_OPERATIONS definitions (#7800) — uniform fields and
 * generated doors manifest parity.
 */
import { describe, expect, it } from "vitest";
import { SUPRATAP_DOOR_OPERATIONS } from "../../../../src/supra/supratap/doors/indexListDoors";
import { GENERATED_OPERATION_DOORS } from "../../../../src/supra/suprareg/operations.generated";

describe("tap operations generated contract (#7800/#8621)", () => {
  it.each(SUPRATAP_DOOR_OPERATIONS.map((op) => [op.operation, op] as const))(
    "%s carries uniform fields and a generated door",
    (_name, op) => {
      expect(op.capability).toBeTruthy();
      expect(op.slug).toBeTruthy();
      expect(op.source).toContain("SUPRATAP_DOOR_OPERATIONS");
      const door = GENERATED_OPERATION_DOORS.find((d) => d.api.name === op.apiName);
      expect(door?.mcp.name).toBe(op.mcpName);
      expect(door?.api.path).toBe(op.path);
    },
  );
});
