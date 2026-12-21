/**
 * SupraTap adapters (#8042) — provider adapter implementations
 * and composition roots: D1/inMemory provider-config/capture
 * adapters, build/create composition, per-provider adapters
 * under providers/. Server-only; root barrel stays client-safe.
 * doSqlite deprecated adapters remain CDO DO-exit partition.
 */
export * from "./buildDataProviderPorts";
export * from "./createProviderConfigPorts";
export * from "./createProviderCapturePorts";
export * from "./d1ProviderConfigAdapter";
export * from "./d1ProviderCaptureAdapter";
export * from "./inMemoryProviderConfigAdapter";
export * from "./inMemoryProviderCaptureAdapter";
export * from "./providers/tastytrade/index";

export const SUPRATAP_ADAPTERS = [
  "buildDataProviderPorts",
  "createProviderConfigPorts",
  "createProviderCapturePorts",
  "d1ProviderConfigAdapter",
  "d1ProviderCaptureAdapter",
  "inMemoryProviderConfigAdapter",
  "inMemoryProviderCaptureAdapter",
  "providers/tastytrade",
] as const;
