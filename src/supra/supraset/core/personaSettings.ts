/**
 * Persona surface compositions as a SupraSet settings family
 * (issue #7838, owner SupraExp; family contract:
 * core/settingsContract.ts, docs/supra/supraset.md).
 *
 * Each persona's composition is the ordered list of availability
 * ids (surface ids, `surface:view` for sub-surfaces) that persona
 * may see. The recorded defaults live in ONE home —
 * `personaCompositions` in SupraExp's navigation registry
 * (src/supra/supraexp/config/nav-config.json), read here through
 * the @supra/exp barrel. This module derives the stored-setting
 * defaults from that registry; it never carries a second literal
 * copy of a composition, so a registry edit moves the defaults
 * with no edit here.
 *
 * Scope note: compositions are platform-global configuration.
 * Stored values currently scope per-caller via the existing
 * settings door (the door keys stored settings by caller), so a
 * write today changes only that caller's stored copy. The
 * scope/write-gate extension that makes a stored composition
 * govern platform-wide is Slice 3 enforcement; until then the
 * recorded defaults govern.
 */
import { navConfigData } from "@supra/exp";

/** Issue #7838 — the four personas, in composition order. */
export const PERSONA_IDS = ["consumer", "tenant", "platform", "admin"] as const;
export type PersonaId = (typeof PERSONA_IDS)[number];

/**
 * Issue #7838 — every `persona.*` key, in one list. The single
 * source for which settings exist: the settings reader, the door's
 * validation, and any panel enumerate these keys — never a second
 * list.
 */
export const PERSONA_SETTING_KEYS: ReadonlyArray<string> = PERSONA_IDS.map(
  (persona) => `persona.${persona}.surfaces`,
);

/**
 * Issue #7838 — the recorded default compositions, derived from
 * the navigation registry's `personaCompositions` (the one home).
 * Copies, so a caller mutating a returned list cannot rewrite the
 * registry's arrays.
 */
export const DEFAULT_PERSONA_COMPOSITIONS: Record<PersonaId, string[]> =
  Object.fromEntries(
    PERSONA_IDS.map((persona) => [
      persona,
      [...navConfigData.personaCompositions[persona]],
    ]),
  ) as Record<PersonaId, string[]>;

/**
 * Issue #7838 — the defaults as stored-setting strings
 * (JSON-stringified surface-id arrays), for the settings door +
 * panels: a key with no stored value renders this. Derived from
 * {@link DEFAULT_PERSONA_COMPOSITIONS} — never a second literal.
 */
export const PERSONA_SETTING_DEFAULTS: Record<string, string> =
  Object.fromEntries(
    PERSONA_IDS.map((persona) => [
      `persona.${persona}.surfaces`,
      JSON.stringify(DEFAULT_PERSONA_COMPOSITIONS[persona]),
    ]),
  );

/**
 * Issue #7838 — every surface id a composition may name: the union
 * of the default compositions' ids. A stored or written id outside
 * this set is unknown and refused by name.
 */
export const KNOWN_PERSONA_SURFACE_IDS: ReadonlySet<string> = new Set(
  PERSONA_IDS.flatMap((persona) => DEFAULT_PERSONA_COMPOSITIONS[persona]),
);

/** Parse one stored composition; null when it is not a string array. */
function parseComposition(value: string): string[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  if (!parsed.every((entry) => typeof entry === "string")) return null;
  return parsed;
}

/**
 * Issue #7838 — read the effective composition per persona from
 * any per-caller settings reader (the D1 settings store behind
 * the door). A missing key, or a stored value that is not valid
 * JSON for a string array, falls back to that persona's recorded
 * default composition — a corrupt stored value never blanks a
 * persona's surfaces. Returned lists are copies.
 */
export function readPersonaSettings(
  read: (key: string) => string | null,
): Record<PersonaId, string[]> {
  return Object.fromEntries(
    PERSONA_IDS.map((persona) => {
      const stored = read(`persona.${persona}.surfaces`);
      const parsed = stored === null ? null : parseComposition(stored);
      return [persona, parsed ?? [...DEFAULT_PERSONA_COMPOSITIONS[persona]]];
    }),
  ) as Record<PersonaId, string[]>;
}

/**
 * Issue #7838 — validate one settings write by name, for the
 * settings door (and any other writer). Returns an error message
 * or null when the value is acceptable. Refused by name, never
 * repaired: unknown key, empty value, non-JSON value, a JSON
 * value that is not an array of strings, and any surface id
 * outside the known union.
 */
export function validatePersonaSetting(key: string, value: string): string | null {
  if (!PERSONA_SETTING_KEYS.includes(key)) return `unknown persona setting: ${key}`;
  const v = String(value).trim();
  if (v === "") return `${key} must not be empty`;
  let parsed: unknown;
  try {
    parsed = JSON.parse(v);
  } catch {
    return `${key} must be a JSON array of surface ids`;
  }
  if (!Array.isArray(parsed) || !parsed.every((entry) => typeof entry === "string")) {
    return `${key} must be a JSON array of surface ids`;
  }
  for (const id of parsed) {
    if (!KNOWN_PERSONA_SURFACE_IDS.has(id)) {
      return `${key} contains unknown surface id: ${id}`;
    }
  }
  return null;
}
