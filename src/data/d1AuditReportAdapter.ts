/**
 * Issue #1688 ([AGENTIC] Slice 3, audit + reports projection) — D1
 * adapter (R2). The ONLY module that may import drizzle-orm
 * for audit/report rows, and the only module (with the
 * in-memory test double) that knows the agent_chain_audit and
 * agent_reports column names.
 *
 * Atomicity note (carried from slices 0–2): every public
 * method here is a single statement, so it is atomic on D1
 * without a transaction. recordAuditEvent is ON CONFLICT DO
 * NOTHING on the id primary key, and recordReport is ON
 * CONFLICT DO NOTHING on the (tenant, report, version)
 * primary key, so replayed writes are no-ops even under
 * at-least-once delivery.
 */
import { and, asc, desc, eq, like, or } from "drizzle-orm";
import { createDrizzleD1Db } from "./d1QueryLogger";
import type { ForeignKeysEnv } from "./d1ForeignKeys";
import { agentChainAudit, agentChainIdentities, agentReportIdentities, agentReports, users } from "./drizzleSchema";
import type {
  AuditEventKind,
  AuditEventRow,
  AuditReportStore,
  AuditSubjectType,
  CanonicalReportRow,
} from "./auditReportPorts";

export type D1AuditReportDb = ReturnType<typeof createD1AuditReportDb>;

export function createD1AuditReportDb(d1: unknown, env?: ForeignKeysEnv) {
  return createDrizzleD1Db(d1 as never, { schema: { agentChainAudit, agentReports, agentChainIdentities, agentReportIdentities, users } }, { env });
}

/** Create audit + report tables if absent (idempotent; safe to call per request).
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by drizzle-kit migrate (drizzle.config.ts) (D1 DDL runs pre-deploy only). Do not call from new code.
 */
export async function ensureAuditReportSchema(db: D1AuditReportDb): Promise<void> {
  // Issue #4116 (migrations 0059–0060): the adapter's report
  // reads select linked_job_run_id / user_login / body_r2_key,
  // so the ensure provides those columns too — applyMigrations
  // is _migrations-gated, so a later ensureRunLedgerTables pass
  // skips them instead of re-applying. 0059 also creates the
  // run-ledger tables (idempotent table creation); 0060 only
  // alters agent_reports (owned by 0004) and needs no 0059
  // table. The registry still owns the versions; both ensure
  // paths converge on the same gated runner.
  // S1 (#6115): recordReport/recordAuditEvent write the
  // agent_report_identities / agent_chain_identities masters in
  // the same batch as the child row, so the ensure must bring the
  // 0109 shape — and 0109 re-creates 26 tables, so it can only
  // run on the full 0001–0105 shape. The old [0004, 0059, 0060]
  // list is replaced by ALL_MIGRATIONS (the chain-schedule and
  // telemetry ensures already do this); _migrations gating keeps
  // it idempotent and composable.
  // D1 DDL runs pre-deployment (#7331)
}

function toAuditRow(record: typeof agentChainAudit.$inferSelect): AuditEventRow {
  return {
    id: record.id,
    tenantId: record.tenantId,
    workspaceId: record.workspaceId,
    chainId: record.chainId,
    eventKind: record.eventKind as AuditEventKind,
    subjectType: record.subjectType as AuditSubjectType,
    subjectId: record.subjectId,
    actor: record.actor,
    detailJson: record.detailJson,
    occurredAtMs: record.occurredAtMs,
    createdAtMs: record.createdAtMs,
    updatedAtMs: record.updatedAtMs,
    version: record.version,
    provenanceWriter: record.provenanceWriter,
    provenanceSourceDo: record.provenanceSourceDo,
    provenanceSourceVersion: record.provenanceSourceVersion,
  };
}

function toReportRow(record: typeof agentReports.$inferSelect): CanonicalReportRow {
  return {
    tenantId: record.tenantId,
    workspaceId: record.workspaceId,
    reportId: record.reportId,
    runId: record.runId,
    generationId: record.generationId,
    title: record.title,
    source: record.source,
    summary: record.summary,
    body: record.body,
    createdAtMs: record.createdAtMs,
    updatedAtMs: record.updatedAtMs,
    version: record.version,
    provenanceWriter: record.provenanceWriter,
    provenanceSourceDo: record.provenanceSourceDo,
    provenanceSourceVersion: record.provenanceSourceVersion,
    linkedJobRunId: record.linkedJobRunId ?? null,
    userLogin: record.userLogin ?? null,
    bodyR2Key: record.bodyR2Key ?? null,
  };
}

/** Newest first, then id ascending for determinism on equal timestamps. */
function newestFirst(rows: AuditEventRow[]): AuditEventRow[] {
  return [...rows].sort(
    (a, b) => b.occurredAtMs - a.occurredAtMs || a.id.localeCompare(b.id),
  );
}

/** Latest row per report, newest first, then report id ascending. */
function latestPerReport(rows: CanonicalReportRow[]): CanonicalReportRow[] {
  const byId = new Map<string, CanonicalReportRow>();
  for (const row of rows) {
    const current = byId.get(row.reportId);
    if (!current || row.version > current.version) {
      byId.set(row.reportId, row);
    }
  }
  return [...byId.values()].sort(
    (a, b) => b.updatedAtMs - a.updatedAtMs || a.reportId.localeCompare(b.reportId),
  );
}

