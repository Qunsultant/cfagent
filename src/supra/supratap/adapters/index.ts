/**
 * SupraTap adapters (#8042) — provider adapter implementations
 * and composition roots: D1/inMemory provider-config/capture
 * adapters, build/create composition, broker/provider adapters
 * under brokers/ and providers/. Server-only; root barrel stays
 * client-safe.
 */
export * from "./d1EnrichmentAdapter";
export * from "./providers/wikipedia/indexHtmlFetcher";
export * from "./providers/nasdaq/nasdaqListings";
export * from "./buildDataProviderPorts";
export * from "./createProviderConfigPorts";
export * from "./createProviderCapturePorts";
export * from "./d1ProviderConfigAdapter";
export * from "./d1ProviderCaptureAdapter";
export * from "./inMemoryProviderConfigAdapter";
export * from "./inMemoryProviderCaptureAdapter";
export * from "./brokers/tastytrade/index";
export * from "./gatewayOperationHttpClient";

export const SUPRATAP_ADAPTERS = [
  "buildDataProviderPorts",
  "createProviderConfigPorts",
  "createProviderCapturePorts",
  "d1ProviderConfigAdapter",
  "d1ProviderCaptureAdapter",
  "inMemoryProviderConfigAdapter",
  "inMemoryProviderCaptureAdapter",
  "brokers/tastytrade",
  "gatewayOperationHttpClient",
] as const;
