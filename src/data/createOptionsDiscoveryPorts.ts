/**
 * Issue #2337 (#1976 step 2) — composition root for the
 * options/discovery store family. This is the ONLY module that
 * maps a host's storage handles to the family's production
 * implementations: domain code imports this helper and the port
 * types, never a store client.
 *
 * The family's hosts (OrchestratorAgent and everything it
 * feeds) hold two handles over the same Durable Object SQLite
 * database: the sql executor (ctx.storage.sql-shaped) and —
 * when the host passes it — the transaction-capable storage
 * object (ctx.storage). The adapters' withTransaction wraps
 * (ADR D-C) engage through the registered transaction runner
 * (transactionRunnerProvider.ts; src/server.ts registers the
 * aspect-backed runner once) — this module and the adapters
 * import the aspect's TYPES only, because the options family
 * is reachable from the client bundle through the trading
 * barrel and the aspect (node:async_hooks) is server-only
 * (the step-1 registry lesson, #2303). Hosts that pass only
 * the sql handle get the identical adapters with sequential
 * application, exactly the legacy behaviour.
 *
 * IV HISTORY (cutover executed, R-2 on #2337): the env-aware
 * build (buildOptionsDiscoveryPorts) selects the D1 adapter
 * whenever AGENT_DB is bound; IV_HISTORY_D1_ENABLED ===
 * "false" is the rollback lever that forces the DO adapter
 * even when bound, and with no AGENT_DB binding the DO
 * adapter is used regardless (tests/dev without a D1
 * binding). The sync root always composes the DO adapter.
 * The owner ruling recorded on the issue accepts the
 * consequence: production D1 starts EMPTY — a warming-up
 * restart, no backfill — and the DO-side series collected
 * per instance are abandoned (a scoped exception to the
 * 2026-10-13 365-day retention decision, this store only).
 * Cold reads report the honest warming-up state
 * (observations 0, warmingUp true, latest null); nothing
 * falls back to the abandoned DO data.
 *
 * SCAN RUNS (cutover executed, #6926, migration 0099): the
 * same env-aware build selects the D1 adapter for scanRuns
 * whenever AGENT_DB is bound. There is NO rollback flag: D1
 * is the system of record for the run ledger (user ruling
 * 2026-11-30), so the DO adapter is used only when the
 * binding is absent (tests/dev without D1). The D1 table
 * starts EMPTY — no backfill, no copy of the DO rows — and
 * old DO rows stay where they are, unread by the ledger.
 *
 * DISCOVERY RUNS (cutover executed, #6926, migration 0100):
 * the same env-aware build selects the D1 adapter for
 * discoveryRuns whenever AGENT_DB is bound, same rule, no
 * rollback flag. The D1 table starts EMPTY, same discipline.
 * This is the cutover that clears the live Discovery-runs
 * Refresh crash: the list route built the DO adapter from
 * `ctx.ensureTables?.()`, and an undefined handle threw
 * "Cannot read properties of undefined (reading 'exec')".
 * The D1 store needs no DO sql handle at all.
 *
 * STRATEGY PROFILES (#7402 S3, migration 0008): the same
 * env-aware build selects the D1 adapter for strategyProfiles
 * whenever AGENT_DB is bound, same rule, no rollback flag. The
 * D1 table starts EMPTY, same discipline as the three cutovers
 * above: no data migration, ever (ADR 0044) — live DO profiles
 * do not carry over; new profiles write straight to D1. The
 * D1 table gains the `broker` provenance column (migration
 * 0007) so rows serve only their broker's tenant.
 *
 * This module imports the transaction aspect (node:async_hooks)
 * through the adapters — it is SERVER-ONLY. Client-reachable
 * modules must import the port TYPES from the capability barrel
 * (type-only, erased at compile time), never this root.
 */
