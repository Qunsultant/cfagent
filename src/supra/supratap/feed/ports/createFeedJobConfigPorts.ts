/**
 * Issue #6799 — composition root for the feed-job config port. This is the
 * ONLY module that maps a Worker binding to a feed-job config
 * implementation: domain code imports this helper and the port types, never
 * a store client.
 *
 * Absence of the binding is a normal, non-error state:
 * `createFeedJobConfigAdapter` returns null and callers keep their fail
 * direction — the file defaults govern (same rule as the billing-policy
 * root, #2202).
 */
import {
  createD1FeedJobConfigDb,
  D1FeedJobConfigAdapter,
  ensureFeedJobConfigSchema,
  type FeedJobConfigDb,
} from "../adapters/d1FeedJobConfigAdapter";
import type { FeedJobConfigStore } from "./feedJobConfigPorts";

/** Build the feed-job config adapter from Worker env, or null if unbound. */
export function createFeedJobConfigAdapter(env: {
  AGENT_DB?: unknown;
}): D1FeedJobConfigAdapter | null {
  if (!env.AGENT_DB) return null;
  return new D1FeedJobConfigAdapter(
    createD1FeedJobConfigDb(env.AGENT_DB as D1Database),
  );
}

export { ensureFeedJobConfigSchema };
export type { FeedJobConfigDb, FeedJobConfigStore };
