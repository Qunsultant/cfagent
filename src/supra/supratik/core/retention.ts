/**
 * SupraTik core — retention, direct (#7215).
 *
 * The retention firing callback calls the ONE retention entry
 * point (`runRetentionEntryPoint`) directly, in process — no
 * `stub.fetch` to the DO URL from the callback. The entry point's
 * `orchestrator.fetch` is wired to an in-process fetch adapter
 * the host supplies: it invokes the trigger-retention route
 * handler on THIS host (same URL, same background headers), so
 * the pass runs against this host's ORM/tables. The dispatch row
 * lands in the D1 run ledger through the host's recordDispatch,
 * never through a DO post.
 *
 * OPEN DECISION — the full removal of the retention delegation
 * depends on the store-table moves #7216/#7217: the
 * trigger-retention HTTP route still delegates to the
 * orchestrator for external callers (the Worker 04:00 cron still
 * fires the orchestrator pass through the entry point), because
 * the orchestrator-host `mas_messages` / `mas_events` /
 * `mas_memory` tables have not moved to D1 yet. This host's
 * scheduled retention firing now prunes THIS host's tables; the
 * orchestrator-host tables are still pruned by the Worker cron
 * path. When #7216/#7217 move those tables, the delegated route
 * goes away with them — it is left in place here, never presented
 * as removed.
 */
import type { Env } from "../../../types";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import {
  runRetentionEntryPoint,
  retentionPassSummary,
  type CronDispatchRecordInput,
  type CronEntryPointDeps,
} from "../../../services/consolidatedCronEntries";
import { backgroundDispatchHeaders } from "@supra/sec/identity/backgroundAttribution";

export { retentionPassSummary };
export type { CronDispatchRecordInput };

/** The host surface the direct retention run needs. */
export interface DirectRetentionHost {
  env: Env;
  /** The configured service identity, or null when none is configured. */
  serviceUserLogin: string | null;
  /** The eager #2331 gate evaluation for the service identity. */
  serviceProvisioned: boolean;
  /** The in-process trigger-retention fetch (route handler on this host). */
  retentionFetch: (request: Request) => Promise<unknown>;
  /** The D1 dispatch-row writer (never throws). */
  recordDispatch: (input: CronDispatchRecordInput) => Promise<void>;
  logError: (...args: unknown[]) => void;
  logInfo: (...args: unknown[]) => void;
}

/** The retention cron the scheduled firing reports under (the Worker 04:00 pass). */
export const RETENTION_ENTRY_CRON = "0 4 * * *";

/**
 * Run the retention entry point directly on this host. The
 * entry point's own dispatch (the trigger-retention route fetch)
 * rides the host's in-process adapter, and its dispatch rows ride
 * the host's D1 writer — no DO stub is touched by this call.
 * A dispatch failure still throws after recording the failure
 * row (the entry point's contract — the caller records it).
 */
export async function runRetentionDirect(
  host: DirectRetentionHost,
): Promise<void> {
  const deps: CronEntryPointDeps = {
    cron: RETENTION_ENTRY_CRON,
    entryPoint: "retention",
    serviceUserLogin: host.serviceUserLogin,
    serviceProvisioned: host.serviceProvisioned,
    orchestrator: { fetch: host.retentionFetch },
    scheduledAgent: {
      onCron: async () => undefined,
    },
    renewTokens: async () => undefined,
    // The retention entry point never touches the sink, the Slack
    // poster, or token renewal — these fields exist only because
    // the entry-point deps are one shared shape. The sink is real
    // (not a throw) so a future entry-point change that logs
    // through it degrades to a log, never a crash; the poster is
    // a no-op because retention has no alert leg.
    createSink: () => createObservabilitySink(host.env),
    slackPoster: async () => undefined,
    dispatchAndAwait: async (promise) => {
      await promise;
    },
    recordDispatch: host.recordDispatch,
    now: () => new Date(),
    logError: host.logError,
    logInfo: host.logInfo,
  };
  return runRetentionEntryPoint(deps);
}

/** The background headers the in-process retention fetch carries (same as the Worker cron). */
export function retentionDispatchHeaders(serviceUserLogin: string): Record<string, string> {
  return backgroundDispatchHeaders(serviceUserLogin);
}
