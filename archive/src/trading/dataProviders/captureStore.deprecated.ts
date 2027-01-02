/** @deprecated superseded-by: src/supra/supratap/ports/providerCapturePorts.ts — SupraTap slice A residency (#7665); zero callers both ways by import census; archived path-mirrored, never deleted. */
/**
 * #7530 DO-exit — provider capture store surface: port + types and
 * shared mechanics (src/data/providerCapturePorts.ts) and the D1
 * adapter (production, AGENT_DB). No DO-SQLite implementation is
 * re-exported; production wiring is
 * src/data/createProviderCapturePorts.ts (fail-closed without
 * AGENT_DB).
 */
export * from "../../data/providerCapturePorts";
export {
  D1ProviderCaptureAdapter,
  createD1ProviderCaptureDb,
} from "../../data/d1ProviderCaptureAdapter";
