/**
 * SupraTap ports (#8042) — the one provider port home:
 * provider-config and provider-capture port contracts plus the
 * registered-builder seam. Server-only graph (D1 adapters via
 * ../adapters); the client-safe root barrel does not re-export
 * this file. Outside code converges on the SupraTap barrel;
 * legacy src/data paths are delegate-only re-exports.
 */
export * from "./providerConfigPorts";
export * from "./providerCapturePorts";
export * from "./dataProviderPortsProvider";

export const SUPRATAP_PORTS = [
  "providerConfigPorts",
  "providerCapturePorts",
  "dataProviderPortsProvider",
] as const;
