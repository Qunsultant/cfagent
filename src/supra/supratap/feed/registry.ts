/**
 * SupraTap feed registry (#7412) — the one SupraReg name → module binding
 * for the feed family (docs/supra/suprahub.md §4 Principle 6; SW-45).
 *
 * Code addresses a stable logical name; this record maps names to modules.
 * Moving a feed file changes exactly one entry here — zero consumer changes.
 *
 * Server-only entry (@supra/tap/registry): not re-exported by the
 * client-safe @supra/tap barrel. The feed.commands binding retired
 * with the feed-job commands (#7793): feed JOB operations are
 * generated SupraFlo definitions (src/supra/supraflo/operations.ts).
 *
 * This is the feed-family instance of the SupraReg module-binding line.
 * The platform-wide registry wiring (Qunsultant/cfagent#7187) is still open;
 * when it lands, these entries converge onto it — no second registry.
 */
import * as catalog from "./catalog/feedPipelineJobs";
import * as pipeline from "./pipeline/feedJobs";
import * as config from "./config/feedJobConfig";
import * as datasetStore from "./ports/feedDatasetPorts";

export const FEED_REGISTRY = {
  "feed.catalog": catalog,
  "feed.pipeline": pipeline,
  "feed.config": config,
  "feed.datasetStore": datasetStore,
} as const;

export type FeedRegistryName = keyof typeof FEED_REGISTRY;
