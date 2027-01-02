/**
 * #7530 DO-exit — IV-history store surface: the port + types, the D1
 * adapter (production, AGENT_DB), and the in-memory adapter (tests).
 * No DO-SQLite adapter is re-exported; production composition is
 * src/supra/suprares/ports/createOptionsDiscoveryPorts.ts (fail-closed without
 * AGENT_DB).
 */
export * from "../../data/ivHistoryPorts";
export { D1IvHistoryStore, createD1IvHistoryDb } from "../../data/d1IvHistoryAdapter";
export { InMemoryIvHistoryStore } from "../../data/inMemoryIvHistoryAdapter";
