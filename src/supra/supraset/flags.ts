/**
 * SupraSet feature-flag composition surface (#7665 slice 1).
 * Flag vocabulary, adapters and the one factory are exported here
 * rather than only on the @supra/set barrel: the barrel is the
 * server surface (doors, research config), and client-reachable
 * code (src/config/featureFlags.ts via the client graph) must not
 * pull that graph into the browser bundle (#8328). Pure vocabulary
 * for browser code stays on @supra/set/client.
 */
export * from "./ports/featureFlagPorts";
export * from "./adapters/cfFlagshipAdapter";
export * from "./adapters/envFeatureFlagAdapter";
export * from "./adapters/inMemoryFeatureFlagAdapter";
export * from "./core/featureDefaults";
export * from "./core/createFeatureFlagPort";
