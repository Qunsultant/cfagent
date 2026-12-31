/**
 * #7530 DO-exit — scan-run store surface: the port + types, the D1
 * adapter (production, AGENT_DB), and the in-memory adapter (tests).
 * No DO-SQLite adapter is re-exported; production composition is
 * src/supra/suprares/ports/createOptionsDiscoveryPorts.ts (fail-closed without
 * AGENT_DB).
 */
export * from "../../data/scanRunPorts";
export { D1ScanRunStore, createD1ScanRunDb } from "../../data/d1ScanRunAdapter";
export { InMemoryScanRunStore } from "../../data/inMemoryScanRunAdapter";
