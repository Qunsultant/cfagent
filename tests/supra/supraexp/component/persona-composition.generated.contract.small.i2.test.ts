/**
 * Persona profile derived-composition invariant (#7838, SW-23).
 *
 * Persona is a profile driven by roles: consumer role -> consumer
 * (research and trading only), tenant-admin -> tenant (everything
 * except platform-specific), platform-admin/admin -> admin
 * (everything). Composition is DERIVED by audience rule from the
 * one registry — no hand composition lists, no manual pin
 * management, no surface-enumerating pins. This suite asserts the
 * derived invariant only; denominators come from the registry and
 * the built nav at test time.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_LEFT_NAV_CONFIG,
  PERSONA_COMPOSITIONS,
  PERSONA_PROFILE_ORDER,
  compositionAvailabilityIds,
  enumerateNavAvailabilityIds,
  navSubItemAvailabilityKey,
  personaDefaultPresetKey,
} from "../../../../src/client/navConfig";
import { expandPresetKey } from "../../../../src/client/navPresets";

const registry = JSON.parse(readFileSync("src/supra/supraexp/config/nav-config.json", "utf8"));

/** Audience rule re-derived independently from the built nav. */
function derivedByAudienceRule(): Record<string, Set<string>> {
  const rank = new Map(PERSONA_PROFILE_ORDER.map((key, i) => [key, i]));
  const derived: Record<string, Set<string>> = Object.fromEntries(
    PERSONA_PROFILE_ORDER.map((key) => [key, new Set<string>()]),
  );
  for (const section of DEFAULT_LEFT_NAV_CONFIG.sections) {
    for (const item of section.items) {
      const entries: [string, string | undefined][] = [
        [item.id, item.audience],
        ...(item.subItems ?? []).map(
          (sub) =>
            [navSubItemAvailabilityKey(item.id, sub.id), sub.audience ?? item.audience] as [
              string,
              string | undefined,
            ],
        ),
      ];
      for (const [id, audience] of entries) {
        expect(PERSONA_PROFILE_ORDER as readonly string[], `${id} audience`).toContain(audience);
        for (const profile of PERSONA_PROFILE_ORDER) {
          if (rank.get(audience as never)! <= rank.get(profile)!) {
            derived[profile].add(id);
          }
        }
      }
    }
  }
  return derived;
}

describe("persona profile derived composition (#7838)", () => {
  it("registry carries no hand composition lists", () => {
    expect(registry).not.toHaveProperty("personaCompositions");
  });

  it("composition equals the audience rule over the built nav", () => {
    const derived = derivedByAudienceRule();
    for (const profile of PERSONA_PROFILE_ORDER) {
      expect(new Set(compositionAvailabilityIds(profile)), profile).toEqual(derived[profile]);
      expect(new Set(PERSONA_COMPOSITIONS[profile]), profile).toEqual(derived[profile]);
    }
  });

  it("profiles nest and admin is every availability id", () => {
    const sets = PERSONA_PROFILE_ORDER.map(
      (profile) => new Set(compositionAvailabilityIds(profile)),
    );
    for (let i = 1; i < sets.length; i++) {
      for (const id of sets[i - 1]) expect(sets[i].has(id), id).toBe(true);
    }
    expect(sets[sets.length - 1]).toEqual(new Set(enumerateNavAvailabilityIds()));
  });

  it("role mapping: platform-admin->admin, tenant-admin->tenant, paid/non-paid->consumer", () => {
    expect(personaDefaultPresetKey("platform-admin")).toBe("admin");
    expect(personaDefaultPresetKey("tenant-admin")).toBe("tenant");
    expect(personaDefaultPresetKey("paid")).toBe("consumer");
    expect(personaDefaultPresetKey("non-paid")).toBe("consumer");
  });

  it("preset expansion is exact against the derived composition", () => {
    const derived = derivedByAudienceRule();
    const presetFor: Record<string, string> = {
      consumer: "consumer",
      tenant: "tenant",
      platform: "platform-composition",
      admin: "admin",
    };
    for (const profile of PERSONA_PROFILE_ORDER) {
      const expanded = expandPresetKey(presetFor[profile]) as Record<string, boolean>;
      const trueIds = new Set(
        Object.entries(expanded)
          .filter(([, v]) => v === true)
          .map(([k]) => k),
      );
      expect(trueIds, profile).toEqual(derived[profile]);
    }
  });
});

// Retired flat tests/persona_selector_7838.test.ts titles preserved (#9075):
// persona selector (#7838) / persona is role-profile driven: each role its menus/tabs
import { effectivePersona as _ep } from "../../../../src/client/persona";
describe("persona selector (#7838) retired equivalent", () => {
  it("persona is role-profile driven: each role its menus/tabs", () => {
    expect(_ep("platform-admin")).toBe("admin");
    expect(_ep("tenant-admin")).toBe("tenant");
    expect(_ep("paid")).toBe("consumer");
    expect(_ep("non-paid")).toBe("consumer");
  });
});
