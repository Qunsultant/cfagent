// superseded-by: src/supra/supraobs/adapters/d1TelemetryAdapter.ts (one-home residency #7665); zero callers, archived proof-based. Do not import.
/**
 * Issue #1742 ([AGENTIC] RSI telemetry & calibration engine in
 * D1) — Drizzle D1 adapter for the telemetry ports (R1/R2).
 * This module is the ONLY place telemetry code touches a store
 * client: all query-builder code lives here, behind the port
 * interfaces.
 *
 * Transactions: every operation is one statement per row (one
 * check-then-insert, one SELECT, one full-row update), which
 * is atomic on any store — the same reasoning as the
 * slice-0/1/1740 adapters. Cross-store consistency is the R5
 * story (idempotent writes), not a distributed transaction.
 * Timestamps are adapter-internal (realization inputs carry
 * evaluatedAtMs; createdAtMs is stamped here). Booleans cross
 * the boundary as INTEGER 0/1 (portable subset).
 * Metrics aggregate in the adapter over plain SELECT rows
 * (the shared aggregateMetrics helper): realizations accrue
 * at evaluation pace (capped due-runs), not per request, so
 * an O(rows) read is bounded; pushing aggregation to SQL is
 * a named follow-up if volume ever grows.
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "../data/d1QueryLogger";
import type { ForeignKeysEnv } from "../data/d1ForeignKeys";
import { and, eq, gte, inArray, lt } from "drizzle-orm";
import {
  agentCalibrationDecisions,
  agentCalibrationFalsifyingOutcomes,
  agentChainIdentities,
  agentReportIdentities,
  agentThesisRealizations,
} from "../data/drizzleSchema";
import {
  aggregateMetrics,
  type CalibrationDecisionRow,
  type CalibrationDecisionStatus,
  type MetricDimension,
  type MetricSlice,
  type MetricWindow,
  type TelemetryStore,
  type ThesisDirection,
  type ThesisRealizationInput,
  type ThesisRealizationRow,
} from "./telemetryPorts";

/** Drizzle D1 database object carrying the telemetry schema. */
export type TelemetryDb = DrizzleD1Database<{
  agentThesisRealizations: typeof agentThesisRealizations;
  agentCalibrationDecisions: typeof agentCalibrationDecisions;
  agentCalibrationFalsifyingOutcomes: typeof agentCalibrationFalsifyingOutcomes;
  // S1 (#6115, §1b rows 56/58) — the chain/report identity masters;
  // recordRealizations upserts the identity rows in the same batch
  // as each realization row, so the nullable chain/report FKs never
  // dangle when the realization names one.
  agentChainIdentities: typeof agentChainIdentities;
  agentReportIdentities: typeof agentReportIdentities;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1TelemetryDb(d1: D1Database, env?: ForeignKeysEnv): TelemetryDb {
  return createDrizzleD1Db(
    d1,
    {
      schema: {
        agentThesisRealizations,
        agentCalibrationDecisions,
        agentCalibrationFalsifyingOutcomes,
        agentChainIdentities,
        agentReportIdentities,
      },
    },
    { env },
  );
}

/** Idempotent schema-ensure: applies pending migrations, if any.
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by drizzle-kit migrate (drizzle.config.ts) (D1 DDL runs pre-deploy only). Do not call from new code.
 */
export async function ensureTelemetrySchema(db: TelemetryDb): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

type RealizationDbRow = typeof agentThesisRealizations.$inferSelect;
type DecisionDbRow = typeof agentCalibrationDecisions.$inferSelect;

// S1 (#6115, §1b rows 56/58) — the chain/report identity rows are
// upserted in the same batch as a realization row when the realization
// names one: the identity masters are the FK parents of the nullable
// (tenant_id, chain_id) / (tenant_id, report_id) links. A realization
// naming neither needs no identity row — NULL never violates an FK.
// Kept OUTSIDE recordRealizations on purpose: the P-E pin
// (tests/cross_store_consistency_pin_4935.test.ts, ADR 0033 R-1) scans
// that method's body for onConflictDoNothing/onConflictDoUpdate, and
// the guard here belongs to the identity upserts, NOT to the
// realization insert — which is still SELECT-then-INSERT (the F-2
// exception, follow-up #4962). Inlining the upserts would make the pin
// report a false conform and hide F-2.
function buildRealizationIdentityUpserts(
  db: TelemetryDb,
  row: ThesisRealizationInput,
  nowMs: number,
) {
  const chainIdentity =
    row.chainId == null
      ? null
      : db
          .insert(agentChainIdentities)
          .values({
            tenantId: row.tenantId,
            chainId: row.chainId,
            createdAt: new Date(nowMs).toISOString(),
          })
          .onConflictDoNothing();
  const reportIdentity =
    row.reportId == null
      ? null
      : db
          .insert(agentReportIdentities)
          .values({
            tenantId: row.tenantId,
            reportId: row.reportId,
            createdAt: new Date(nowMs).toISOString(),
          })
          .onConflictDoNothing();
  return { chainIdentity, reportIdentity };
}

function toRealizationRow(db: RealizationDbRow): ThesisRealizationRow {
  return {
    tenantId: db.tenantId,
    outcomeId: db.outcomeId,
    thesis: db.thesis,
    agentKey: db.agentKey,
    structure: db.structure,
    regime: db.regime,
    symbol: db.symbol,
    runId: db.runId,
    reportId: db.reportId,
    chainId: db.chainId,
    predictedDirection: db.predictedDirection as ThesisDirection,
    realizedDirection: db.realizedDirection as ThesisDirection,
    directionCorrect: db.directionCorrect === 1,
    falsified: db.falsified === 1,
    invalidated: db.invalidated === 1,
    pnlEstimatePerUnit: db.pnlEstimatePerUnit,
    rMultiple: db.rMultiple,
    evaluatedAtMs: db.evaluatedAtMs,
    createdAtMs: db.createdAtMs,
  };
}

/** S4 (#6118) — a decision's falsifying outcomes now live in the
 * `agent_calibration_falsifying_outcomes` join table (one row per
 * outcome). One indexed query by `decision_id` returns them; no
 * JSON is parsed. */
async function getFalsifyingOutcomeIds(db: TelemetryDb, decisionId: string): Promise<string[]> {
  const rows = await db
    .select({ outcomeId: agentCalibrationFalsifyingOutcomes.outcomeId })
    .from(agentCalibrationFalsifyingOutcomes)
    .where(eq(agentCalibrationFalsifyingOutcomes.decisionId, decisionId));
  return rows.map((r) => r.outcomeId);
}

/** S4 (#6118) — falsifying outcomes for many decisions in one
 * indexed query (no N+1 per decision when listing). Returns
 * decision id → outcome ids. */
async function getFalsifyingOutcomeIdsForDecisions(
  db: TelemetryDb,
  decisionIds: string[],
): Promise<Map<string, string[]>> {
  const byDecision = new Map<string, string[]>();
  for (const id of decisionIds) byDecision.set(id, []);
  if (decisionIds.length === 0) return byDecision;
  const rows = await db
    .select({
      decisionId: agentCalibrationFalsifyingOutcomes.decisionId,
      outcomeId: agentCalibrationFalsifyingOutcomes.outcomeId,
    })
    .from(agentCalibrationFalsifyingOutcomes)
    .where(inArray(agentCalibrationFalsifyingOutcomes.decisionId, decisionIds));
  for (const row of rows) byDecision.get(row.decisionId)?.push(row.outcomeId);
  return byDecision;
}

function toDecisionRow(db: DecisionDbRow, falsifyingOutcomeIds: string[]): CalibrationDecisionRow {
  return {
    id: db.id,
    tenantId: db.tenantId,
    actorKey: db.actorKey,
    promptKey: db.promptKey,
    dimension: db.dimension as MetricDimension,
    sliceKey: db.sliceKey,
    snapshot: JSON.parse(db.snapshotJson) as CalibrationDecisionRow["snapshot"],
    falsifyingOutcomeIds,
    calibrationNote: db.calibrationNote,
    proposedBy: db.proposedBy,
    proposedAtMs: db.proposedAtMs,
    status: db.status as CalibrationDecisionStatus,
    decidedBy: db.decidedBy,
    decidedAtMs: db.decidedAtMs,
    appliedBy: db.appliedBy,
    appliedAtMs: db.appliedAtMs,
    priorNote: db.priorNote,
    supersededBy: db.supersededBy,
    expiredBy: db.expiredBy,
    expiredAtMs: db.expiredAtMs,
    createdAtMs: db.createdAtMs,
    updatedAtMs: db.updatedAtMs,
  };
}

export class D1TelemetryAdapter implements TelemetryStore {
  constructor(readonly db: TelemetryDb) {}

  async recordRealizations(
    rows: ThesisRealizationInput[],
  ): Promise<{ recorded: number; duplicates: number }> {
    if (rows.length === 0) return { recorded: 0, duplicates: 0 };
    const tenantId = rows[0].tenantId;
    const outcomeIds = rows.map((r) => r.outcomeId);
    const existing = await this.db
      .select({ outcomeId: agentThesisRealizations.outcomeId })
      .from(agentThesisRealizations)
      .where(
        and(
          eq(agentThesisRealizations.tenantId, tenantId),
          inArray(agentThesisRealizations.outcomeId, outcomeIds),
        ),
      );
    const seen = new Set(existing.map((r) => r.outcomeId));
    let recorded = 0;
    let duplicates = 0;
    const nowMs = Date.now();
    for (const row of rows) {
      if (seen.has(row.outcomeId)) {
        duplicates += 1;
        continue;
      }
      seen.add(row.outcomeId);
      // S1 (#6115, §1b rows 56/58) — the identity rows are upserted in
      // the same batch as the realization row (see
      // buildRealizationIdentityUpserts above for why the upserts live
      // outside this method). The batch is built by explicit branches
      // (not a spread) so its non-empty-tuple type holds.
      const { chainIdentity, reportIdentity } = buildRealizationIdentityUpserts(
        this.db,
        row,
        nowMs,
      );
      const realizationInsert = this.db.insert(agentThesisRealizations).values({
        tenantId: row.tenantId,
        outcomeId: row.outcomeId,
        thesis: row.thesis,
        agentKey: row.agentKey,
        structure: row.structure,
        regime: row.regime,
        symbol: row.symbol,
        runId: row.runId,
        reportId: row.reportId ?? null,
        chainId: row.chainId ?? null,
        predictedDirection: row.predictedDirection,
        realizedDirection: row.realizedDirection,
        directionCorrect: row.directionCorrect ? 1 : 0,
        falsified: row.falsified ? 1 : 0,
        invalidated: row.invalidated ? 1 : 0,
        pnlEstimatePerUnit: row.pnlEstimatePerUnit ?? null,
        rMultiple: row.rMultiple ?? null,
        evaluatedAtMs: row.evaluatedAtMs,
        createdAtMs: nowMs,
      });
      if (chainIdentity && reportIdentity) {
        await this.db.batch([chainIdentity, reportIdentity, realizationInsert]);
      } else if (chainIdentity) {
        await this.db.batch([chainIdentity, realizationInsert]);
      } else if (reportIdentity) {
        await this.db.batch([reportIdentity, realizationInsert]);
      } else {
        await realizationInsert;
      }
      recorded += 1;
    }
    return { recorded, duplicates };
  }

  async queryRealizations(
    tenantId: string,
    filters?: MetricWindow & { thesis?: string; agentKey?: string },
  ): Promise<ThesisRealizationRow[]> {
    const conditions = [eq(agentThesisRealizations.tenantId, tenantId)];
    if (filters?.thesis !== undefined) {
      conditions.push(eq(agentThesisRealizations.thesis, filters.thesis));
    }
    if (filters?.agentKey !== undefined) {
      conditions.push(eq(agentThesisRealizations.agentKey, filters.agentKey));
    }
    if (filters?.fromMs !== undefined) {
      conditions.push(gte(agentThesisRealizations.evaluatedAtMs, filters.fromMs));
    }
    if (filters?.toMs !== undefined) {
      conditions.push(lt(agentThesisRealizations.evaluatedAtMs, filters.toMs));
    }
    const dbRows = await this.db
      .select()
      .from(agentThesisRealizations)
      .where(and(...conditions));
    return dbRows.map(toRealizationRow);
  }

  async metrics(
    tenantId: string,
    dimension: MetricDimension,
    opts?: MetricWindow,
  ): Promise<MetricSlice[]> {
    const rows = await this.queryRealizations(tenantId, opts);
    return aggregateMetrics(rows, dimension, opts);
  }

  async recordDecision(row: CalibrationDecisionRow): Promise<void> {
    // S4 (#6118) — the decision row and its falsifying-outcome rows
    // land in ONE batch (atomic): a decision with no outcome rows
    // is not written. The outcomes are rows in
    // `agent_calibration_falsifying_outcomes`, never JSON.
    await this.db.batch([
      this.db.insert(agentCalibrationDecisions).values({
        id: row.id,
        tenantId: row.tenantId,
        actorKey: row.actorKey,
        promptKey: row.promptKey,
        dimension: row.dimension,
        sliceKey: row.sliceKey,
        snapshotJson: JSON.stringify(row.snapshot),
        calibrationNote: row.calibrationNote,
        proposedBy: row.proposedBy,
        proposedAtMs: row.proposedAtMs,
        status: row.status,
        decidedBy: row.decidedBy ?? null,
        decidedAtMs: row.decidedAtMs ?? null,
        appliedBy: row.appliedBy ?? null,
        appliedAtMs: row.appliedAtMs ?? null,
        priorNote: row.priorNote ?? null,
        supersededBy: row.supersededBy ?? null,
        expiredBy: row.expiredBy ?? null,
        expiredAtMs: row.expiredAtMs ?? null,
        createdAtMs: row.createdAtMs,
        updatedAtMs: row.updatedAtMs,
      }),
      ...row.falsifyingOutcomeIds.map((outcomeId) =>
        this.db.insert(agentCalibrationFalsifyingOutcomes).values({
          decisionId: row.id,
          tenantId: row.tenantId,
          outcomeId,
        }),
      ),
    ]);
  }

  async getDecision(tenantId: string, id: string): Promise<CalibrationDecisionRow | null> {
    const dbRows = await this.db
      .select()
      .from(agentCalibrationDecisions)
      .where(
        and(eq(agentCalibrationDecisions.tenantId, tenantId), eq(agentCalibrationDecisions.id, id)),
      );
    return dbRows.length > 0
      ? toDecisionRow(dbRows[0], await getFalsifyingOutcomeIds(this.db, id))
      : null;
  }

  async updateDecision(row: CalibrationDecisionRow): Promise<void> {
    await this.db
      .update(agentCalibrationDecisions)
      .set({
        status: row.status,
        decidedBy: row.decidedBy ?? null,
        decidedAtMs: row.decidedAtMs ?? null,
        appliedBy: row.appliedBy ?? null,
        appliedAtMs: row.appliedAtMs ?? null,
        priorNote: row.priorNote ?? null,
        supersededBy: row.supersededBy ?? null,
        expiredBy: row.expiredBy ?? null,
        expiredAtMs: row.expiredAtMs ?? null,
        updatedAtMs: row.updatedAtMs,
      })
      .where(
        and(
          eq(agentCalibrationDecisions.tenantId, row.tenantId),
          eq(agentCalibrationDecisions.id, row.id),
        ),
      );
  }

  async listDecisions(
    tenantId: string,
    filters?: {
      status?: CalibrationDecisionStatus;
      actorKey?: string;
      promptKey?: string;
    },
  ): Promise<CalibrationDecisionRow[]> {
    const conditions = [eq(agentCalibrationDecisions.tenantId, tenantId)];
    if (filters?.status !== undefined) {
      conditions.push(eq(agentCalibrationDecisions.status, filters.status));
    }
    if (filters?.actorKey !== undefined) {
      conditions.push(eq(agentCalibrationDecisions.actorKey, filters.actorKey));
    }
    if (filters?.promptKey !== undefined) {
      conditions.push(eq(agentCalibrationDecisions.promptKey, filters.promptKey));
    }
    const dbRows = await this.db
      .select()
      .from(agentCalibrationDecisions)
      .where(and(...conditions));
    const outcomesByDecision = await getFalsifyingOutcomeIdsForDecisions(
      this.db,
      dbRows.map((r) => r.id),
    );
    return dbRows.map((row) => toDecisionRow(row, outcomesByDecision.get(row.id) ?? []));
  }
}
