/** #7530 DO-exit: D1 adapter (suprarec home), portable ANSI SQL, schema pre-deploy. */
/**
 * Issue #2356 (#1976 step 4c) — the DO-SQLite implementation
 * of the screening-activity port: the legacy src/services/
 * screeningActivity.ts storage statements, moved into the
 * data layer statement-for-statement (including the
 * promotion read-through SELECT; the challenger tables'
 * ensure stays with its owner, called by the service shim
 * exactly as the legacy feed called it). The service module
 * is now a re-export shim over this adapter and
 * screeningActivityPorts.
 */
import {
  SCREENING_ACTIVITY_TABLE,
  type PromotionFeedRow,
  type RecordScreeningActivityInput,
  type ScreeningActivityEntry,
  type ScreeningActivitySqlExecutor,
  type ScreeningActivityStore,
} from "../../../data/screeningActivityPorts";

import {
  createStructuredLogger,
  type StructuredLogger,
} from "../../../observability/structuredLogger";
import {
  ConsoleObservabilitySink,
  type ObservabilitySink,
} from "../../../observability/observabilityPorts";

function activityId(): string {
  return `sact_${
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
  }`;
}

export class D1ScreeningActivityStore {
  private exec = (sql: string, ...p: unknown[]) => execD1(this.db, sql, ...p);
  // #3515 S3 batch 7 — optional sink injection (d1QueryLogger precedent);
  // env-constructed sink from the composition root when it holds env,
  // else the structured console fallback (never a `{}` sink, #5587).
  private readonly log: StructuredLogger;
  constructor(private readonly db: D1Database,
    options?: { sink?: ObservabilitySink },
  ) {
    this.log = createStructuredLogger(
      options?.sink ?? new ConsoleObservabilitySink(),
      { component: "data/doSqliteScreeningActivityAdapter" },
    );
  }

  async ensureSchema(): Promise<void> { /* schema pre-deploy in D1 (#7530) */ }

  async record(input: RecordScreeningActivityInput): Promise<string | null> {
    try {
      if (!input?.userLogin || !input?.kind || !input?.summary) return null;
      
      const id = activityId();
      await this.exec(
        `INSERT INTO ${SCREENING_ACTIVITY_TABLE} (id, user_login, kind, summary, detail_json, ref_id, actor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        input.userLogin,
        input.kind,
        input.summary,
        input.detail === undefined ? null : JSON.stringify(input.detail),
        input.refId ?? null,
        input.actor ?? null,
        input.createdAt ?? new Date().toISOString()
      );
      return id;
    } catch (err) {
      this.log.error("doSqliteScreeningActivityAdapter.record_failed", {
        message: `[screeningActivity] record failed for ${input?.userLogin ?? "?"}: ${err instanceof Error ? err.message : String(err)}`,
        error: err instanceof Error ? err.message : String(err),
        userLogin: input?.userLogin ?? null,
        kind: input?.kind,
      });
      return null;
    }
  }

  async list(userLogin: string, limit = 100): Promise<ScreeningActivityEntry[]> {
    try {
      if (!userLogin) return [];
      
      const capped = Math.max(1, Math.min(Math.floor(limit) || 100, 500));
      const rows = Array.from(
        await this.exec(
          `SELECT id, user_login, kind, summary, detail_json, ref_id, actor, created_at FROM ${SCREENING_ACTIVITY_TABLE} WHERE user_login = ? ORDER BY created_at DESC LIMIT ?`,
          userLogin,
          capped
        )
      ) as Array<Record<string, unknown>>;
      return rows.map((r) => {
        let detail: unknown = null;
        if (typeof r.detail_json === "string" && r.detail_json) {
          try {
            detail = JSON.parse(r.detail_json);
          } catch {
            detail = { raw: r.detail_json };
          }
        }
        return {
          id: String(r.id ?? ""),
          userLogin: String(r.user_login ?? ""),
          kind: String(r.kind ?? "") as ScreeningActivityEntry["kind"],
          summary: String(r.summary ?? ""),
          detail,
          refId: (r.ref_id as string | null) ?? null,
          actor: (r.actor as string | null) ?? null,
          createdAt: String(r.created_at ?? ""),
        };
      });
    } catch (err) {
      this.log.error("doSqliteScreeningActivityAdapter.list_failed", {
        message: `[screeningActivity] list failed for ${userLogin}: ${err instanceof Error ? err.message : String(err)}`,
        error: err instanceof Error ? err.message : String(err),
        userLogin,
      });
      return [];
    }
  }

  async listPromotionRows(userLogin: string, limit = 100): Promise<PromotionFeedRow[]> {
    const capped = Math.max(1, Math.min(Math.floor(limit) || 100, 500));
    const rows = Array.from(
      await this.exec(
        `SELECT id, challenger_id, action, actor, reason, weights_version, created_at FROM mas_challenger_promotions WHERE user_login = ? ORDER BY created_at DESC LIMIT ?`,
        userLogin,
        capped
      )
    ) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id ?? ""),
      challenger_id: r.challenger_id,
      action: r.action,
      actor: r.actor,
      reason: r.reason,
      weights_version: r.weights_version,
      created_at: String(r.created_at ?? ""),
    }));
  }
}

async function execD1(db: D1Database, sql: string, ...params: unknown[]): Promise<any> {
  const stmt = db.prepare(sql);
  const bound = params.length ? stmt.bind(...params) : stmt;
  if (/^\s*(SELECT|WITH)/i.test(sql)) return (await bound.all()).results;
  const r: any = await bound.run();
  return Object.assign([], { changes: r?.meta?.changes ?? 0 });
}
