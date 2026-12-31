/**
 * Persona selection (#7838/#7947): the header selector's one store.
 *
 * Persona is a PROFILE driven by the caller's ROLES (owner
 * 2026-12-23, discussed at length): each role sees its menus/tabs
 * from its composition. The role profile is resolved server-side
 * (GET /api/platform/nav-availability -> platformContextStore:
 * platform-admin | tenant-admin | paid | non-paid) and mapped here
 * to a composition — platform-admin -> admin (full), tenant-admin
 * -> tenant, paid/non-paid -> consumer. It is not a free settings
 * toggle and nothing is stored. The header selector only previews
 * a narrower composition at or below the role ceiling, session
 * only; it can never widen beyond the caller's roles. Until the
 * role profile resolves, the full composition shows (view only;
 * server gateway enforce) so existing menus never vanish for an
 * admin whose profile is still loading. Nav, sub-menus, Ctrl+K and the
 * direct-URL guard all filter through here — one definition,
 * consumed everywhere. Server gateway enforce independently
 * (screenerPersona.ts); this filter is the view, not the gate.
 */
import {
  getCachedPlatformContext,
  usePlatformContext,
  type PlatformContextResponse,
} from "./platformContextStore";
import {
  PERSONA_COMPOSITIONS,
  compositionAvailabilityIds,
  type PersonaCompositionKey,
} from "./navConfig";

export type PersonaKey = PersonaCompositionKey;
export const PERSONA_KEYS = Object.keys(PERSONA_COMPOSITIONS) as PersonaKey[];
export const DEFAULT_PERSONA: PersonaKey = "admin";
export const PERSONA_FORBIDDEN_CODE = "PERSONA_SURFACE_FORBIDDEN";

/** Role profile (server-resolved) -> composition ceiling. */
export function personaForRoleProfile(
  rolePersona: PlatformContextResponse["persona"] | null | undefined,
): PersonaKey {
  switch (rolePersona) {
    case "platform-admin":
      return "admin";
    case "tenant-admin":
      return "tenant";
    case "paid":
    case "non-paid":
      return "consumer";
    default:
      return DEFAULT_PERSONA;
  }
}

const PERSONA_RANK: Record<PersonaKey, number> = {
  consumer: 0,
  tenant: 1,
  platform: 2,
  admin: 3,
};

/** Effective persona: exactly sign-in role. No selector/preview, nothing stored. */
export function effectivePersona(
  rolePersona: PlatformContextResponse["persona"] | null | undefined,
): PersonaKey {
  return personaForRoleProfile(rolePersona);
}

export function readPersona(): PersonaKey {
  return effectivePersona(getCachedPlatformContext()?.persona);
}

export function usePersona(): [PersonaKey, (persona: PersonaKey) => void] {
  const context = usePlatformContext();
  return [effectivePersona(context?.persona), () => {}];
}

/** Availability ids (top + parent:sub) the persona may see. */
export function personaAvailabilitySet(persona: PersonaKey): Set<string> {
  return new Set(compositionAvailabilityIds(persona));
}

/**
 * May this persona see one availability id? Exact composition
 * membership; a sub id also passes when its parent is present and
 * the sub is not separately governed... no: compositions carry
 * sub granularity, so exact membership only, except a top id
 * passes when any of its subs is in the composition.
 */
export function personaAllows(persona: PersonaKey, availabilityId: string): boolean {
  const set = personaAvailabilitySet(persona);
  if (set.has(availabilityId)) return true;
  if (!availabilityId.includes(":")) {
    for (const id of set) if (id.startsWith(`${availabilityId}:`)) return true;
  }
  return false;
}

/**
 * Direct-URL guard: resolve tab+view to an availability id and
 * check the composition. Unknown tabs pass (the missing-content
 * notice owns them); known tabs outside the persona are refused
 * with the coded error, never silently redirected.
 */
export function personaUrlRefusal(
  persona: PersonaKey,
  tab: string,
  view: string | null,
): { code: string; message: string } | null {
  const set = personaAvailabilitySet(persona);
  const knownTop = PERSONA_KEYS.some((p) => personaAllows(p, tab));
  if (!knownTop) return null;
  const subId = view ? `${tab}:${view}` : null;
  const allowed =
    (subId !== null && set.has(subId)) ||
    (subId === null && personaAllows(persona, tab)) ||
    // A view the composition does not govern separately follows
    // its parent tab.
    (subId !== null &&
      !PERSONA_KEYS.some((p) => personaAvailabilitySet(p).has(subId)) &&
      personaAllows(persona, tab));
  if (allowed) return null;
  return {
    code: PERSONA_FORBIDDEN_CODE,
    message: `Surface "${subId ?? tab}" is not in the ${persona} persona composition. Your sign-in role does not include this surface.`,
  };
}

/** The caller's role ceiling composition (selector upper bound). */
export function usePersonaCeiling(): PersonaKey {
  const context = usePlatformContext();
  return personaForRoleProfile(context?.persona);
}

export function personaAtOrBelowCeiling(persona: PersonaKey, ceiling: PersonaKey): boolean {
  return PERSONA_RANK[persona] <= PERSONA_RANK[ceiling];
}