export class D1AuditReportAdapter implements AuditReportStore {
  constructor(readonly db: D1AuditReportDb) {}

  async recordAuditEvent(row: AuditEventRow): Promise<void> {
    // S1 (#6115, §1b row 55) — the chain identity row is upserted
    // in the same batch as the audit row when the event names a
    // chain: the identity master is the FK parent of (tenant_id,
    // chain_id). Tenant-wide events (chainId null) carry no chain
    // link and need no identity row — NULL never violates an FK.
    const auditInsert = this.db
      .insert(agentChainAudit)
      .values({
        id: row.id,
        tenantId: row.tenantId,
        workspaceId: row.workspaceId,
        chainId: row.chainId,
        eventKind: row.eventKind,
        subjectType: row.subjectType,
        subjectId: row.subjectId,
        actor: row.actor,
        detailJson: row.detailJson,
        occurredAtMs: row.occurredAtMs,
        createdAtMs: row.createdAtMs,
        updatedAtMs: row.updatedAtMs,
        version: row.version,
        provenanceWriter: row.provenanceWriter,
        provenanceSourceDo: row.provenanceSourceDo,
        provenanceSourceVersion: row.provenanceSourceVersion,
      })
      .onConflictDoNothing();
    if (row.chainId === null) {
      await auditInsert;
      return;
    }
    await this.db.batch([
      this.db
        .insert(agentChainIdentities)
        .values({
          tenantId: row.tenantId,
          chainId: row.chainId,
          createdAt: new Date(row.createdAtMs).toISOString(),
        })
        .onConflictDoNothing(),
      auditInsert,
    ]);
  }

  async listAuditForChain(
    tenantId: string,
    chainId: string,
  ): Promise<AuditEventRow[]> {
    const rows = await this.db
      .select()
      .from(agentChainAudit)
      .where(
        and(
          eq(agentChainAudit.tenantId, tenantId),
          eq(agentChainAudit.chainId, chainId),
        ),
      )
      .orderBy(desc(agentChainAudit.occurredAtMs), desc(agentChainAudit.id));
    return rows.map(toAuditRow);
  }

  async listAuditForTenant(tenantId: string): Promise<AuditEventRow[]> {
    const rows = await this.db
      .select()
      .from(agentChainAudit)
      .where(eq(agentChainAudit.tenantId, tenantId))
      .orderBy(desc(agentChainAudit.occurredAtMs), desc(agentChainAudit.id));
    return rows.map(toAuditRow);
  }

  async recordReport(row: CanonicalReportRow): Promise<void> {
    // S1 (#6115, §1b row 54) — the report identity row is upserted
    // in the same batch as the report row: the identity master is
    // the FK parent of (tenant_id, report_id), so a report row
    // without its identity row would violate. onConflictDoNothing
    // keeps the FIRST creation time.
    const identityInsert = this.db
      .insert(agentReportIdentities)
      .values({
        tenantId: row.tenantId,
        reportId: row.reportId,
        createdAt: new Date(row.createdAtMs).toISOString(),
      })
      .onConflictDoNothing();
    const reportInsert = this.db
      .insert(agentReports)
      .values({
        tenantId: row.tenantId,
        workspaceId: row.workspaceId,
        reportId: row.reportId,
        runId: row.runId,
        generationId: row.generationId,
        title: row.title,
        source: row.source,
        summary: row.summary,
        body: row.body,
        createdAtMs: row.createdAtMs,
        updatedAtMs: row.updatedAtMs,
        version: row.version,
        provenanceWriter: row.provenanceWriter,
        provenanceSourceDo: row.provenanceSourceDo,
        provenanceSourceVersion: row.provenanceSourceVersion,
        linkedJobRunId: row.linkedJobRunId ?? null,
        userLogin: row.userLogin ?? null,
        bodyR2Key: row.bodyR2Key ?? null,
      })
      .onConflictDoNothing();
    // Issue #7146 (one fix) — the users row is the other FK parent
    // (fk_agent_reports_user on (tenant_id, user_login)): when the
    // writer resolved the owner's IAAA internal id, the users row
    // is upserted first in the same batch. onConflictDoNothing
    // never overwrites an existing users row; a row without a
    // resolved internal id skips the upsert (pre-existing
    // behavior — refresh writes re-write a row whose parent
    // already exists).
    if (row.userLogin && row.ownerInternalUserId) {
      await this.db.batch([
        this.db
          .insert(users)
          .values({
            tenantId: row.tenantId,
            userLogin: row.userLogin,
            internalUserId: row.ownerInternalUserId,
            createdAt: new Date(row.createdAtMs).toISOString(),
          })
          .onConflictDoNothing(),
        identityInsert,
        reportInsert,
      ]);
      return;
    }
    await this.db.batch([identityInsert, reportInsert]);
  }

