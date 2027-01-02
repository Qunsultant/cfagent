/**
 * #7530 DO-exit — discovery-run store surface: the port + types, the D1
 * adapter (production, AGENT_DB), and the in-memory adapter (tests).
 * No DO-SQLite adapter is re-exported; production composition is
 * src/supra/suprares/ports/createOptionsDiscoveryPorts.ts (fail-closed without
 * AGENT_DB).
 */
export * from "../../data/discoveryRunPorts";
export { D1DiscoveryRunStore, createD1DiscoveryRunDb } from "../../data/d1DiscoveryRunAdapter";
export { InMemoryDiscoveryRunStore } from "../../data/inMemoryDiscoveryRunAdapter";
