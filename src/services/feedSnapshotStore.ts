/**
 * #7530 DO-exit — feed-snapshot store surface: the port + types, the D1
 * adapter (production, AGENT_DB), and the in-memory adapter (tests).
 * No DO-SQLite adapter is re-exported; production composition is
 * src/supra/suprares/ports/createOptionsDiscoveryPorts.ts (fail-closed without
 * AGENT_DB).
 */
export * from "@supra/tap/data/ports/feedSnapshotPorts";
export { D1FeedSnapshotStore, createD1FeedSnapshotDb  } from "@supra/tap/data/adapters/d1FeedSnapshotAdapter";
export { InMemoryFeedSnapshotStore  } from "@supra/tap/data/adapters/inMemoryFeedSnapshotAdapter";
