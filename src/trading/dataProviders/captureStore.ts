/**
 * #7530 DO-exit — provider capture store surface: port + types and
 * shared mechanics (src/supra/supratap/ports/providerCapturePorts.ts) and the D1
 * adapter (production, AGENT_DB). No DO-SQLite implementation is
 * re-exported; production wiring is
 * src/supra/supratap/adapters/createProviderCapturePorts.ts (fail-closed without
 * AGENT_DB).
 */
export * from "@supra/tap/data/ports/providerCapturePorts";
export {
  D1ProviderCaptureAdapter,
  createD1ProviderCaptureDb } from "@supra/tap/data/adapters/d1ProviderCaptureAdapter";