import { BusinessError } from "../outcomes/outcomeAspects";
import type { DoTransactionStorage } from "../aspects/transactionAspect";
import {
  createD1IvHistoryDb,
  D1IvHistoryStore,
} from "./d1IvHistoryAdapter";
import {
  createD1DiscoveryRunDb,
  D1DiscoveryRunStore,
} from "./d1DiscoveryRunAdapter";
import {
  createD1ScanRunDb,
  D1ScanRunStore,
} from "./d1ScanRunAdapter";
import {
  createD1StrategyProfileDb,
  D1StrategyProfileStore,
  type StrategyProfileStore,
} from "@supra/res";
import { SqlDiscoveryAlertStore } from "./doSqliteDiscoveryAlertAdapter";
import { SqlDiscoveryRunStore } from "./doSqliteDiscoveryRunAdapter";
import { SqlDiscoverySetupStore } from "./doSqliteDiscoverySetupAdapter";
import { SqlFeedSnapshotStore } from "./doSqliteFeedSnapshotAdapter.deprecated";
import { SqlScanRunStore } from "./doSqliteScanRunAdapter";
import { SqlStrategyProfileStore } from "./doSqliteStrategyProfileAdapter";
import { createD1FeedSnapshotDb, D1FeedSnapshotStore } from "./d1FeedSnapshotAdapter";
import { createD1DiscoverySetupDb, D1DiscoverySetupStore } from "./d1DiscoverySetupAdapter";
import { createD1DiscoveryAlertDb, D1DiscoveryAlertStore } from "./d1DiscoveryAlertAdapter";
import type { DiscoveryAlertStore } from "./discoveryAlertPorts";
import type { DiscoveryRunStore } from "./discoveryRunPorts";
import type { DiscoverySetupStore } from "./discoverySetupPorts";
import type { FeedSnapshotStore } from "./feedSnapshotPorts";
import type { IvHistoryStore } from "./ivHistoryPorts";
import type { ScanRunStore, ScanSqlExecutor } from "./scanRunPorts";

export interface OptionsDiscoveryPorts {
  scanRuns: ScanRunStore;
  discoveryRuns: DiscoveryRunStore;
  discoverySetupRuns: DiscoverySetupStore;
  discoveryAlerts: DiscoveryAlertStore;
  ivHistory: IvHistoryStore;
  strategyProfiles: StrategyProfileStore;
  feedSnapshots: FeedSnapshotStore;
}

const unavailableIvHistoryStore: IvHistoryStore = {
  async record() {
    throw new BusinessError("FAILURE_SETTINGS_STORE_UNAVAILABLE", { reason: "IV history requires the D1 AGENT_DB binding (#7893)" });
  },
  async get() {
    throw new BusinessError("FAILURE_SETTINGS_STORE_UNAVAILABLE", { reason: "IV history requires the D1 AGENT_DB binding (#7893)" });
  },
  async listSeries() {
    throw new BusinessError("FAILURE_SETTINGS_STORE_UNAVAILABLE", { reason: "IV history requires the D1 AGENT_DB binding (#7893)" });
  },
  async coverage() {
    throw new BusinessError("FAILURE_SETTINGS_STORE_UNAVAILABLE", { reason: "IV history requires the D1 AGENT_DB binding (#7893)" });
  },
  async listSymbols() {
    throw new BusinessError("FAILURE_SETTINGS_STORE_UNAVAILABLE", { reason: "IV history requires the D1 AGENT_DB binding (#7893)" });
  },
};

export interface OptionsDiscoveryPortInputs {
  /** The DO sql executor (ctx.storage.sql-shaped). Every
   *  family adapter executes through this handle; the family's
   *  executor interfaces are all the same structural shape.
   *  Optional: Worker-side callers have no DO handle (the Worker
   *  router holds none) — the D1 stores need none, and the DO
   *  fallback keeps the legacy behaviour (a method call on an
   *  absent handle throws, as before). */
  sql?: ScanSqlExecutor;
  /** The transaction-capable storage object (ctx.storage) and the process registered the transaction runner (src/server.ts; see transactionRunnerProvider.ts).
   *  When present, the adapters' multi-statement units run
   *  through withTransaction; when absent they apply
   *  sequentially (legacy behaviour). Typed as the workers
   *  DurableObjectStorage (what hosts actually hold) or the
   *  aspect's structural shape; the root coerces at the seam. */
  storage?: DoTransactionStorage | DurableObjectStorage;
}

/**
 * Compose the family's ports over a host's DO storage. IV
 * history is the DO adapter here unconditionally — see the
 * module header: the env-aware build below is where the D1
 * cutover applies.
 */
export function createOptionsDiscoveryPorts(
  inputs: OptionsDiscoveryPortInputs,
): OptionsDiscoveryPorts {
  // #7893: the sync DO composition root is retired. Every family
  // is D1-only via buildOptionsDiscoveryPorts; composing here
  // yields fail-closed stores so no caller can write DO by
  // reaching for the old root.
  void inputs;
  return {
    scanRuns: unavailableStore("scanRuns"),
    discoveryRuns: unavailableStore("discoveryRuns"),
    discoverySetupRuns: unavailableStore("discoverySetupRuns"),
    discoveryAlerts: unavailableStore("discoveryAlerts"),
    ivHistory: unavailableIvHistoryStore,
    strategyProfiles: unavailableStore("strategyProfiles"),
    feedSnapshots: unavailableStore("feedSnapshots"),
  };
}

