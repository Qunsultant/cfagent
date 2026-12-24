/**
 * Header persona selector (#7838): consumer / tenant / platform /
 * admin, session-only, default admin (full composition; persona is a settings/view choice, never removes menus by default). One store (persona.ts);
 * nav, sub-menus, Ctrl+K and the URL guard filter from it.
 */
import { Select } from "./ui";
import { PERSONA_KEYS, usePersona, type PersonaKey } from "../persona";

const LABELS: Record<string, string> = {
  consumer: "Consumer",
  tenant: "Tenant",
  platform: "Platform",
  admin: "Admin",
};

export function PersonaSelector() {
  const [persona, setPersona] = usePersona();
  return (
    <Select
      size="sm"
      aria-label="Persona"
      title="Persona — view a subset of the platform"
      className="persona-selector top-nav-control"
      value={persona}
      onChange={(e) => setPersona(e.target.value as PersonaKey)}
    >
      {PERSONA_KEYS.map((key) => (
        <option key={key} value={key}>
          {LABELS[key] ?? key}
        </option>
      ))}
    </Select>
  );
}
