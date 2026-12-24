/**
 * Persona selection (#7838/#7947): the header selector's one store.
 *
 * Personas and compositions come from the ONE registry
 * (nav-config.json personaCompositions via navConfig.ts); this
 * module only holds the caller's selected persona for this
 * session, in memory. Nothing is stored: persona has nothing to
 * do with storage, and a narrower view must never stick across
 * reloads and hide existing functionality (owner 2026-12-23).
 * Persona is a SETTINGS/view choice only (owner
 * correction 2026-12-23): it must never remove existing menus or
 * functionality by default, so the default is the full admin
 * composition and filtering happens only when the user explicitly
 * selects a narrower persona in the header/settings. Nav, sub-menus, Ctrl+K and the
 * direct-URL guard all filter through here — one definition,
 * consumed everywhere. Server doors enforce independently
 * (screenerPersona.ts); this filter is the view, not the gate.
 */
import { useEffect, useState } from "react";
import {
  PERSONA_COMPOSITIONS,
  compositionAvailabilityIds,
  type PersonaCompositionKey,
} from "./navConfig";

export type PersonaKey = PersonaCompositionKey;
export const PERSONA_KEYS = Object.keys(
  PERSONA_COMPOSITIONS,
) as PersonaKey[];
export const DEFAULT_PERSONA: PersonaKey = "admin";
export const PERSONA_FORBIDDEN_CODE = "PERSONA_SURFACE_FORBIDDEN";

const listeners = new Set<(persona: PersonaKey) => void>();
let currentPersona: PersonaKey = DEFAULT_PERSONA;

export function readPersona(): PersonaKey {
  return currentPersona;
}

export function writePersona(persona: PersonaKey): void {
  currentPersona = persona;
  for (const listener of listeners) listener(persona);
}

export function usePersona(): [PersonaKey, (persona: PersonaKey) => void] {
  const [persona, setPersona] = useState<PersonaKey>(readPersona);
  useEffect(() => {
    const listener = (next: PersonaKey) => setPersona(next);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return [persona, writePersona];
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
    message: `Surface "${subId ?? tab}" is not in the ${persona} persona composition. Switch persona in the header to view it.`,
  };
}