  async latestReport(
    tenantId: string,
    reportId: string,
  ): Promise<CanonicalReportRow | null> {
    const rows = await this.db
      .select()
      .from(agentReports)
      .where(
        and(
          eq(agentReports.tenantId, tenantId),
          eq(agentReports.reportId, reportId),
        ),
      )
      .orderBy(desc(agentReports.version))
      .limit(1);
    return rows.length === 0 ? null : toReportRow(rows[0]);
  }

  async listReports(
    tenantId: string,
    opts?: { userLogin?: string; limit?: number; source?: string },
  ): Promise<CanonicalReportRow[]> {
    const conditions = [eq(agentReports.tenantId, tenantId)];
    if (opts?.userLogin) {
      conditions.push(eq(agentReports.userLogin, opts.userLogin));
    }
    if (opts?.source) {
      conditions.push(eq(agentReports.source, opts.source));
    }
    const rows = await this.db
      .select()
      .from(agentReports)
      .where(and(...conditions))
      .orderBy(desc(agentReports.createdAtMs), desc(agentReports.reportId))
      .limit(Math.max(1, opts?.limit ?? 100));
    return latestPerReport(rows.map(toReportRow));
  }

  /**
   * Issue #6101 (step 8) — token LIKE search over title/summary/body.
   * One LIKE group per token, OR-joined, exactly like the DO
   * searchRows it replaces (SQLite LIKE is ASCII case-insensitive,
   * so no LOWER() wrap is needed for the same match set).
   */
  async searchReports(
    tenantId: string,
    tokens: string[],
    opts?: { userLogin?: string; limit?: number },
  ): Promise<CanonicalReportRow[]> {
    if (tokens.length === 0) return [];
    const conditions = [eq(agentReports.tenantId, tenantId)];
    if (opts?.userLogin) {
      conditions.push(eq(agentReports.userLogin, opts.userLogin));
    }
    const likeGroups = tokens.map((token) => {
      const pattern = `%${token}%`;
      return or(
        like(agentReports.title, pattern),
        like(agentReports.summary, pattern),
        like(agentReports.body, pattern),
      );
    });
    const rows = await this.db
      .select()
      .from(agentReports)
      .where(and(...conditions, or(...likeGroups)))
      .orderBy(desc(agentReports.createdAtMs), desc(agentReports.reportId))
      .limit(Math.max(1, opts?.limit ?? 100));
    return latestPerReport(rows.map(toReportRow));
  }

  /**
   * Issue #6101 (step 8 follow-up) — one page of the index
   * backfill, oldest first, over the D1 canonical rows. Mirrors
   * the DO listIndexBackfillRows it replaces (same projection,
   * same oldest-first page); id is the report id. Single
   * statement, atomic on D1 without a transaction.
   */
  async listIndexBackfillRows(
    limit: number,
    offset: number,
  ): Promise<
    Array<{
      id: string;
      title: string;
      source: string;
      summary: string;
      body: string;
      body_r2_key: string | null;
    }>
  > {
    const rows = await this.db
      .select()
      .from(agentReports)
      .orderBy(asc(agentReports.createdAtMs), asc(agentReports.reportId))
      .limit(Math.max(1, limit))
      .offset(Math.max(0, offset));
    return rows.map((row) => ({
      id: row.reportId,
      title: row.title,
      source: row.source,
      summary: row.summary,
      body: row.body,
      body_r2_key: row.bodyR2Key ?? null,
    }));
  }

  /**
   * Issue #6101 (step 8) — newest version for a generation id, or
   * null. The writer dedupe: one canonical row per generation id.
   */
  async latestReportByGeneration(
    tenantId: string,
    generationId: string,
    userLogin?: string,
  ): Promise<CanonicalReportRow | null> {
    const conditions = [
      eq(agentReports.tenantId, tenantId),
      eq(agentReports.generationId, generationId),
    ];
    if (userLogin) {
      conditions.push(eq(agentReports.userLogin, userLogin));
    }
    const rows = await this.db
      .select()
      .from(agentReports)
      .where(and(...conditions))
      .orderBy(desc(agentReports.version))
      .limit(1);
    return rows.length === 0 ? null : toReportRow(rows[0]);
  }

  /**
   * Issue #6101 (step 8) — newest row for a run id (a duplicated run
   * id resolves to the latest canonical copy), or null.
   */
  async latestReportByRunId(
    tenantId: string,
    runId: string,
    userLogin?: string,
  ): Promise<CanonicalReportRow | null> {
    const conditions = [
      eq(agentReports.tenantId, tenantId),
      eq(agentReports.runId, runId),
    ];
    if (userLogin) {
      conditions.push(eq(agentReports.userLogin, userLogin));
    }
    const rows = await this.db
      .select()
      .from(agentReports)
      .where(and(...conditions))
      .orderBy(desc(agentReports.createdAtMs), desc(agentReports.version))
      .limit(1);
    return rows.length === 0 ? null : toReportRow(rows[0]);
  }

  async deleteReport(tenantId: string, reportId: string): Promise<void> {
    await this.db
      .delete(agentReports)
      .where(
        and(
          eq(agentReports.tenantId, tenantId),
          eq(agentReports.reportId, reportId),
        ),
      );
  }
}
