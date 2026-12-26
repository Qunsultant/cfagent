/**
 * #7827 item 6 / #7829 — capability registry bindings: SupraReg,
 * the one registry, aggregates each capability's own registry
 * entry through its barrel (never a deep import, never a second
 * literal copy). A binding names the capability, its barrel
 * alias/module, and the surfaces it serves; this table registers
 * no handler and dispatches nothing.
 */
import { SUPRALIN_REGISTRY_ENTRY } from "@supra/lin";
import { SUPRASEC_REGISTRY_ENTRY } from "@supra/sec";
import { SUPRASET_REGISTRY_ENTRY } from "@supra/set";
import { SUPRAPUB_REGISTRY_ENTRY, SUPRAVIA_REGISTRY_ENTRY } from "@supra/via";

export interface CapabilityBinding {
  name: string;
  alias: string;
  module: string;
  surfaces: readonly ("api" | "mcp" | "generated-section")[];
}

export {
  SUPRALIN_REGISTRY_ENTRY,
  SUPRASEC_REGISTRY_ENTRY,
  SUPRAPUB_REGISTRY_ENTRY,
  SUPRASET_REGISTRY_ENTRY,
  SUPRAVIA_REGISTRY_ENTRY,
};

export const CAPABILITY_BINDINGS: readonly CapabilityBinding[] = [
  SUPRASEC_REGISTRY_ENTRY,
  SUPRASET_REGISTRY_ENTRY,
  SUPRAVIA_REGISTRY_ENTRY,
  SUPRALIN_REGISTRY_ENTRY,
  SUPRAPUB_REGISTRY_ENTRY,
];

export function capabilityBinding(name: string): CapabilityBinding | null {
  return CAPABILITY_BINDINGS.find((binding) => binding.name === name) ?? null;
}
