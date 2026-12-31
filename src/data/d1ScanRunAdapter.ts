/**
 * Issue #6926 — the D1 implementation of the scan-run port:
 * Drizzle over `mas_opportunity_scans` (migration 0099).
 *
 * CUTOVER (issue #6926): this adapter IS the production
 * scan-run store whenever AGENT_DB is bound — the composition
 * root (`buildOptionsDiscoveryPorts`) selects it, and the DO
 * adapter remains only for hosts with no D1 binding (tests,
 * local). The table starts EMPTY: there is no backfill, no copy
 * of the DO rows — new scan runs write here natively, and old DO
 * rows stay where they are, unread by the run ledger. This is
 * the same cutover shape as the IV-history R-2 cutover
 * (d1IvHistoryAdapter.ts).
 *
 * Semantics identical to the DO adapter (the port's contract):
 *  - save() inserts the row (summary + result JSON, §4 linkage
 *    columns) and prunes retention by the run's own clock, then
 *    the row cap — the same pair as the DO adapter. The pair
 *    applies sequentially: D1 has no DO transaction runner, so
 *    this is the bare-sql-handle legacy behaviour, not a
 *    transaction unit.
 *  - list() is newest-first (generatedAt descending, id
 *    descending on ties) with the #103 visibility rule applied
 *    in SQL (unscoped rows always visible; a scoped row only to
 *    its login); the broker filter happens after parsing, over
 *    the bounded visible window, exactly like the DO adapter.
 *  - get() / updatePdfKey() / updateXlsxKey() / updateCsvKey() /
 *    updateLedgerLinkage() are the same read-modify-write +
 *    visibility discipline as the DO adapter: an invisible row
 *    reads as absent, a blank key never stamps.
 *  - prune() deletes by age, then beyond the row cap, and
 *    reports how many rows were deleted.
 */
import { count, desc, eq, isNull, lt, notInArray, or } from "drizzle-orm";
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";

import { opportunityScans } from "./drizzleSchema";
import type { OpportunityScanResult } from "./scanRunPorts";
import {
  SCAN_RUN_MAX_ROWS,
  SCAN_RUN_RETENTION_DAYS,
  normalizeScanRunBroker,
  normalizeScanRunLinkage,
  scanRunRetentionCutoff,
  summarizeScanRun,
  visibleToCaller,
  type LedgerLinkage,
  type ScanRunBroker,
  type ScanRunStore,
  type ScanRunStoreOptions,
  type ScanRunSummary,
  type StoredScanRun,
} from "./scanRunPorts";

