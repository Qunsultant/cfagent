// superseded-by: src/supra/suprareg/core/capabilityBindings.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * #7827 item 6 / #7829 — capability registry bindings live in
 * SupraReg, the one registry (formerly literal REGISTRY_ENTRY
 * constants scattered in per-capability gatewayCatalogue.ts files,
 * archived path-mirrored zero-caller). A binding names the
 * capability, its barrel alias/module, and the surfaces it serves;
 * the gateway themselves are explicit method+path operations owned
 * by each capability (gateway/operations.ts), and MCP tool
 * definitions are generated from those operations — this table
 * registers no handler and dispatches nothing.
 */
export interface CapabilityBinding {
  name: string;
  alias: string;
  module: string;
  surfaces: readonly ("api" | "mcp")[];
}

export const SUPRASEC_REGISTRY_ENTRY = {
  name: "suprasec",
  alias: "@supra/sec",
  module: "src/supra/suprasec/index.ts",
  surfaces: ["api", "mcp"],
} as const satisfies CapabilityBinding;

export const SUPRASET_REGISTRY_ENTRY = {
  name: "supraset",
  alias: "@supra/set",
  module: "src/supra/supraset/index.ts",
  surfaces: ["api", "mcp"],
} as const satisfies CapabilityBinding;

export const SUPRAVIA_REGISTRY_ENTRY = {
  name: "supravia",
  alias: "@supra/via",
  module: "src/supra/supravia/index.ts",
  surfaces: ["api", "mcp"],
} as const satisfies CapabilityBinding;

export const SUPRALIN_REGISTRY_ENTRY = {
  name: "supralin",
  alias: "@supra/lin",
  module: "src/supra/supralin/index.ts",
  surfaces: ["api", "mcp"],
} as const satisfies CapabilityBinding;

/** SupraPub binding (#7579 slice 2): operations live with the capability. */
export const SUPRAPUB_REGISTRY_ENTRY = {
  name: "suprapub",
  alias: "@supra/pub",
  module: "src/supra/suprapub/index.ts",
  surfaces: ["api", "mcp"],
} as const satisfies CapabilityBinding;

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
