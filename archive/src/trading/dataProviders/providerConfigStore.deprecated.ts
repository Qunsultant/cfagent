/** @deprecated superseded-by: src/supra/supratap/ports/providerConfigPorts.ts — SupraTap slice A residency (#7665); zero callers both ways by import census; archived path-mirrored, never deleted. */
/**
 * #7530 DO-exit — provider-config store surface: port, types and
 * seeds (src/data/providerConfigPorts.ts) and the D1 adapter
 * (production, AGENT_DB). No DO-SQLite implementation is
 * re-exported; production wiring is
 * src/data/createProviderConfigPorts.ts (fail-closed without
 * AGENT_DB).
 */
export * from "../../data/providerConfigPorts";
export {
  D1ProviderConfigAdapter,
  createD1ProviderConfigDb,
} from "../../data/d1ProviderConfigAdapter";
