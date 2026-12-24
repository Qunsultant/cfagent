/**
 * Issue #6926 — the D1 implementation of the discovery-run port:
 * Drizzle over `mas_discovery_runs` (migration 0100).
 *
 * CUTOVER (issue #6926): this adapter IS the production
 * discovery-run store whenever AGENT_DB is bound — the composition
 * root (`buildOptionsDiscoveryPorts`) selects it, and the DO
 * adapter remains only for hosts with no D1 binding (tests,
 * local). The table starts EMPTY: there is no backfill, no copy
 * of the DO rows — new discovery runs write here natively, and
 * old DO rows stay where they are, unread by the Discovery panel
 * or the run ledger. This is the same cutover shape as the
 * scan-run cutover (d1ScanRunAdapter.ts, migration 0099).
 *
 * This is the store that clears the live Discovery-runs Refresh
 * crash: the discovery-runs list route
 * (handleOptionsDiscoveryRunsList) built the DO adapter from
 * `ctx.ensureTables?.()`, and when that handle was undefined the
 * list threw "Cannot read properties of undefined (reading
 * 'exec')". The D1 store needs no DO sql handle at all.
 *
 * Semantics identical to the DO adapter (the port's contract):
 *  - save() inserts the row (summary + run JSON) and prunes
 *    retention by the run's own clock, then the row cap — the
 *    same pair as the DO adapter. The pair applies sequentially:
 *    D1 has no DO transaction runner, so this is the bare-sql-handle
 *    legacy behaviour, not a transaction unit.
 *  - list() is newest-first (createdAt descending, id descending
 *    on ties) with the #103 visibility rule applied in SQL
 *    (unscoped rows always visible; a scoped row only to its
 *    login); the broker filter happens after parsing, over the
 *    bounded visible window, exactly like the DO adapter.
 *  - get() is the same read + visibility discipline as the DO
 *    adapter: an invisible row reads as absent, another broker's
 *    run reads as absent.
 *  - prune() deletes by age, then beyond the row cap, and reports
 *    how many rows were deleted.
 *  - ids mint through the one leaf minter (`newRunId`, #5175),
 *    the same default the DO adapter uses — an injected idFactory
 *    still wins (tests pin deterministic ids).
 */
import { count, desc, eq, isNull, lt, notInArray, or } from "drizzle-orm";
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";

import { discoveryRuns } from "./drizzleSchema";
import { newRunId } from "../services/executionTreeIds";
import {
  DISCOVERY_RUN_MAX_ROWS,
  DISCOVERY_RUN_RETENTION_DAYS,
  discoveryRunRetentionCutoff,
  discoveryRunVisibleToCaller,
  normalizeDiscoveryRunBroker,
  summarizeDiscoveryRun,
  type DiscoveryRunBroker,
  type DiscoveryRunInput,
  type DiscoveryRunStore,
  type DiscoveryRunStoreOptions,
  type DiscoveryRunSummary,
  type StoredDiscoveryRun,
} from "./discoveryRunPorts";

