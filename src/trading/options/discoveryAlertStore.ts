/**
 * #7530 DO-exit — discovery alert store surface: the port + types, the D1
 * adapter (production, AGENT_DB), and the in-memory adapter (tests).
 * No DO-SQLite adapter is re-exported; production composition is
 * src/supra/suprares/ports/createOptionsDiscoveryPorts.ts (fail-closed without
 * AGENT_DB).
 */
export * from "../../data/discoveryAlertPorts";
export { D1DiscoveryAlertStore, createD1DiscoveryAlertDb } from "../../data/d1DiscoveryAlertAdapter";
export { InMemoryDiscoveryAlertStore } from "../../data/inMemoryDiscoveryAlertAdapter";
