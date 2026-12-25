// @vitest-environment node
/**
 * Generated mirrored contract (#8578 slice 1): cases generated
 * from the one definition registry (SCREENER_DOOR_DEFINITIONS) — every door
 * carries schema/permission/named service and an immutable
 * operationId; projections derive from the definition.
 */
import { describe, expect, it } from "vitest";
import { SCREENER_DOOR_DEFINITIONS } from "../../../../src/supra/suprares/doors/screenerRoutes";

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
