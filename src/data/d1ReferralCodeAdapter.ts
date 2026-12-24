/**
 * Issue #3307 (sub-issue of #3241), slice 1 — Drizzle D1 adapter
 * for the referral-code ports. This module is the ONLY place
 * referral-code code touches a store client: all SQL-adjacent
 * code (the Drizzle query builder) lives here, behind the port
 * interfaces. Every operation is a single statement, which is
 * atomic on any store (same rule as the other D1 adapters; see
 * migrationRunner.ts). The redeem service sequences single
 * statements (replay check, cap increments, redemption row,
 * balance credit) — it does not build a multi-statement
 * transaction.
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import type { ForeignKeysEnv } from "./d1ForeignKeys";
import { and, asc, desc, eq, gt, isNull, lt } from "drizzle-orm";
import {
  agentCodeRedemptionCounts,
  agentCodeRedemptions,
  agentCodeRunBalances,
  agentReferralCodeRules,
  agentReferralCodes,
  agentUserProfiles,
} from "./drizzleSchema";
import {
  assertCodeRuns,
  assertReferralCodeAttributionMode,
  assertReferralCodeIssuer,
  assertReferralCodeKind,
  assertReferralCodeRuleInput,
  assertReferrerForKind,
  displayPrefixForCodeValue,
  generateCodeValue,
  hashCodeValue,
  type CodeRedemption,
  type CodeRedemptionStore,
  type CodeRunsBalancePort,
  type CodeRunsConsumption,
  type ReferralCode,
  type ReferralCodeKind,
  type ReferralCodeRule,
  type ReferralCodeRuleStore,
  type ReferralCodeStore,
} from "./referralCodePorts";
import { DML_CATALOGUE } from "./schemaComponent/dmlCatalogue";
import { dmlFragment } from "./schemaComponent/dmlExecutor";
import { BusinessError } from "../outcomes/outcomeAspects";

/** Drizzle D1 database object carrying the referral-code schema. */
export type ReferralCodeDb = DrizzleD1Database<{
  agentReferralCodeRules: typeof agentReferralCodeRules;
  agentReferralCodes: typeof agentReferralCodes;
  agentCodeRedemptions: typeof agentCodeRedemptions;
  agentCodeRedemptionCounts: typeof agentCodeRedemptionCounts;
  agentCodeRunBalances: typeof agentCodeRunBalances;
  // S1 (#6115, item 4) — the users-master source, read to resolve
  // the issuer's tenant at issuance (createCode below).
  agentUserProfiles: typeof agentUserProfiles;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1ReferralCodeDb(d1: D1Database, env?: ForeignKeysEnv): ReferralCodeDb {
  return createDrizzleD1Db(d1, {
    schema: {
      agentReferralCodeRules,
      agentReferralCodes,
      agentCodeRedemptions,
      agentCodeRedemptionCounts,
      agentCodeRunBalances,
      agentUserProfiles,
    },
  }, { env });
}

/**
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by drizzle-kit migrate (drizzle.config.ts) (D1 DDL runs pre-deploy only). Do not call from new code.
 * Idempotent schema-ensure: applies migration 0066 (the five
 * referral-code tables + inactive seed rules) with the
 * prerequisite chain, so a store ensured through this path
 * alone still has the product table the seeds reference. The
 * chain mirrors ensureRunsPackSchema: 0058's catalogue rebuild
 * reads agent_subscription_plans (0008) and the journal /
 * catalogue / ledger tables (0009, 0011, 0012, 0027), and
 * without them this ensure throws on an empty store (verified
 * by tests/referralCodes.test.ts, which applies 0066 alone on
 * a fresh empty DB). applyMigrations sorts by version, so list
 * order does not matter.
 */
export async function ensureReferralCodeSchema(db: ReferralCodeDb): Promise<number[]> {
  // S1 (#6115): createCode inserts agent_referral_codes.tenant_id,
  // a column that exists only in the 0109 re-created shape, and
  // resolves the issuer's tenant from agent_user_profiles — and
  // 0109 re-creates 26 tables, so it can only run on the full
  // 0001–0105 shape. The old subset list is replaced by
  // ALL_MIGRATIONS (the chain-schedule and telemetry ensures
  // already do this); _migrations gating keeps it idempotent.
  return []; // D1 DDL runs pre-deployment (#7331)
}

function toRule(row: typeof agentReferralCodeRules.$inferSelect): ReferralCodeRule {
  return {
    id: row.id,
    productId: row.productId,
    issuer: assertReferralCodeIssuer(row.issuer),
    runsPerCode: row.runsPerCode,
    reusable: row.reusable === 1,
    expiryDays: row.expiryDays,
    attributionMode: assertReferralCodeAttributionMode(row.attributionMode),
    maxRedemptionsPerCode: row.maxRedemptionsPerCode,
    maxRedemptionsPerLogin: row.maxRedemptionsPerLogin,
    globalCap: row.globalCap,
    redemptionCount: row.redemptionCount,
    active: row.active === 1,
    createdAtMs: row.createdAtMs,
    updatedAtMs: row.updatedAtMs,
  };
}

function toCode(row: typeof agentReferralCodes.$inferSelect): ReferralCode {
  return {
    id: row.id,
    codeHash: row.codeHash,
    displayPrefix: row.displayPrefix,
    ruleId: row.ruleId,
    productId: row.productId,
    kind: assertReferralCodeKind(row.kind),
    issuerLogin: row.issuerLogin,
    issuerKind: assertReferralCodeIssuer(row.issuerKind),
    tenantId: row.tenantId,
    referrerUserId: row.referrerUserId,
    tenantScope: row.tenantScope,
    runs: row.runs,
    reusable: row.reusable === 1,
    expiresAtMs: row.expiresAtMs,
    revokedAtMs: row.revokedAtMs,
    redemptionCount: row.redemptionCount,
    createdAtMs: row.createdAtMs,
  };
}

function toRedemption(row: typeof agentCodeRedemptions.$inferSelect): CodeRedemption {
  return {
    id: row.id,
    codeId: row.codeId,
    redeemerLogin: row.redeemerLogin,
    redeemerTenantId: row.redeemerTenantId,
    productId: row.productId,
    runsGranted: row.runsGranted,
    attributionWritten: row.attributionWritten === 1,
    createdAtMs: row.createdAtMs,
  };
}

/** Referral-code rules over D1 via Drizzle. */
export class D1ReferralCodeRuleAdapter implements ReferralCodeRuleStore {
  constructor(readonly db: ReferralCodeDb) {}

  async getRule(
    productId: string,
    issuer: ReferralCodeRule["issuer"],
  ): Promise<ReferralCodeRule | null> {
    const rows = await this.db
      .select()
      .from(agentReferralCodeRules)
      .where(
        and(
          eq(agentReferralCodeRules.productId, productId),
          eq(agentReferralCodeRules.issuer, issuer),
        ),
      )
      .limit(1);
    return rows.length === 0 ? null : toRule(rows[0]);
  }

  async listRules(productId: string): Promise<ReferralCodeRule[]> {
    const rows = await this.db
      .select()
      .from(agentReferralCodeRules)
      .where(eq(agentReferralCodeRules.productId, productId))
      .orderBy(asc(agentReferralCodeRules.issuer), asc(agentReferralCodeRules.id));
    return rows.map(toRule);
  }

  async upsertRule(input: {
    productId: unknown;
    issuer?: unknown;
    runsPerCode?: unknown;
    reusable?: unknown;
    expiryDays?: unknown;
    attributionMode?: unknown;
    maxRedemptionsPerCode?: unknown;
    maxRedemptionsPerLogin?: unknown;
    globalCap?: unknown;
    active?: unknown;
  }): Promise<ReferralCodeRule> {
    const validated = assertReferralCodeRuleInput(input);
    const now = Date.now();
    const existing = await this.getRule(validated.productId, validated.issuer);
    if (existing) {
      // Rule edits affect only codes issued AFTER the edit:
      // the id, the seed/creation time, and the global
      // redemption count are preserved, never reset.
      await this.db
        .update(agentReferralCodeRules)
        .set({
          runsPerCode: validated.runsPerCode,
          reusable: validated.reusable ? 1 : 0,
          expiryDays: validated.expiryDays,
          attributionMode: validated.attributionMode,
          maxRedemptionsPerCode: validated.maxRedemptionsPerCode,
          maxRedemptionsPerLogin: validated.maxRedemptionsPerLogin,
          globalCap: validated.globalCap,
          active: validated.active ? 1 : 0,
          updatedAtMs: now,
        })
        .where(eq(agentReferralCodeRules.id, existing.id));
      return { ...existing, ...validated, updatedAtMs: now };
    }
    const record: ReferralCodeRule = {
      id: `coderule-${crypto.randomUUID().slice(0, 8)}`,
      ...validated,
      redemptionCount: 0,
      createdAtMs: now,
      updatedAtMs: now,
    };
    await this.db.insert(agentReferralCodeRules).values({
      id: record.id,
      productId: record.productId,
      issuer: record.issuer,
      runsPerCode: record.runsPerCode,
      reusable: record.reusable ? 1 : 0,
      expiryDays: record.expiryDays,
      attributionMode: record.attributionMode,
      maxRedemptionsPerCode: record.maxRedemptionsPerCode,
      maxRedemptionsPerLogin: record.maxRedemptionsPerLogin,
      globalCap: record.globalCap,
      redemptionCount: 0,
      active: record.active ? 1 : 0,
      createdAtMs: record.createdAtMs,
      updatedAtMs: record.updatedAtMs,
    });
    return record;
  }
}

/** Referral codes over D1 via Drizzle. */
export class D1ReferralCodeAdapter implements ReferralCodeStore {
  constructor(readonly db: ReferralCodeDb) {}

  /**
   * S1 (#6115, item 4) — the issuer's tenant from the users-master
   * source (`agent_user_profiles`) by login. Exactly one profile
   * row carrying a tenant yields it; zero rows, multiple rows, or
   * a tenant-less row refuse with the commercial invalid error —
   * never an invented tenant, never a null. Mirrors the 0109
   * migration's fail-closed CASE over the same table.
   */
  private async resolveIssuerTenant(issuerLogin: string): Promise<string> {
    const rows = await this.db
      .select({ tenantId: agentUserProfiles.tenantId })
      .from(agentUserProfiles)
      .where(eq(agentUserProfiles.userLogin, issuerLogin))
      .limit(2);
    if (rows.length !== 1 || !rows[0].tenantId) {
      throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID");
    }
    return rows[0].tenantId;
  }

  async createCode(input: {
    rule: ReferralCodeRule;
    kind: ReferralCodeKind;
    issuerLogin: string;
    issuerKind: ReferralCodeRule["issuer"];
    referrerUserId: string | null;
    tenantScope: string | null;
    nowMs: number;
    tenantId?: string;
  }): Promise<{ code: ReferralCode; plaintext: string }> {
    const referrer = assertReferrerForKind(input.kind, input.referrerUserId);
    if (!input.issuerLogin.trim()) throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
    // S1 (#6115, item 4) — the issuer's tenant, resolved from the
    // users-master source (agent_user_profiles) by login when the
    // caller does not supply it: exactly one profile row with a
    // tenant yields it; zero rows, multiple rows, or a tenant-less
    // row refuse, never invent. Mirrors the 0109 migration's
    // fail-closed CASE. A caller-supplied tenant is used as given;
    // the (tenant_id, issuer_login) FK is the backstop for a wrong one.
    const tenantId =
      input.tenantId && input.tenantId.trim()
        ? input.tenantId.trim()
        : await this.resolveIssuerTenant(input.issuerLogin.trim());
    const expiresAtMs =
      input.rule.expiryDays === null ? null : input.nowMs + input.rule.expiryDays * 86_400_000;
    // A hash collision at 80 bits is a store-corruption signal,
    // not a retryable event — but the unique index makes the
    // retry cheap, so retry a bounded number of times before
    // failing loudly.
    for (let attempt = 0; attempt < 5; attempt++) {
      const plaintext = generateCodeValue();
      const normalized = plaintext.replace(/-/g, "");
      const codeHash = await hashCodeValue(normalized);
      const record: ReferralCode = {
        id: `code-${crypto.randomUUID().slice(0, 8)}`,
        codeHash,
        displayPrefix: displayPrefixForCodeValue(normalized),
        ruleId: input.rule.id,
        productId: input.rule.productId,
        kind: input.kind,
        issuerLogin: input.issuerLogin,
        issuerKind: input.issuerKind,
        tenantId,
        referrerUserId: referrer,
        tenantScope: input.tenantScope,
        runs: input.rule.runsPerCode,
        reusable: input.rule.reusable,
        expiresAtMs,
        revokedAtMs: null,
        redemptionCount: 0,
        createdAtMs: input.nowMs,
      };
      try {
        await this.db.insert(agentReferralCodes).values({
          id: record.id,
          codeHash: record.codeHash,
          displayPrefix: record.displayPrefix,
          ruleId: record.ruleId,
          productId: record.productId,
          kind: record.kind,
          issuerLogin: record.issuerLogin,
          issuerKind: record.issuerKind,
          tenantId: record.tenantId,
          referrerUserId: record.referrerUserId,
          tenantScope: record.tenantScope,
          runs: record.runs,
          reusable: record.reusable ? 1 : 0,
          expiresAtMs: record.expiresAtMs,
          revokedAtMs: record.revokedAtMs,
          redemptionCount: 0,
          createdAtMs: record.createdAtMs,
        });
        return { code: record, plaintext };
      } catch {
        const collision = await this.getCodeByHash(codeHash);
        if (!collision) throw new BusinessError("FAILURE_UNEXPECTED_ERROR"); // #5606 (G-3)
        // A row already carries this hash — regenerate and retry.
      }
    }
    throw new BusinessError("FAILURE_UNEXPECTED_ERROR"); // #5606 (G-3)
  }

  async getCode(id: string): Promise<ReferralCode | null> {
    const rows = await this.db
      .select()
      .from(agentReferralCodes)
      .where(eq(agentReferralCodes.id, id))
      .limit(1);
    return rows.length === 0 ? null : toCode(rows[0]);
  }

  async getCodeByHash(codeHash: string): Promise<ReferralCode | null> {
    const rows = await this.db
      .select()
      .from(agentReferralCodes)
      .where(eq(agentReferralCodes.codeHash, codeHash))
      .limit(1);
    return rows.length === 0 ? null : toCode(rows[0]);
  }

  async listCodes(productId: string): Promise<ReferralCode[]> {
    const rows = await this.db
      .select()
      .from(agentReferralCodes)
      .where(eq(agentReferralCodes.productId, productId))
      .orderBy(desc(agentReferralCodes.createdAtMs), desc(agentReferralCodes.id));
    return rows.map(toCode);
  }

  async listCodesByIssuerLogin(issuerLogin: string): Promise<ReferralCode[]> {
    const rows = await this.db
      .select()
      .from(agentReferralCodes)
      .where(eq(agentReferralCodes.issuerLogin, issuerLogin))
      .orderBy(desc(agentReferralCodes.createdAtMs), desc(agentReferralCodes.id));
    return rows.map(toCode);
  }

  /**
   * Revoke: a single conditional UPDATE (the row must still be
   * unrevoked) with RETURNING, so the transition is atomic —
   * an empty result means another revoker won the race. An
   * already-revoked code returns as-is (idempotent).
   */
  async revokeCode(codeId: string, nowMs: number): Promise<ReferralCode | null> {
    const code = await this.getCode(codeId);
    if (!code) return null;
    if (code.revokedAtMs !== null) return code;
    const rows = await this.db
      .update(agentReferralCodes)
      .set({ revokedAtMs: nowMs })
      .where(
        and(eq(agentReferralCodes.id, codeId), isNull(agentReferralCodes.revokedAtMs)),
      )
      .returning();
    if (rows.length === 0) {
      const reread = await this.getCode(codeId);
      return reread ?? code;
    }
    return toCode(rows[0]);
  }

  private async getPerLoginCount(codeId: string, redeemerLogin: string): Promise<number> {
    const rows = await this.db
      .select()
      .from(agentCodeRedemptionCounts)
      .where(
        and(
          eq(agentCodeRedemptionCounts.codeId, codeId),
          eq(agentCodeRedemptionCounts.redeemerLogin, redeemerLogin),
        ),
      )
      .limit(1);
    return rows.length === 0 ? 0 : rows[0].redemptionCount;
  }

  /**
   * The three conditional increments, in order (per-login,
   * per-code, global). The FIRST failed increment stops the
   * sequence; increments that already landed stand (documented
   * residual — caps err toward refusal, never toward
   * over-grant, and the counts are visible on the code/rule
   * rows for operator reconcile).
   */
  async incrementCapCounts(input: {
    codeId: string;
    redeemerLogin: string;
    ruleId: string;
    maxPerCode: number | null;
    maxPerLogin: number | null;
    globalCap: number | null;
    nowMs: number;
  }): Promise<{ ok: true } | { ok: false; failed: "per_login" | "per_code" | "global" }> {
    // (a) Per-login: conditional upsert (the consumeFreeRun
    // shape) with an applied-check — the count never exceeds
    // the cap, judged inside the statement.
    if (input.maxPerLogin !== null) {
      const before = await this.getPerLoginCount(input.codeId, input.redeemerLogin);
      if (before >= input.maxPerLogin) return { ok: false, failed: "per_login" };
      await this.db
        .insert(agentCodeRedemptionCounts)
        .values({
          codeId: input.codeId,
          redeemerLogin: input.redeemerLogin,
          redemptionCount: 1,
          updatedAtMs: input.nowMs,
        })
        .onConflictDoUpdate({
          target: [agentCodeRedemptionCounts.codeId, agentCodeRedemptionCounts.redeemerLogin],
          set: {
            redemptionCount: dmlFragment(
              DML_CATALOGUE,
              "dml.d1.agent_code_redemption_counts.increment_redemption_count",
            ),
            updatedAtMs: input.nowMs,
          },
          where: lt(agentCodeRedemptionCounts.redemptionCount, input.maxPerLogin),
        });
      const after = await this.getPerLoginCount(input.codeId, input.redeemerLogin);
      if (after !== before + 1) return { ok: false, failed: "per_login" };
    }
    // (b) Per-code: single conditional UPDATE with RETURNING.
    if (input.maxPerCode !== null) {
      const rows = await this.db
        .update(agentReferralCodes)
        .set({
          redemptionCount: dmlFragment(
            DML_CATALOGUE,
            "dml.d1.agent_referral_codes.increment_redemption_count",
          ),
        })
        .where(
          and(
            eq(agentReferralCodes.id, input.codeId),
            lt(agentReferralCodes.redemptionCount, input.maxPerCode),
          ),
        )
        .returning();
      if (rows.length === 0) return { ok: false, failed: "per_code" };
    }
    // (c) Global: single conditional UPDATE on the rule row with RETURNING.
    if (input.globalCap !== null) {
      const rows = await this.db
        .update(agentReferralCodeRules)
        .set({
          redemptionCount: dmlFragment(
            DML_CATALOGUE,
            "dml.d1.agent_referral_code_rules.increment_redemption_count",
          ),
          updatedAtMs: input.nowMs,
        })
        .where(
          and(
            eq(agentReferralCodeRules.id, input.ruleId),
            lt(agentReferralCodeRules.redemptionCount, input.globalCap),
          ),
        )
        .returning();
      if (rows.length === 0) return { ok: false, failed: "global" };
    }
    return { ok: true };
  }
}

/** Code redemptions over D1 via Drizzle. */
export class D1CodeRedemptionAdapter implements CodeRedemptionStore {
  constructor(readonly db: ReferralCodeDb) {}

  async findRedemption(codeId: string, redeemerLogin: string): Promise<CodeRedemption | null> {
    const rows = await this.db
      .select()
      .from(agentCodeRedemptions)
      .where(
        and(
          eq(agentCodeRedemptions.codeId, codeId),
          eq(agentCodeRedemptions.redeemerLogin, redeemerLogin),
        ),
      )
      .orderBy(desc(agentCodeRedemptions.createdAtMs), desc(agentCodeRedemptions.id))
      .limit(1);
    return rows.length === 0 ? null : toRedemption(rows[0]);
  }

  async recordRedemption(input: {
    codeId: string;
    redeemerLogin: string;
    redeemerTenantId: string;
    productId: string;
    runsGranted: number;
    attributionWritten: boolean;
    nowMs: number;
  }): Promise<CodeRedemption> {
    const record: CodeRedemption = {
      id: `red-${crypto.randomUUID().slice(0, 8)}`,
      codeId: input.codeId,
      redeemerLogin: input.redeemerLogin,
      redeemerTenantId: input.redeemerTenantId,
      productId: input.productId,
      runsGranted: input.runsGranted,
      attributionWritten: input.attributionWritten,
      createdAtMs: input.nowMs,
    };
    await this.db.insert(agentCodeRedemptions).values({
      id: record.id,
      codeId: record.codeId,
      redeemerLogin: record.redeemerLogin,
      redeemerTenantId: record.redeemerTenantId,
      productId: record.productId,
      runsGranted: record.runsGranted,
      attributionWritten: record.attributionWritten ? 1 : 0,
      createdAtMs: record.createdAtMs,
    });
    return record;
  }

  async countRedemptionsByLogin(codeId: string, login: string): Promise<number> {
    const rows = await this.db
      .select()
      .from(agentCodeRedemptions)
      .where(
        and(eq(agentCodeRedemptions.codeId, codeId), eq(agentCodeRedemptions.redeemerLogin, login)),
      );
    return rows.length;
  }

  async listRedemptionsForLogin(login: string): Promise<CodeRedemption[]> {
    const rows = await this.db
      .select()
      .from(agentCodeRedemptions)
      .where(eq(agentCodeRedemptions.redeemerLogin, login))
      .orderBy(desc(agentCodeRedemptions.createdAtMs), desc(agentCodeRedemptions.id));
    return rows.map(toRedemption);
  }
}

/** Code-runs balances over D1 via Drizzle. */
export class D1CodeRunsBalanceAdapter implements CodeRunsBalancePort {
  constructor(readonly db: ReferralCodeDb) {}

  async getBalance(login: string): Promise<number> {
    const rows = await this.db
      .select()
      .from(agentCodeRunBalances)
      .where(eq(agentCodeRunBalances.login, login))
      .limit(1);
    return rows.length === 0 ? 0 : rows[0].runsRemaining;
  }

  async addCodeRuns(login: string, runs: number): Promise<number> {
    if (!login.trim()) throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
    const validatedRuns = assertCodeRuns(runs);
    const now = Date.now();
    await this.db
      .insert(agentCodeRunBalances)
      .values({ login: login.trim(), runsRemaining: validatedRuns, updatedAtMs: now })
      .onConflictDoUpdate({
        target: agentCodeRunBalances.login,
        set: {
          runsRemaining: dmlFragment(
            DML_CATALOGUE,
            "dml.d1.agent_code_run_balances.increment_runs",
            { delta: validatedRuns },
          ),
          updatedAtMs: now,
        },
      });
    return this.getBalance(login.trim());
  }

  /**
   * Decision-time spend (slice 2's gate step reads this shape):
   * a single conditional UPDATE (balance > 0) with RETURNING,
   * so the decrement is atomic — an empty result means no code
   * run was available, and a concurrent double-spend loses the
   * race instead of spending twice (the consumePackRun shape).
   */
  async consumeCodeRun(input: { login: string }): Promise<CodeRunsConsumption> {
    const login = input.login.trim();
    if (!login) throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
    const rows = await this.db
      .update(agentCodeRunBalances)
      .set({
        runsRemaining: dmlFragment(
          DML_CATALOGUE,
          "dml.d1.agent_code_run_balances.decrement_run",
        ),
        updatedAtMs: Date.now(),
      })
      .where(
        and(
          eq(agentCodeRunBalances.login, login),
          gt(agentCodeRunBalances.runsRemaining, 0),
        ),
      )
      .returning();
    if (rows.length === 0) {
      return { allowed: false, remaining: await this.getBalance(login) };
    }
    return { allowed: true, remaining: rows[0].runsRemaining };
  }
}