/**
 * Issue #7402 (S3): the focused seam for the production profile
 * store — D1 whenever AGENT_DB is bound, the DO adapter otherwise.
 * The legacy profile handlers and the internal readers (NLQ, scan,
 * unified service) build their profile store through this helper
 * instead of the family root, so the profile home is decided in
 * exactly one place. `sql` may be absent (Worker-side callers have
 * no DO handle) — the D1 store needs none; the DO fallback keeps
 * the legacy behaviour (a method call on an absent handle throws,
 * as before).
 */
export function buildStrategyProfileStore(
  env: { AGENT_DB?: unknown },
  inputs: { sql?: ScanSqlExecutor; storage?: DoTransactionStorage | DurableObjectStorage },
): StrategyProfileStore {
  if (env.AGENT_DB) {
    const db = createD1StrategyProfileDb(env.AGENT_DB as D1Database);
    return new D1StrategyProfileStore(db);
  }
  // #7893: no DO fallback — fail closed at use.
  void inputs;
  return unavailableStore<StrategyProfileStore>("strategyProfiles");
}

/**
 * The env-aware build: IV history, scan runs, discovery runs, and
 * strategy profiles resolve through D1 whenever AGENT_DB is bound.
 * Without AGENT_DB, IV history fails closed rather than using a
 * retired DO adapter.
 */
/**
 * #7217 fail-closed-at-use store: construction/wiring succeeds (the
 * unavailableIvHistoryStore precedent above), every method throws the
 * named unbound error. Throwing at build time broke every caller that
 * composes ports for one store (e.g. strategyProfiles) or wires a
 * service it may never run, in envs without AGENT_DB.
 */
function unavailableStore<T>(name: string): T {
  return new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === "then" || typeof prop === "symbol") return undefined;
        return async () => {
          throw new Error(
            `AGENT_DB is not bound: ${name} requires D1 and has no DO fallback`,
          );
        };
      },
    },
  ) as T;
}

export async function buildOptionsDiscoveryPorts(
  env: { AGENT_DB?: unknown },
  inputs: OptionsDiscoveryPortInputs,
): Promise<OptionsDiscoveryPorts> {
  if (!env.AGENT_DB) {
    return {
      scanRuns: unavailableStore("scanRuns"),
      discoveryRuns: unavailableStore("discoveryRuns"),
      discoverySetupRuns: unavailableStore("discoverySetupRuns"),
      discoveryAlerts: unavailableStore("discoveryAlerts"),
      ivHistory: unavailableIvHistoryStore,
      // Profiles compose through CLO's suprares home (#7496 S3):
      // buildStrategyProfileStore owns the unbound behaviour there.
      strategyProfiles: buildStrategyProfileStore(env, inputs),
      feedSnapshots: unavailableStore("feedSnapshots"),
    };
  }
  const ports = createOptionsDiscoveryPorts(inputs);
  if (env.AGENT_DB) {
    const db = createD1IvHistoryDb(env.AGENT_DB as D1Database);
    ports.ivHistory = new D1IvHistoryStore(db);
  }
  if (env.AGENT_DB) {
    const db = createD1ScanRunDb(env.AGENT_DB as D1Database);
    ports.scanRuns = new D1ScanRunStore(db);
    const discoveryDb = createD1DiscoveryRunDb(env.AGENT_DB as D1Database);
    ports.discoveryRuns = new D1DiscoveryRunStore(discoveryDb);
    ports.strategyProfiles = buildStrategyProfileStore(env, inputs);
    const feedDb = createD1FeedSnapshotDb(env.AGENT_DB as D1Database);
    ports.feedSnapshots = new D1FeedSnapshotStore(feedDb) as unknown as FeedSnapshotStore;
    ports.discoverySetupRuns = new D1DiscoverySetupStore(createD1DiscoverySetupDb(env.AGENT_DB as D1Database));
    ports.discoveryAlerts = new D1DiscoveryAlertStore(createD1DiscoveryAlertDb(env.AGENT_DB as D1Database));
  }
  return ports;
}
