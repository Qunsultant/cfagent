/**
 * Issue #7223 (#6935 S7 pre-work) — the D1 adapter for the signed
 * policy-verdict ledger (`mas_policy_verdicts`, migration 0112). The
 * async twin of the DO-SQLite port (DoSqlitePolicyVerdictStore): same
 * methods, same projections, same newest-first order — but the rows
 * live in D1, so the Worker can read and write verdicts with no DO sql
 * handle. The ONLY module (with its test double) that may import
 * drizzle-orm for the mas_policy_verdicts rows, and the only module
 * that knows their column names.
 */
import { desc } from "drizzle-orm";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { agentPolicyVerdicts } from "./drizzleSchema";
import type {
  PolicyVerdictInsert,
  PolicyVerdictPort,
  PolicyVerdictRecentRow,
} from "./orchestratorTablePorts";

export type D1PolicyVerdictDb = ReturnType<typeof createD1PolicyVerdictDb>;

export function createD1PolicyVerdictDb(d1: unknown) {
  return createDrizzleD1Db(d1 as never, {
    schema: { agentPolicyVerdicts },
  });
}

/**
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by drizzle-kit migrate (drizzle.config.ts) (D1 DDL runs pre-deploy only). Do not call from new code.
 * Idempotent schema-ensure: applies migration 0112 if unapplied.
 */
export async function ensurePolicyVerdictSchema(
  db: D1PolicyVerdictDb,
): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

function toRecentRow(
  record: typeof agentPolicyVerdicts.$inferSelect,
): PolicyVerdictRecentRow {
  return {
    id: record.id,
    symbol: record.symbol,
    action: record.action,
    quantity: record.quantity,
    notional: record.notional,
    mode: record.mode,
    dry_run: record.dryRun,
    passed: record.passed,
    execution_allowed: record.executionAllowed,
    requires_approval: record.requiresApproval,
    binding_rule: record.bindingRule,
    detail: record.detail,
    signature: record.signature,
    proposer_did: record.proposerDid,
    authorizer_did: record.authorizerDid,
    created_at: record.createdAt,
    // Issue #5100 (F3 of #5094): the binding the verdict ran against.
    broker: record.broker,
    account_type: record.accountType,
    account_id: record.accountId,
    binding_scope: record.bindingScope,
    binding_source: record.bindingSource,
  };
}

/**
 * The async D1 implementation of the policy-verdict port.
 * Method-for-method the DO port's twin, async because D1 is async:
 * ensureSchema, insertVerdict, listRecent. The ledger is append-only:
 * the port carries no update or delete.
 */
export class D1PolicyVerdictAdapter implements PolicyVerdictPort {
  constructor(readonly db: D1PolicyVerdictDb) {}

  private ensured: Promise<number[]> | null = null;
  private ensure(): Promise<number[]> {
    if (!this.ensured) this.ensured = ensurePolicyVerdictSchema(this.db);
    return this.ensured;
  }

  async ensureSchema(): Promise<void> {
    await this.ensure();
  }

  async insertVerdict(row: PolicyVerdictInsert): Promise<void> {
    await this.ensure();
    await this.db.insert(agentPolicyVerdicts).values({
      id: row.id,
      sessionId: row.sessionId,
      symbol: row.symbol,
      action: row.action,
      quantity: row.quantity,
      notional: row.notional,
      mode: row.mode,
      dryRun: row.dryRun ? 1 : 0,
      passed: row.passed ? 1 : 0,
      executionAllowed: row.executionAllowed ? 1 : 0,
      requiresApproval: row.requiresApproval ? 1 : 0,
      bindingRule: row.bindingRule,
      detail: row.detail,
      limitsJson: row.limitsJson,
      projectionsJson: row.projectionsJson,
      findingsJson: row.findingsJson,
      signature: row.signature,
      signingKeyId: row.signingKeyId,
      proposerDid: row.proposerDid,
      authorizerDid: row.authorizerDid,
      createdAt: row.createdAt,
      broker: row.broker ?? null,
      accountType: row.accountType ?? null,
      accountId: row.accountId ?? null,
      bindingScope: row.bindingScope ?? null,
      bindingSource: row.bindingSource ?? null,
    });
  }

  async listRecent(limit: number): Promise<PolicyVerdictRecentRow[]> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(agentPolicyVerdicts)
      .orderBy(desc(agentPolicyVerdicts.createdAt))
      .limit(limit);
    return rows.map(toRecentRow);
  }
}
