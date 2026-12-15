/**
 * SupraTap feed public surface (#7412) — the barrel, only importable entry
 * for the client-safe feed surface. Consumers import via the @supra/tap
 * alias; no deep imports (SW-45).
 *
 * One home: src/supra/supratap/feed/ — catalog/, pipeline/, config/,
 * ports/ + adapters/, commands/. The REST handler
 * (src/server/routes/handlers/dataProviders.ts) stays where it is: it serves
 * every pipeline family's provider views, not feed alone, so it is an
 * outside consumer importing feed through this barrel, not feed code.
 *
 * Runtime boundary: this barrel is client-safe — the browser build (vite)
 * reaches it through the trading boundary (screenerPipeline →
 * dataProviders/lifecycle), so it exports only modules whose transitive
 * graph resolves in a browser. The two server-only entries are NOT
 * re-exported here and have their own aliases: the MCP commands
 * (@supra/tap/commands) pull the orchestrator door graph
 * (meshDoors → trading-agent → thinkAdapter → @cloudflare/think), whose
 * `cloudflare:workers` import has no browser resolver — re-exporting them
 * here broke `npm run build` (proven: build fails with the commands or the
 * registry in this barrel, passes without both). The registry
 * (@supra/tap/registry) binds the commands namespace, so it is server-only
 * too. Server code imports commands/registry through those aliases; the
 * barrel stays the one surface every other consumer uses.
 */
export * from "./catalog/feedJobCodes";
export * from "./catalog/feedPipelineJobs";
export * from "../seeds/index";
export * from "./config/feedJobConfig";
export * from "./config/feedJobResidency";
export * from "./config/feedJobTimeouts";
export * from "./pipeline/feedDispatchShape";
export * from "./pipeline/feedJobOutcomes";
export * from "./pipeline/feedJobs";
export * from "./pipeline/feedPlatformContext";
export * from "./pipeline/feedOptionsChainSource";
export * from "./pipeline/feedProviderWiring";
export * from "./pipeline/feedRunSettledObserverWiring";
export * from "./ports/createFeedDatasetPorts";
export * from "./ports/createFeedJobConfigPorts";
export * from "./ports/feedDatasetPorts";
export * from "./ports/feedJobConfigPorts";
export * from "./adapters/d1FeedDatasetAdapter";
export * from "./adapters/d1FeedJobConfigAdapter";
export * from "./adapters/inMemoryFeedDatasetAdapter";
// Disambiguation: these names are defined in the canonical module and
// re-exported by another moved module; the explicit export wins over the
// star exports so the barrel exposes exactly one binding each (#7412).
export { FEED_JOB_CODES, type FeedJobCode } from "./catalog/feedJobCodes";
export { ensureFeedJobConfigSchema } from "./adapters/d1FeedJobConfigAdapter";
