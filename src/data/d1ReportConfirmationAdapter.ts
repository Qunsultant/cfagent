/**
 * Issue #7146 (Gap 4b) — the D1 adapter for the report-confirmation
 * holds (`mas_report_confirmations`, migration 0110). The async
 * twin of the DO-SQLite port (DoSqliteReportConfirmationStore):
 * same methods, same projections, same newest-first order — but
 * the rows live in D1, so the Worker can read and write them with
 * no DO sql handle. The DO table is frozen and unread; new holds
 * write here natively. The ONLY module (with its in-memory test
 * double) that may import drizzle-orm for the
 * mas_report_confirmations rows, and the only module that knows
 * their column names.
 */
import { and, desc, eq, lt } from "drizzle-orm";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { agentReportConfirmations } from "./drizzleSchema";
import type {
  InsertConfirmationInput,
  ReportConfirmationForReportRow,
  ReportConfirmationPendingRow,
  ReportConfirmationRow,
} from "./orchestratorTablePorts";

export type D1ReportConfirmationDb = ReturnType<typeof createD1ReportConfirmationDb>;

export function createD1ReportConfirmationDb(d1: unknown) {
  return createDrizzleD1Db(d1 as never, {
    schema: { agentReportConfirmations },
  });
}

/**
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by drizzle-kit migrate (drizzle.config.ts) (D1 DDL runs pre-deploy only). Do not call from new code.
 * Idempotent schema-ensure: applies migration 0110 if unapplied.
 */
export async function ensureReportConfirmationSchema(
  db: D1ReportConfirmationDb,
): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

function toRow(
  record: typeof agentReportConfirmations.$inferSelect,
): ReportConfirmationRow {
  return {
    id: record.id,
    kind: record.kind,
    payload_json: record.payloadJson,
    status: record.status,
    created_at: record.createdAt,
    decided_at: record.decidedAt,
    decided_by: record.decidedBy,
    report_id: record.reportId,
    created_by: record.createdBy,
  };
}

/**
 * The async D1 implementation of the report-confirmation port.
 * Method-for-method the DO port's twin, async because D1 is
 * async: ensureSchema, sweepExpiredPending, insertConfirmation,
 * getById, decide, listPending, listByReportId.
 */
export class D1ReportConfirmationAdapter {
  constructor(readonly db: D1ReportConfirmationDb) {}

  private ensured: Promise<number[]> | null = null;
  private ensure(): Promise<number[]> {
    if (!this.ensured) this.ensured = ensureReportConfirmationSchema(this.db);
    return this.ensured;
  }

  async ensureSchema(): Promise<void> {
    await this.ensure();
  }

  async sweepExpiredPending(cutoffIso: string): Promise<void> {
    await this.ensure();
    await this.db
      .delete(agentReportConfirmations)
      .where(
        and(
          eq(agentReportConfirmations.status, "pending"),
          lt(agentReportConfirmations.createdAt, cutoffIso),
        ),
      );
  }

  async insertConfirmation(input: InsertConfirmationInput): Promise<void> {
    await this.ensure();
    await this.db.insert(agentReportConfirmations).values({
      id: input.id,
      kind: input.kind,
      payloadJson: input.payloadJson,
      status: input.status,
      createdAt: input.createdAt,
      reportId: input.reportId,
      createdBy: input.createdBy ?? null,
    });
  }

  async getById(id: string): Promise<ReportConfirmationRow | null> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(agentReportConfirmations)
      .where(eq(agentReportConfirmations.id, id))
      .limit(1);
    return rows.length === 0 ? null : toRow(rows[0]);
  }

  async decide(
    id: string,
    status: string,
    decidedAt: string,
    decidedBy: string | null,
  ): Promise<void> {
    await this.ensure();
    await this.db
      .update(agentReportConfirmations)
      .set({ status, decidedAt, decidedBy })
      .where(eq(agentReportConfirmations.id, id));
  }

  async listPending(): Promise<ReportConfirmationPendingRow[]> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(agentReportConfirmations)
      .where(eq(agentReportConfirmations.status, "pending"))
      .orderBy(desc(agentReportConfirmations.createdAt));
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      payload_json: r.payloadJson,
      created_at: r.createdAt,
    }));
  }

  async listByReportId(reportId: string): Promise<ReportConfirmationForReportRow[]> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(agentReportConfirmations)
      .where(eq(agentReportConfirmations.reportId, reportId))
      .orderBy(desc(agentReportConfirmations.createdAt));
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      status: r.status,
      created_at: r.createdAt,
      decided_at: r.decidedAt,
      decided_by: r.decidedBy,
      payload_json: r.payloadJson,
    }));
  }
}
