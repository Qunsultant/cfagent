/**
 * SupraTap feed registry (#7412) — the one SupraReg name → module binding
 * for the feed family (docs/supra/suprahub.md §4 Principle 6; SW-45).
 *
 * Code addresses a stable logical name; this record maps names to modules.
 * Moving a feed file changes exactly one entry here — zero consumer changes.
 *
 * Server-only entry (@supra/tap/registry): it binds the commands namespace,
 * whose door graph (meshDoors → thinkAdapter → @cloudflare/think) carries
 * the Workers-only `cloudflare:workers` specifier, so this registry is NOT
 * re-exported by the client-safe @supra/tap barrel — the browser build
 * reaches the barrel through the trading boundary and cannot contain that
 * graph (proven: `npm run build` fails with the registry in the barrel).
 * Server code imports the registry through @supra/tap/registry.
 *
 * This is the feed-family instance of the SupraReg module-binding line.
 * The platform-wide registry wiring (Qunsultant/cfagent#7187) is still open;
 * when it lands, these five entries converge onto it — no second registry.
 */
import * as catalog from "./catalog/feedPipelineJobs";
import * as pipeline from "./pipeline/feedJobs";
import * as config from "./config/feedJobConfig";
import * as datasetStore from "./ports/feedDatasetPorts";
import * as commands from "./commands/feedJobCommands";

export const FEED_REGISTRY = {
  "feed.catalog": catalog,
  "feed.pipeline": pipeline,
  "feed.config": config,
  "feed.datasetStore": datasetStore,
  "feed.commands": commands,
} as const;

export type FeedRegistryName = keyof typeof FEED_REGISTRY;