/** Drizzle D1 database object carrying the scan-run schema. */
export type ScanRunDb = DrizzleD1Database<{
  opportunityScans: typeof opportunityScans;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1ScanRunDb(d1: D1Database): ScanRunDb {
  return createDrizzleD1Db(d1, { schema: { opportunityScans } });
}

/** Idempotent schema-ensure: applies pending migrations, if any.
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by drizzle-kit migrate (drizzle.config.ts) (D1 DDL runs pre-deploy only). Do not call from new code.
 */
export async function ensureScanRunSchema(db: ScanRunDb): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

type ScanRow = typeof opportunityScans.$inferSelect;

/**
 * The #103 visibility rule as a D1 WHERE clause, mirroring the
 * DO list template (`user_login IS NULL OR user_login = ?`): an
 * unscoped caller (no userLogin) sees only unscoped rows, because
 * `user_login = NULL` never matches.
 */
function visibilityWhere(userLogin?: string) {
  return userLogin === undefined
    ? isNull(opportunityScans.userLogin)
    : or(isNull(opportunityScans.userLogin), eq(opportunityScans.userLogin, userLogin));
}

function rowToSummary(row: ScanRow): ScanRunSummary {
  return JSON.parse(row.summaryJson) as ScanRunSummary;
}

function rowToStored(row: ScanRow): StoredScanRun {
  const summary = rowToSummary(row);
  const result = JSON.parse(row.resultJson) as OpportunityScanResult;
  return { ...summary, result };
}

/** The D1 implementation of the scan-run port. */
export class D1ScanRunStore implements ScanRunStore {
  private ensured: Promise<void> | null = null;
  private readonly idFactory: () => string;
  private readonly retentionDays: number;
  private readonly maxRows: number;

  constructor(
    private readonly db: ScanRunDb,
    options: ScanRunStoreOptions = {},
  ) {
    this.idFactory = options.idFactory ?? (() => crypto.randomUUID());
    this.retentionDays = options.retentionDays ?? SCAN_RUN_RETENTION_DAYS;
    this.maxRows = options.maxRows ?? SCAN_RUN_MAX_ROWS;
  }

  private ensure(): Promise<void> {
    if (!this.ensured) {
      this.ensured = ensureScanRunSchema(this.db).then(() => undefined);
    }
    return this.ensured;
  }

  private async count(): Promise<number> {
    const [row] = await this.db.select({ value: count() }).from(opportunityScans);
    return Number(row?.value ?? 0);
  }

  private async readRow(id: string): Promise<ScanRow | null> {
    const rows = await this.db
      .select()
      .from(opportunityScans)
      .where(eq(opportunityScans.id, id))
      .limit(1);
    return rows.length ? rows[0] : null;
  }

  async save(
    result: OpportunityScanResult,
    options: {
      userLogin?: string;
      id?: string;
      trigger?: "manual" | "scheduled";
      broker?: ScanRunBroker;
      linkage?: Pick<LedgerLinkage, "scheduleId" | "asyncJobId" | "workflowId">;
    } = {},
  ): Promise<StoredScanRun> {
    await this.ensure();
    const id = options.id ?? this.idFactory();
    // Issue #3314: normalize once — a missing or poisoned (#3650)
    // id stamps as an explicit null on both the columns and the
    // summary. No linkage passed at all leaves the summary fields
    // absent (readers treat absent as null, the trigger pattern).
    const linkage =
      options.linkage !== undefined ? normalizeScanRunLinkage(options.linkage) : undefined;
    const summary = summarizeScanRun(id, result, options.userLogin, options.trigger, options.broker, linkage);
    const run: StoredScanRun = { ...summary, result };
    await this.db.insert(opportunityScans).values({
      id,
      generatedAt: result.generatedAt,
      mode: result.mode,
      modelVersion: result.modelVersion,
      userLogin: summary.userLogin ?? null,
      scheduleId: linkage?.scheduleId ?? null,
      asyncJobId: linkage?.asyncJobId ?? null,
      workflowId: linkage?.workflowId ?? null,
      summaryJson: JSON.stringify(summary),
      resultJson: JSON.stringify(result),
    });
    // Retention is enforced on the write path, relative to the run's
    // own timestamp: a run saved with an old generatedAt (backfill,
    // replay) prunes against its own clock, not the wall clock.
    await this.prune(new Date(result.generatedAt));
    return run;
  }

  async list(
    options: { limit?: number; offset?: number; userLogin?: string; broker?: ScanRunBroker } = {},
  ): Promise<ScanRunSummary[]> {
    await this.ensure();
    const limit = options.limit ?? 25;
    const offset = options.offset ?? 0;
    if (!options.broker) {
      const rows = await this.db
        .select()
        .from(opportunityScans)
        .where(visibilityWhere(options.userLogin))
        .orderBy(desc(opportunityScans.generatedAt), desc(opportunityScans.id))
        .limit(limit)
        .offset(offset);
      return rows.map(rowToSummary);
    }
    // Issue #3327: provenance lives inside summary_json, so the broker filter
    // happens after parsing. The table is capped at SCAN_RUN_MAX_ROWS, so
    // reading the (bounded) visible window and slicing here keeps pagination
    // honest instead of returning short pages from a filtered LIMIT.
    const rows = await this.db
      .select()
      .from(opportunityScans)
      .where(visibilityWhere(options.userLogin))
      .orderBy(desc(opportunityScans.generatedAt), desc(opportunityScans.id))
      .limit(this.maxRows)
      .offset(0);
    return rows
      .map(rowToSummary)
      .filter((summary) => normalizeScanRunBroker(summary.broker) === options.broker)
      .slice(offset, offset + limit);
  }

  async get(id: string, options: { userLogin?: string } = {}): Promise<StoredScanRun | null> {
    await this.ensure();
    const row = await this.readRow(id);
    if (!row) return null;
    const stored = rowToStored(row);
    // The summary is the scoping authority (it is what summarizeScanRun()
    // stamped); an invisible run reads as absent.
    if (!visibleToCaller(stored, options.userLogin)) return null;
    return stored;
  }

  private async stampKey(
    id: string,
    key: string,
    field: "pdfKey" | "xlsxKey" | "csvKey",
    options: { userLogin?: string },
  ): Promise<boolean> {
    if (!key) return false;
    await this.ensure();
    const row = await this.readRow(id);
    if (!row) return false;
    const summary = rowToSummary(row);
    if (!visibleToCaller(summary, options.userLogin)) return false;
    const result = JSON.parse(row.resultJson) as OpportunityScanResult;
    summary[field] = key;
    result[field] = key;
    await this.db
      .update(opportunityScans)
      .set({ summaryJson: JSON.stringify(summary), resultJson: JSON.stringify(result) })
      .where(eq(opportunityScans.id, id));
    return true;
  }

  async updatePdfKey(id: string, pdfKey: string, options: { userLogin?: string } = {}): Promise<boolean> {
    return this.stampKey(id, pdfKey, "pdfKey", options);
  }

  async updateXlsxKey(id: string, xlsxKey: string, options: { userLogin?: string } = {}): Promise<boolean> {
    return this.stampKey(id, xlsxKey, "xlsxKey", options);
  }

  async updateCsvKey(id: string, csvKey: string, options: { userLogin?: string } = {}): Promise<boolean> {
    return this.stampKey(id, csvKey, "csvKey", options);
  }

  async updateLedgerLinkage(
    id: string,
    linkage: Pick<LedgerLinkage, "scheduleId" | "asyncJobId" | "workflowId">,
    options: { userLogin?: string } = {},
  ): Promise<boolean> {
    await this.ensure();
    // Issue #3314: the scheduled-path backfill — the persist stage
    // inside the workflow cannot know the schedule id, so the caller
    // stamps it here once the run id and the schedule id are both
    // known. Same read-modify-write + visibility discipline as
    // updatePdfKey; the result JSON carries no linkage, so only the
    // columns and the summary move.
    const clean = normalizeScanRunLinkage(linkage);
    const row = await this.readRow(id);
    if (!row) return false;
    const summary = rowToSummary(row);
    if (!visibleToCaller(summary, options.userLogin)) return false;
    summary.scheduleId = clean.scheduleId;
    summary.asyncJobId = clean.asyncJobId;
    summary.workflowId = clean.workflowId;
    await this.db
      .update(opportunityScans)
      .set({
        scheduleId: clean.scheduleId,
        asyncJobId: clean.asyncJobId,
        workflowId: clean.workflowId,
        summaryJson: JSON.stringify(summary),
      })
      .where(eq(opportunityScans.id, id));
    return true;
  }

  async prune(now: Date): Promise<number> {
    await this.ensure();
    const before = await this.count();
    await this.db
      .delete(opportunityScans)
      .where(lt(opportunityScans.generatedAt, scanRunRetentionCutoff(now, this.retentionDays)));
    // Cap: keep the newest maxRows rows (generatedAt desc, id desc),
    // delete everything else.
    const keep = this.db
      .select({ id: opportunityScans.id })
      .from(opportunityScans)
      .orderBy(desc(opportunityScans.generatedAt), desc(opportunityScans.id))
      .limit(this.maxRows);
    await this.db.delete(opportunityScans).where(notInArray(opportunityScans.id, keep));
    return before - (await this.count());
  }
}
