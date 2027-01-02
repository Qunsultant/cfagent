/**
 * #7530 DO-exit — discovery setup-run store surface: the port + types, the D1
 * adapter (production, AGENT_DB), and the in-memory adapter (tests).
 * No DO-SQLite adapter is re-exported; production composition is
 * src/supra/suprares/ports/createOptionsDiscoveryPorts.ts (fail-closed without
 * AGENT_DB).
 */
export * from "../../data/discoverySetupPorts";
export { D1DiscoverySetupStore, createD1DiscoverySetupDb } from "../../data/d1DiscoverySetupAdapter";
export { InMemoryDiscoverySetupStore } from "../../data/inMemoryDiscoverySetupAdapter";
