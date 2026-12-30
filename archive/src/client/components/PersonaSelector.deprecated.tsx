// @deprecated superseded-by: src/client/persona.ts (role-derived, no selector) (#9075)
/**
 * Header persona profile (#7838): persona is driven by the
 * caller's roles (platform-admin -> admin full, tenant-admin ->
 * tenant, paid/non-paid -> consumer); the selector only previews
 * a narrower composition at/below the role ceiling, session only,
 * nothing stored. One store (persona.ts);
 * nav, sub-menus, Ctrl+K and the URL guard filter from it.
 */
import { Select } from "./ui";
import {
  PERSONA_KEYS,
  personaAtOrBelowCeiling,
  usePersona,
  usePersonaCeiling,
  type PersonaKey,
} from "../persona";

const LABELS: Record<string, string> = {
  consumer: "Consumer",
  tenant: "Tenant",
  platform: "Platform",
  admin: "Admin",
};

export function PersonaSelector() {
  const [persona, setPersona] = usePersona();
  const ceiling = usePersonaCeiling();
  return (
    <Select
      size="sm"
      aria-label="Persona"
      title="Persona profile — driven by your roles; preview a narrower view"
      className="persona-selector top-nav-control"
      value={persona}
      onChange={(e) => setPersona(e.target.value as PersonaKey)}
    >
      {PERSONA_KEYS.filter((key) => personaAtOrBelowCeiling(key, ceiling)).map((key) => (
        <option key={key} value={key}>
          {LABELS[key] ?? key}
        </option>
      ))}
    </Select>
  );
}
