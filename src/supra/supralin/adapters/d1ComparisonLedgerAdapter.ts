/**
 * #7530 DO-exit batch 1 — D1 implementation of the comparison-ledger
 * port (SupraLin home). Portable ANSI SQL only
 * (docs/architecture/standards/portable-sql-standard.md); schema is
 * pre-deploy (mas_comparison_arm_outcomes in D1), never created here.
 * Append-only, matching the sync DO adapter it replaces; consumer
 * async-ification rides the evidence-satellite factory batch.
 */
import {
  compareComparisonOutcomeRows,
  type ComparisonOutcomeInput,
  type ComparisonOutcomeRow,
} from "../../../data/comparisonLedgerPorts";

export interface AsyncComparisonLedgerStore {
  recordOutcome(input: ComparisonOutcomeInput): Promise<void>;
  listOutcomes(runId?: string): Promise<ComparisonOutcomeRow[]>;
}

const COLUMNS =
  "id, run_id, arm, candidate_id, structure, symbol, status, provenance, created_at";

export class D1ComparisonLedgerStore implements AsyncComparisonLedgerStore {
  constructor(private readonly db: D1Database) {}

  async recordOutcome(input: ComparisonOutcomeInput): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO mas_comparison_arm_outcomes (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        input.id, input.runId, input.arm, input.candidateId, input.structure,
        input.symbol, input.status, input.provenance, input.createdAt,
      )
      .run();
  }

  async listOutcomes(runId?: string): Promise<ComparisonOutcomeRow[]> {
    const stmt = runId
      ? this.db.prepare(
          `SELECT ${COLUMNS} FROM mas_comparison_arm_outcomes WHERE run_id = ?`,
        ).bind(runId)
      : this.db.prepare(`SELECT ${COLUMNS} FROM mas_comparison_arm_outcomes`);
    const { results } = await stmt.all<ComparisonOutcomeRow>();
    return [...results].sort(compareComparisonOutcomeRows);
  }
}
