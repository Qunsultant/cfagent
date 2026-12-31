// @deprecated superseded-by: tests/supra/supraexp/component/persona-composition.generated.contract.small.i2.test.ts (#9075)
// @vitest-environment node
/**
 * #7838 persona selector: compositions filter nav/Ctrl+K, direct
 * URL outside the persona refuses coded, server gateway guard fails
 * closed. Counts derived from the registry.
 */
import { describe, expect, it } from "vitest";
import {
  DEFAULT_PERSONA,
  effectivePersona,
  personaForRoleProfile,
  PERSONA_FORBIDDEN_CODE,
  personaAllows,
  personaUrlRefusal,
} from "../src/client/persona";
import { compositionAvailabilityIds } from "../src/client/navConfig";
import { CTRL_K_NAV_INDEX } from "../src/client/ctrlKIndex.generated";
import {
  minimumPersonaForSurface,
  personaGatewayRefusal,
} from "../src/supra/suprares/gateway/screenerPersona";

describe("persona selector (#7838)", () => {
  it("default admin full composition; compositions nest", () => {
    expect(DEFAULT_PERSONA).toBe("admin");
    const consumer = new Set(compositionAvailabilityIds("consumer"));
    const admin = new Set(compositionAvailabilityIds("admin"));
    for (const id of consumer) expect(admin.has(id), id).toBe(true);
    expect(consumer.size).toBeLessThan(admin.size);
  });

  it("persona is role-profile driven: each role its menus/tabs", () => {
    expect(personaForRoleProfile("platform-admin")).toBe("admin");
    expect(personaForRoleProfile("tenant-admin")).toBe("tenant");
    expect(personaForRoleProfile("paid")).toBe("consumer");
    expect(personaForRoleProfile("non-paid")).toBe("consumer");
    // Preview narrows below the role ceiling, never widens above it.
    expect(effectivePersona("platform-admin", "consumer")).toBe("consumer");
    expect(effectivePersona("paid", "admin")).toBe("consumer");
    expect(effectivePersona("tenant-admin", "admin")).toBe("tenant");
    expect(effectivePersona(null, null)).toBe("admin");
  });

  it("consumer sees research/execution, not schedules/admin", () => {
    expect(personaAllows("consumer", "stock-screener-v2")).toBe(true);
    expect(personaAllows("consumer", "stock-hub:research")).toBe(true);
    expect(personaAllows("consumer", "schedules")).toBe(false);
    expect(personaAllows("consumer", "platform-admin")).toBe(false);
    expect(personaAllows("admin", "platform-admin")).toBe(true);
  });

  it("Ctrl+K persona filter is a strict subset for consumer", () => {
    const visible = CTRL_K_NAV_INDEX.filter((e) => e.personas.includes("consumer"));
    expect(visible.length).toBeGreaterThan(0);
    expect(visible.length).toBeLessThan(CTRL_K_NAV_INDEX.length);
  });

  it("direct URL outside persona refuses coded; inside passes; unknown passes", () => {
    const refusal = personaUrlRefusal("consumer", "schedules", null);
    expect(refusal?.code).toBe(PERSONA_FORBIDDEN_CODE);
    expect(personaUrlRefusal("consumer", "stock-hub", "research")).toBeNull();
    expect(personaUrlRefusal("admin", "schedules", null)).toBeNull();
    expect(personaUrlRefusal("consumer", "no-such-tab", null)).toBeNull();
  });

  it("server gateway guard: minimum derived, fail closed unknown", () => {
    expect(minimumPersonaForSurface("stock-screener-v2")).toBe("consumer");
    expect(personaGatewayRefusal("op", "platform-admin", "consumer")?.code).toBe(
      "SCREENER_AUDIENCE_FORBIDDEN",
    );
    expect(personaGatewayRefusal("op", "stock-screener-v2", "consumer")).toBeNull();
    expect(personaGatewayRefusal("op", "no-such-surface", "admin")?.code).toBe(
      "SCREENER_AUDIENCE_FORBIDDEN",
    );
    expect(personaGatewayRefusal("op", "stock-screener-v2", null)?.code).toBe(
      "SCREENER_AUDIENCE_FORBIDDEN",
    );
  });
});
