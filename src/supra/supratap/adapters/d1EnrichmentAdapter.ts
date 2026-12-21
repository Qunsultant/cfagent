/** #7530 DO-exit: D1 adapter (supratap home), portable ANSI SQL, schema pre-deploy. */
/**
 * Issue #2337 (#1976 step 2) — the DO-SQLite implementation of
 * the enrichment-run port: the legacy SqlEnrichmentStore
 * (issue #1888), moved verbatim into the data layer behind its
 * EXISTING port (src/enrichment/enrichmentPorts.ts).
 * src/enrichment/enrichmentStore.ts keeps the in-memory
 * adapter and re-exports this class.
 *
 * Adapter move only (step-2 audit §2.7): the class carries its
 * killswitch methods with it — same key, same fail-closed
 * read. Since step 4g (#2390) executed the G-7 ruling, the
 * killswitch read/write route through the dedicated settings
 * port (settingsReadPorts.ts; composed via
 * createSettingsPorts) instead of issuing mas_settings
 * statements here; the settings adapter owns the table. The
 * get-then-put and supersede-then-put pairs are NOT wrapped
 * in the transaction aspect (audit §4).
 */
import {
  ENRICHMENT_KILLSWITCH_KEY,
  parseKillswitchValue,
  summarizeEnrichmentQuality,
  type EnrichmentKillswitchState,
  type EnrichmentQualitySummary,
  type EnrichmentRunRecord,
  type EnrichmentRunStore,
} from "../../../enrichment/enrichmentPorts";
/** Async settings surface (G-7): the settings adapter owns mas_settings;
 *  this adapter is a caller, never a writer of that table. */
export interface EnrichmentSettingsPort {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, updatedAt?: string): Promise<void>;
}

import { BusinessError } from "../../../outcomes/outcomeAspects";
import {
  createStructuredLogger,
  type StructuredLogger,
} from "../../../observability/structuredLogger";
import {
  ConsoleObservabilitySink,
  type ObservabilitySink,
} from "../../../observability/observabilityPorts";

export interface EnrichmentSqlExecutor {
  exec(query: string, ...params: unknown[]): Iterable<unknown>;
}

export type EnrichmentAuditFn = (
  type: string,
  agent: string,
  payload: Record<string, unknown>,
) => Promise<unknown>;

const CREATE_RUNS_SQL = "";
const CREATE_RUNS_INDEX_SQL = "";

export class D1EnrichmentStore {
  private exec = (sql: string, ...p: unknown[]) => execD1(this.db, sql, ...p);
  /** The settings port over the same handle (killswitch key only). */
  private readonly settings?: EnrichmentSettingsPort;
  // #3515 S3 batch 7 — optional sink injection (d1QueryLogger precedent);
  // env-constructed sink from the composition root when it holds env,
  // else the structured console fallback (never a `{}` sink, #5587).
  private readonly log: StructuredLogger;
  constructor(private readonly db: D1Database,
    private readonly audit?: EnrichmentAuditFn,
    options?: { sink?: ObservabilitySink; settings?: EnrichmentSettingsPort },
  ) {
    this.log = createStructuredLogger(
      options?.sink ?? new ConsoleObservabilitySink(),
      { component: "data/doSqliteEnrichmentAdapter" },
    );
    this.settings = options?.settings;
  }

  async ensureSchema(): Promise<void> { /* schema pre-deploy in D1 (#7530) */ }

  async recordRun(run: EnrichmentRunRecord): Promise<void> {
    await this.exec(
      "INSERT INTO mas_enrichment_runs (id, created_at, job_id, stage, record_json) VALUES (?, ?, ?, ?, ?)",
      run.id, run.createdAt, run.jobId, run.stage, JSON.stringify(run));
  }

  async listRuns(limit = 20): Promise<EnrichmentRunRecord[]> {
    const rows = await this.exec(
      "SELECT record_json FROM mas_enrichment_runs ORDER BY created_at DESC, id DESC LIMIT ?", limit) as Array<{record_json:string}>;
    return rows.map((r) => JSON.parse(r.record_json) as EnrichmentRunRecord);
  }

  async getRun(id: string): Promise<EnrichmentRunRecord | null> {
    const rows = await this.exec(
      "SELECT record_json FROM mas_enrichment_runs WHERE id = ?", id) as Array<{record_json:string}>;
    return rows[0] ? JSON.parse(rows[0].record_json) as EnrichmentRunRecord : null;
  }

  async qualitySummary(limit = 200): Promise<EnrichmentQualitySummary> {
    return summarizeEnrichmentQuality(await this.listRuns(limit));
  }

  /** Fail-closed: an unreadable settings read reports halted. */
  async getKillswitchState(): Promise<EnrichmentKillswitchState> {
    try {
      if (!this.settings) return "halted"; // no settings port wired: fail closed
      const value = await this.settings.get(ENRICHMENT_KILLSWITCH_KEY);
      if (value === null) return "clear";
      return parseKillswitchValue(value);
    } catch (err) {
      this.log.error("doSqliteEnrichmentAdapter.killswitch_read_failed", {
        message: "[Enrichment] Killswitch read failed; halting enrichment (fail-closed):",
        error: err instanceof Error ? err.message : String(err),
      });
      return "halted";
    }
  }

  async setKillswitch(
    state: EnrichmentKillswitchState,
    setBy: string,
    reason: string,
  ): Promise<EnrichmentKillswitchState> {
    if (!this.settings) throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID", { reason: "enrichment killswitch: settings port not wired (G-7 owner)" });
    await this.settings.set(ENRICHMENT_KILLSWITCH_KEY, state === "halted" ? "on" : "off", new Date().toISOString());
    // Best-effort audit: never blocks an operator stop. The audit fn
    // is async (#6102: D1) — a rejection must not surface either, so
    // both the sync throw and the async rejection land in the same
    // ignored-error log.
    const auditFailed = (err: unknown) => {
      this.log.error("doSqliteEnrichmentAdapter.killswitch_audit_failed", {
        message: "[Enrichment] Killswitch audit failed (ignored):",
        error: err instanceof Error ? err.message : String(err),
        state,
        setBy,
        reason,
      });
    };
    try {
      void Promise.resolve(
        this.audit?.("enrichment.killswitch", "enrichment", {
          state,
          setBy,
          reason,
        }),
      ).catch(auditFailed);
    } catch (err) {
      auditFailed(err);
    }
    return state;
  }
}

async function execD1(db: D1Database, sql: string, ...params: unknown[]): Promise<any> {
  const stmt = db.prepare(sql);
  const bound = params.length ? stmt.bind(...params) : stmt;
  if (/^\s*(SELECT|WITH)/i.test(sql)) return (await bound.all()).results;
  const r: any = await bound.run();
  return Object.assign([], { changes: r?.meta?.changes ?? 0 });
}