/** Drizzle D1 database object carrying the discovery-run schema. */
export type DiscoveryRunDb = DrizzleD1Database<{
  discoveryRuns: typeof discoveryRuns;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1DiscoveryRunDb(d1: D1Database): DiscoveryRunDb {
  return createDrizzleD1Db(d1, { schema: { discoveryRuns } });
}

/** Idempotent schema-ensure: applies pending migrations, if any.
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by drizzle-kit migrate (drizzle.config.ts) (D1 DDL runs pre-deploy only). Do not call from new code.
 */
export async function ensureDiscoveryRunSchema(db: DiscoveryRunDb): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

type DiscoveryRow = typeof discoveryRuns.$inferSelect;

/**
 * The #103 visibility rule as a D1 WHERE clause, mirroring the
 * DO list template (`user_login IS NULL OR user_login = ?`): an
 * unscoped caller (no userLogin) sees only unscoped rows, because
 * `user_login = NULL` never matches.
 */
function visibilityWhere(userLogin?: string) {
  return userLogin === undefined
    ? isNull(discoveryRuns.userLogin)
    : or(isNull(discoveryRuns.userLogin), eq(discoveryRuns.userLogin, userLogin));
}

function rowToSummary(row: DiscoveryRow): DiscoveryRunSummary {
  return JSON.parse(row.summaryJson) as DiscoveryRunSummary;
}

function rowToStored(row: DiscoveryRow): StoredDiscoveryRun {
  const summary = rowToSummary(row);
  const body = JSON.parse(row.runJson) as Pick<
    StoredDiscoveryRun,
    "requests" | "outcomes" | "constraintSets"
  >;
  return {
    ...summary,
    requests: body.requests,
    ...(body.constraintSets !== undefined ? { constraintSets: body.constraintSets } : {}),
    outcomes: body.outcomes,
  };
}

/** The D1 implementation of the discovery-run port. */
export class D1DiscoveryRunStore implements DiscoveryRunStore {
  private ensured: Promise<void> | null = null;
  private readonly idFactory: () => string;
  private readonly retentionDays: number;
  private readonly maxRows: number;

  constructor(
    private readonly db: DiscoveryRunDb,
    options: DiscoveryRunStoreOptions = {},
  ) {
    this.idFactory = options.idFactory ?? newRunId;
    this.retentionDays = options.retentionDays ?? DISCOVERY_RUN_RETENTION_DAYS;
    this.maxRows = options.maxRows ?? DISCOVERY_RUN_MAX_ROWS;
  }

  private ensure(): Promise<void> {
    if (!this.ensured) {
      this.ensured = ensureDiscoveryRunSchema(this.db).then(() => undefined);
    }
    return this.ensured;
  }

  private async count(): Promise<number> {
    const [row] = await this.db.select({ value: count() }).from(discoveryRuns);
    return Number(row?.value ?? 0);
  }

  private async readRow(id: string): Promise<DiscoveryRow | null> {
    const rows = await this.db
      .select()
      .from(discoveryRuns)
      .where(eq(discoveryRuns.id, id))
      .limit(1);
    return rows.length ? rows[0] : null;
  }

  async save(input: DiscoveryRunInput): Promise<StoredDiscoveryRun> {
    await this.ensure();
    const id = this.idFactory();
    const summary = summarizeDiscoveryRun(input, id);
    const run: StoredDiscoveryRun = {
      ...summary,
      requests: input.requests,
      ...(input.constraintSets !== undefined ? { constraintSets: input.constraintSets } : {}),
      outcomes: input.outcomes,
    };
    await this.db.insert(discoveryRuns).values({
      id,
      createdAt: input.createdAt,
      status: input.status,
      userLogin: summary.userLogin ?? null,
      summaryJson: JSON.stringify(summary),
      runJson: JSON.stringify({
        requests: input.requests,
        ...(input.constraintSets !== undefined ? { constraintSets: input.constraintSets } : {}),
        outcomes: input.outcomes,
      }),
    });
    // Retention is enforced on the write path, relative to the run's
    // own timestamp: a run saved with an old createdAt (backfill,
    // replay) prunes against its own clock, not the wall clock.
    await this.prune(new Date(input.createdAt));
    return run;
  }

  async list(
    options: { limit?: number; offset?: number; userLogin?: string; broker?: DiscoveryRunBroker } = {},
  ): Promise<DiscoveryRunSummary[]> {
    await this.ensure();
    const limit = options.limit ?? 25;
    const offset = options.offset ?? 0;
    if (!options.broker) {
      const rows = await this.db
        .select()
        .from(discoveryRuns)
        .where(visibilityWhere(options.userLogin))
        .orderBy(desc(discoveryRuns.createdAt), desc(discoveryRuns.id))
        .limit(limit)
        .offset(offset);
      return rows.map(rowToSummary);
    }
    // Issue #3388: provenance lives inside summary_json, so the broker filter
    // happens after parsing. The table is capped at DISCOVERY_RUN_MAX_ROWS, so
    // reading the (bounded) visible window and slicing here keeps pagination
    // honest instead of returning short pages from a filtered LIMIT.
    const rows = await this.db
      .select()
      .from(discoveryRuns)
      .where(visibilityWhere(options.userLogin))
      .orderBy(desc(discoveryRuns.createdAt), desc(discoveryRuns.id))
      .limit(this.maxRows)
      .offset(0);
    return rows
      .map(rowToSummary)
      .filter((summary) => normalizeDiscoveryRunBroker(summary.broker) === options.broker)
      .slice(offset, offset + limit);
  }

  async get(
    id: string,
    options: { userLogin?: string; broker?: DiscoveryRunBroker } = {},
  ): Promise<StoredDiscoveryRun | null> {
    await this.ensure();
    const row = await this.readRow(id);
    if (!row) return null;
    const stored = rowToStored(row);
    // The summary is the scoping authority (it is what summarizeDiscoveryRun()
    // stamped); an invisible run reads as absent.
    if (!discoveryRunVisibleToCaller(stored, options.userLogin)) return null;
    // Issue #3388: another broker's run reads exactly like a missing one.
    if (options.broker && normalizeDiscoveryRunBroker(stored.broker) !== options.broker) return null;
    return stored;
  }

  async prune(now: Date): Promise<number> {
    await this.ensure();
    const before = await this.count();
    await this.db
      .delete(discoveryRuns)
      .where(lt(discoveryRuns.createdAt, discoveryRunRetentionCutoff(now, this.retentionDays)));
    // Cap: keep the newest maxRows rows (createdAt desc, id desc),
    // delete everything else.
    const keep = this.db
      .select({ id: discoveryRuns.id })
      .from(discoveryRuns)
      .orderBy(desc(discoveryRuns.createdAt), desc(discoveryRuns.id))
      .limit(this.maxRows);
    await this.db.delete(discoveryRuns).where(notInArray(discoveryRuns.id, keep));
    return before - (await this.count());
  }
}
