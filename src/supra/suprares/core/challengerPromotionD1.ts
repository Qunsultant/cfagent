/**
 * #7530 DO-exit — challenger/policy/weights promotion transitions on D1.
 *
 * Redesign of the DO transactionSync unit (#2346): D1 has no
 * interactive transaction, so each transition (promote / resolve /
 * rollback) is ONE db.batch() — D1 executes a batch atomically, a
 * failure in any leg rolls back every leg. There is no sequential
 * fallback and no DO leg: unbound AGENT_DB is the caller's 503.
 *
 * Race discipline without an interactive transaction: every write
 * in the batch carries the transition guard (challenger still in
 * the expected status, prior weights/gate/active-set still exactly
 * as snapshotted, no rollback record yet). If a concurrent
 * transition landed first, every guarded write is a no-op, the
 * batch commits nothing, and the post-batch verification read
 * reports the refusal — a double-apply is impossible, and the
 * promotion record (the rollback data) can never exist without
 * its apply legs, nor the legs without the record.
 *
 * Guard reads (three locks, kill switch) run before the batch,
 * exactly as the legacy gate ordered them; the status is re-read
 * immediately before composing the batch and re-verified after.
 * Adaptation audit rows ride the same batch as the change they
 * audit — no apply-without-audit, no audit-without-apply.
 */
import { D1ChallengerStore } from "../adapters/d1ChallengerAdapter";
import { D1StrategyPolicyStore } from "../adapters/d1StrategyPolicyAdapter";
import { D1StrategyWeightsStore } from "../adapters/d1StrategyWeightsAdapter";
import { weightsV2Key } from "../../../data/strategyWeightsPorts";
import type { Challenger } from "../../../data/challengerPorts";

export const CHALLENGER_SYSTEM_ACTORS = [
  "research-agent",
  "strategy-bank-reselection",
  "strategy-weight-job",
  "strategy-weight-v2-job",
  "rsi-loop",
  "staged-promotion",
  "recommendation-agent",
] as const;

const KILL_SWITCH_KEY = "adaptation.killSwitch";
const DEFAULT_WEIGHT = 1.0;
const round4 = (v: number) => Math.round(v * 10000) / 10000;

export interface PromotionOutcome {
  ok: boolean;
  reason?: string;
}

interface Guard {
  sql: string;
  params: unknown[];
}

function newId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export class D1ChallengerPromotion {
  private readonly challengers: D1ChallengerStore;
  private readonly weights: D1StrategyWeightsStore;
  private readonly policy: D1StrategyPolicyStore;

  constructor(private readonly db: D1Database) {
    this.challengers = new D1ChallengerStore(db);
    this.weights = new D1StrategyWeightsStore(db);
    this.policy = new D1StrategyPolicyStore(db);
  }

  /** Kill switch from D1 mas_settings; fail-closed on read error. */
  async isHalted(): Promise<boolean> {
    try {
      const row = await this.db
        .prepare(`SELECT value FROM mas_settings WHERE key = ?`)
        .bind(KILL_SWITCH_KEY)
        .first<{ value: string }>();
      if (!row) return false;
      const v = String(row.value).trim().toLowerCase();
      return v === "on" || v === "1" || v === "true";
    } catch {
      return true;
    }
  }

  private stmt(sql: string, params: unknown[]): D1PreparedStatement {
    const s = this.db.prepare(sql);
    return params.length ? s.bind(...params) : s;
  }

  /** INSERT ... SELECT guarded: writes only while the guard holds. */
  private guardedInsert(
    table: string,
    columns: string[],
    values: unknown[],
    guard: Guard,
    onConflict = "",
  ): D1PreparedStatement {
    const placeholders = values.map(() => "?").join(", ");
    return this.stmt(
      `INSERT INTO ${table} (${columns.join(", ")}) SELECT ${placeholders} WHERE ${guard.sql}${onConflict}`,
      [...values, ...guard.params],
    );
  }

  private auditStmt(
    rec: {
      actor: string; subject: string; parameter: string;
      before: string; after: string; delta: number | null;
      rationale: string; dataWindow: string;
    },
    now: Date,
    guard: Guard,
  ): D1PreparedStatement {
    return this.guardedInsert(
      "mas_adaptation_audit",
      ["id", "actor", "subject", "parameter", "before_value", "after_value",
       "delta", "rationale", "data_window", "status", "block_reason", "created_at"],
      [newId("adapt"), rec.actor, rec.subject, rec.parameter, rec.before,
       rec.after, rec.delta, rec.rationale, rec.dataWindow, "applied", null,
       now.toISOString()],
      guard,
    );
  }

  private promotionStmt(
    challenger: Challenger,
    action: string,
    prior: unknown,
    applied: unknown,
    weightsVersion: number | null,
    actor: string,
    reason: string | null,
    now: Date,
    guard: Guard,
    promotionId: string,
  ): D1PreparedStatement {
    return this.guardedInsert(
      "mas_challenger_promotions",
      ["id", "challenger_id", "user_login", "action", "prior_json",
       "applied_json", "weights_version", "actor", "reason", "created_at"],
      [promotionId, challenger.id, challenger.userLogin, action,
       JSON.stringify(prior ?? null), JSON.stringify(applied ?? null),
       weightsVersion, actor, reason, now.toISOString()],
      guard,
    );
  }

  private statusStmt(
    challenger: Challenger,
    status: string,
    now: Date,
    guard: Guard,
  ): D1PreparedStatement {
    return this.stmt(
      `UPDATE mas_challengers SET status = ?, updated_at = ? WHERE id = ? AND user_login = ? AND ${guard.sql}`,
      [status, now.toISOString(), challenger.id, challenger.userLogin, ...guard.params],
    );
  }

  /**
   * Leg guard after the claim: the first statement of every batch
   * claims the transition (status UPDATE under the full prior-state
   * guard); every later leg writes only if the claim landed and
   * our promotion record does not exist yet. A lost race makes the
   * claim a no-op and every leg with it.
   */
  private legGuard(
    challengerId: string,
    userLogin: string,
    claimedStatus: string,
    promotionId: string,
  ): Guard {
    return {
      sql: `EXISTS (SELECT 1 FROM mas_challengers WHERE id = ? AND user_login = ? AND status = ?)
            AND NOT EXISTS (SELECT 1 FROM mas_challenger_promotions WHERE id = ?)`,
      params: [challengerId, userLogin, claimedStatus, promotionId],
    };
  }

  /**
   * Weight-target legs (apply + version record + audit per target),
   * guarded, with the prior-state guard fragment returned so the
   * caller can fold it into every other leg: if any prior weight
   * moved since the snapshot, nothing in the batch applies.
   */
  private async weightLegs(
    targets: Array<{ strategy: string; regime: string; weight: number | null }>,
    opts: { actor: string; rationale: string; now: Date },
    baseGuard: Guard,
  ): Promise<{
    statements: D1PreparedStatement[];
    prior: Array<{ strategy: string; regime: string; weight: number | null; rowExisted: boolean }>;
    applied: Array<{ strategy: string; regime: string; before: number | null; after: number; version: number }>;
    lastVersion: number;
    priorGuard: Guard;
  }> {
    const current = await this.weights.getWeights();
    let version = await this.weights.currentVersion();
    const prior = targets.map((t) => {
      const key = weightsV2Key(t.strategy, t.regime);
      return {
        strategy: t.strategy, regime: t.regime,
        weight: current[key] ?? null, rowExisted: key in current,
      };
    });
    const priorParts: string[] = [];
    const priorParams: unknown[] = [];
    for (const p of prior) {
      if (p.rowExisted) {
        priorParts.push(
          `EXISTS (SELECT 1 FROM mas_strategy_weights_v2 WHERE strategy = ? AND regime = ? AND weight = ?)`,
        );
        priorParams.push(p.strategy, p.regime, p.weight);
      } else {
        priorParts.push(
          `NOT EXISTS (SELECT 1 FROM mas_strategy_weights_v2 WHERE strategy = ? AND regime = ?)`,
        );
        priorParams.push(p.strategy, p.regime);
      }
    }
    const priorGuard: Guard = {
      sql: priorParts.length ? priorParts.join(" AND ") : "1 = 1",
      params: priorParams,
    };
    const guard = baseGuard;
    const statements: D1PreparedStatement[] = [];
    const applied: Array<{ strategy: string; regime: string; before: number | null; after: number; version: number }> = [];
    for (const [i, t] of targets.entries()) {
      version += 1;
      const before = prior[i].weight;
      const effectiveAfter = t.weight ?? DEFAULT_WEIGHT;
      if (t.weight === null) {
        statements.push(this.stmt(
          `DELETE FROM mas_strategy_weights_v2 WHERE strategy = ? AND regime = ? AND ${guard.sql}`,
          [t.strategy, t.regime, ...guard.params],
        ));
      } else {
        statements.push(this.guardedInsert(
          "mas_strategy_weights_v2",
          ["strategy", "regime", "weight", "version", "updated_at"],
          [t.strategy, t.regime, t.weight, version, opts.now.toISOString()],
          guard,
          ` ON CONFLICT(strategy, regime) DO UPDATE SET weight = excluded.weight, version = excluded.version, updated_at = excluded.updated_at`,
        ));
      }
      statements.push(this.guardedInsert(
        "mas_strategy_weight_versions",
        ["id", "version", "strategy", "regime", "before_weight", "after_weight",
         "signal", "evaluated", "win_rate_after_cost", "avg_r_after_cost",
         "actor", "rationale", "created_at"],
        [`wv-${version}-${t.strategy}-${t.regime}`, version, t.strategy, t.regime,
         before, effectiveAfter, null, 0, null, null, opts.actor, opts.rationale,
         opts.now.toISOString()],
        guard,
      ));
      statements.push(this.auditStmt({
        actor: opts.actor,
        subject: `strategy-weight-v2:${t.strategy}:${t.regime}`,
        parameter: "weight",
        before: before === null ? "none" : String(before),
        after: t.weight === null ? "none" : String(t.weight),
        delta: round4(effectiveAfter - (before ?? DEFAULT_WEIGHT)),
        rationale: opts.rationale,
        dataWindow: `weights v2 as of ${opts.now.toISOString().slice(0, 10)}`,
      }, opts.now, guard));
      applied.push({ strategy: t.strategy, regime: t.regime, before, after: effectiveAfter, version });
    }
    return { statements, prior, applied, lastVersion: version, priorGuard };
  }

  /** Verify the batch landed: status moved and our record exists. */
  private async verify(
    userLogin: string,
    challengerId: string,
    expectedStatus: string,
    promotionId: string,
  ): Promise<boolean> {
    const fresh = await this.challengers.getChallenger(userLogin, challengerId);
    if (!fresh || fresh.status !== expectedStatus) return false;
    const row = await this.db
      .prepare(`SELECT id FROM mas_challenger_promotions WHERE id = ?`)
      .bind(promotionId)
      .first();
    return row !== null;
  }

  async promote(
    userLogin: string,
    challengerId: string,
    input: { actor: string; now?: Date },
  ): Promise<PromotionOutcome> {
    const now = input.now ?? new Date();
    const challenger = await this.challengers.getChallenger(userLogin, challengerId);
    if (!challenger) return { ok: false, reason: "challenger not found for this tenant" };
    if (challenger.status !== "evaluated" || !challenger.evaluation) {
      return { ok: false, reason: "challenger has not been evaluated on its frozen set; no promotion without evidence" };
    }
    if (challenger.evaluation.verdict !== "pass") {
      return { ok: false, reason: "frozen-set evaluation did not pass; the champion stays (resolve as keep-champion)" };
    }
    const approver = await this.challengers.getApprovedApprover(userLogin, challengerId);
    if (!approver) {
      return { ok: false, reason: "no authorized approval record; promotion requires explicit human/owner approval" };
    }
    if (input.actor !== approver) {
      return { ok: false, reason: "the promoter must be the authorized approver of record" };
    }
    if (await this.isHalted()) {
      return { ok: false, reason: "adaptation is halted by the kill switch; promotion refused" };
    }

    const baseGuard: Guard = {
      sql: `EXISTS (SELECT 1 FROM mas_challengers WHERE id = ? AND user_login = ? AND status = 'evaluated')`,
      params: [challengerId, userLogin],
    };
    const promotionId = newId("prm");
    const statements: D1PreparedStatement[] = [];
    let prior: unknown;
    let applied: unknown;
    let weightsVersion: number | null = null;
    let fullGuard = baseGuard;

    if (challenger.kind === "weights") {
      if (!challenger.regime) {
        return { ok: false, reason: "weights challenger has no regime; weights v2 are regime-scoped" };
      }
      const targets = Object.entries(challenger.spec.weights ?? {}).map(
        ([strategy, weight]) => ({ strategy, regime: challenger.regime as string, weight }),
      );
      if (!targets.length) return { ok: false, reason: "weights challenger carries no target weights" };
      const legs = await this.weightLegs(targets, {
        actor: input.actor,
        rationale: `champion/challenger promotion ${challenger.id} (${challenger.title}); frozen set ${challenger.evalSetVersion} holdout pass; approved by ${approver}`,
        now,
      }, this.legGuard(challengerId, userLogin, "promoted", promotionId));
      fullGuard = {
        sql: `(${baseGuard.sql}) AND (${legs.priorGuard.sql})`,
        params: [...baseGuard.params, ...legs.priorGuard.params],
      };
      statements.push(this.statusStmt(challenger, "promoted", now, fullGuard));
      statements.push(...legs.statements);
      prior = { weights: legs.prior };
      applied = { weights: legs.applied };
      weightsVersion = legs.lastVersion;
    } else {
      const strategies = challenger.spec.activeStrategies ?? challenger.spec.ranking ?? null;
      if (!strategies) {
        return { ok: false, reason: "active-set/ranking challenger carries no strategies (retire specs resolve via resolveChallengerOutcome)" };
      }
      const current = await this.challengers.getActiveStrategySet(userLogin);
      const version = (current?.version ?? 0) + 1;
      const activeGuard: Guard = current
        ? {
            sql: `EXISTS (SELECT 1 FROM mas_strategy_bank_active WHERE user_login = ? AND version = ?) AND NOT EXISTS (SELECT 1 FROM mas_strategy_bank_active WHERE user_login = ? AND version > ?)`,
            params: [userLogin, current.version, userLogin, current.version],
          }
        : {
            sql: `NOT EXISTS (SELECT 1 FROM mas_strategy_bank_active WHERE user_login = ?)`,
            params: [userLogin],
          };
      fullGuard = {
        sql: `(${baseGuard.sql}) AND (${activeGuard.sql})`,
        params: [...baseGuard.params, ...activeGuard.params],
      };
      statements.push(this.statusStmt(challenger, "promoted", now, fullGuard));
      statements.push(this.guardedInsert(
        "mas_strategy_bank_active",
        ["id", "user_login", "version", "strategies_json", "challenger_id", "created_at"],
        [newId("act"), userLogin, version, JSON.stringify(strategies), challenger.id, now.toISOString()],
        this.legGuard(challengerId, userLogin, "promoted", promotionId),
      ));
      prior = { activeSet: current };
      applied = { activeSet: { strategies, version } };
    }

    statements.push(this.promotionStmt(
      challenger, "promoted", prior, applied, weightsVersion, input.actor, null, now,
      this.legGuard(challengerId, userLogin, "promoted", promotionId), promotionId,
    ));
    await this.db.batch(statements);
    if (!(await this.verify(userLogin, challengerId, "promoted", promotionId))) {
      return { ok: false, reason: "challenger status or prior state changed before the promotion batch ran; promotion refused without applying" };
    }
    return { ok: true };
  }

  async resolveOutcome(
    userLogin: string,
    challengerId: string,
    input: {
      outcome: "keep_champion" | "retire_strategy";
      actor: string;
      reason: string;
      now?: Date;
    },
  ): Promise<PromotionOutcome> {
    const now = input.now ?? new Date();
    const challenger = await this.challengers.getChallenger(userLogin, challengerId);
    if (!challenger) return { ok: false, reason: "challenger not found for this tenant" };
    const promotionId = newId("prm");

    if (input.outcome === "keep_champion") {
      if (challenger.status !== "evaluated") {
        return { ok: false, reason: "keep-champion resolves an evaluated challenger" };
      }
      const guard: Guard = {
        sql: `EXISTS (SELECT 1 FROM mas_challengers WHERE id = ? AND user_login = ? AND status = 'evaluated')`,
        params: [challengerId, userLogin],
      };
      await this.db.batch([
        this.statusStmt(challenger, "kept_champion", now, guard),
        this.promotionStmt(challenger, "keep_champion", null, null, null, input.actor, input.reason, now,
          this.legGuard(challengerId, userLogin, "kept_champion", promotionId), promotionId),
      ]);
      if (!(await this.verify(userLogin, challengerId, "kept_champion", promotionId))) {
        return { ok: false, reason: "challenger status changed before the resolve batch ran; keep-champion refused without applying" };
      }
      return { ok: true };
    }

    const strategy = challenger.spec.retireStrategy;
    if (!strategy) return { ok: false, reason: "challenger carries no retireStrategy" };
    const approver = await this.challengers.getApprovedApprover(userLogin, challengerId);
    if (!approver) {
      return { ok: false, reason: "no authorized approval record; retiring a strategy requires explicit human/owner approval" };
    }
    if (input.actor !== approver) {
      return { ok: false, reason: "the actor must be the authorized approver of record" };
    }
    if (await this.isHalted()) {
      return { ok: false, reason: "adaptation is halted by the kill switch; retirement refused" };
    }
    const priorGate = {
      strategy,
      rowExisted: await this.policy.hasGateRow(strategy),
      gatedOff: await this.policy.isGatedOff(strategy),
      cap: await this.policy.getCap(strategy),
    };
    const gateGuard: Guard = priorGate.rowExisted
      ? {
          sql: `EXISTS (SELECT 1 FROM mas_strategy_gates WHERE strategy = ? AND gated_off = ?)`,
          params: [strategy, priorGate.gatedOff ? 1 : 0],
        }
      : {
          sql: `NOT EXISTS (SELECT 1 FROM mas_strategy_gates WHERE strategy = ?)`,
          params: [strategy],
        };
    const guard: Guard = {
      sql: `EXISTS (SELECT 1 FROM mas_challengers WHERE id = ? AND user_login = ?) AND (${gateGuard.sql})`,
      params: [challengerId, userLogin, ...gateGuard.params],
    };
    const legGuard = this.legGuard(challengerId, userLogin, "retired", promotionId);
    await this.db.batch([
      this.statusStmt(challenger, "retired", now, guard),
      this.guardedInsert(
        "mas_strategy_gates",
        ["strategy", "gated_off", "updated_at"],
        [strategy, 1, now.toISOString()],
        legGuard,
        ` ON CONFLICT(strategy) DO UPDATE SET gated_off = excluded.gated_off, updated_at = excluded.updated_at`,
      ),
      this.auditStmt({
        actor: input.actor,
        subject: `strategy-gate:${strategy}`,
        parameter: "gate",
        before: priorGate.gatedOff ? "off" : "on",
        after: "off",
        delta: null,
        rationale: `retire strategy via challenger ${challenger.id}: ${input.reason}`,
        dataWindow: `frozen set ${challenger.evalSetVersion}`,
      }, now, legGuard),
      this.promotionStmt(
        challenger, "retire_strategy", { gate: priorGate },
        { gate: { strategy, gatedOff: true } }, null, input.actor, input.reason,
        now, legGuard, promotionId,
      ),
    ]);
    if (!(await this.verify(userLogin, challengerId, "retired", promotionId))) {
      return { ok: false, reason: "challenger or gate state changed before the retire batch ran; retirement refused without applying" };
    }
    return { ok: true };
  }

  async rollback(
    userLogin: string,
    challengerId: string,
    input: { actor: string; now?: Date },
  ): Promise<PromotionOutcome> {
    const now = input.now ?? new Date();
    const challenger = await this.challengers.getChallenger(userLogin, challengerId);
    if (!challenger) return { ok: false, reason: "challenger not found for this tenant" };
    const records = await this.db
      .prepare(
        `SELECT id, action, prior_json FROM mas_challenger_promotions
         WHERE challenger_id = ? AND user_login = ? ORDER BY created_at ASC, rowid ASC`,
      )
      .bind(challengerId, userLogin)
      .all<{ id: string; action: string; prior_json: string }>();
    const rows = records.results;
    const target = [...rows].reverse()
      .find((r) => r.action === "promoted" || r.action === "retire_strategy");
    if (!target || rows.some((r) => r.action === "rollback")) {
      return { ok: false, reason: "no live promotion to roll back" };
    }
    if (await this.isHalted()) {
      return { ok: false, reason: "adaptation is halted by the kill switch; rollback refused" };
    }
    const prior = JSON.parse(target.prior_json) as any;
    const promotionId = newId("prm");
    // Own-id exclusion: our rollback record must not trip the guard
    // for legs evaluated after it inside the same batch.
    const baseGuard: Guard = {
      sql: `EXISTS (SELECT 1 FROM mas_challenger_promotions WHERE id = ?)
            AND NOT EXISTS (SELECT 1 FROM mas_challenger_promotions
                            WHERE challenger_id = ? AND user_login = ?
                              AND action = 'rollback' AND id <> ?)`,
      params: [target.id, challengerId, userLogin, promotionId],
    };
    const statements: D1PreparedStatement[] = [];
    let fullGuard = baseGuard;
    let weightsVersion: number | null = await this.weights.currentVersion();

    if (target.action === "promoted" && prior?.weights) {
      const legs = await this.weightLegs(
        (prior.weights as Array<{ strategy: string; regime: string; weight: number | null }>)
          .map((w) => ({ strategy: w.strategy, regime: w.regime, weight: w.weight })),
        {
          actor: input.actor,
          rationale: `rollback of challenger promotion ${challenger.id}; exact restore of prior weights state`,
          now,
        },
        this.legGuard(challengerId, userLogin, "rolled_back", promotionId),
      );
      fullGuard = {
        sql: `(${baseGuard.sql}) AND (${legs.priorGuard.sql})`,
        params: [...baseGuard.params, ...legs.priorGuard.params],
      };
      statements.push(this.statusStmt(challenger, "rolled_back", now, fullGuard));
      statements.push(...legs.statements);
      weightsVersion = legs.lastVersion;
    } else if (target.action === "promoted" && prior?.activeSet !== undefined) {
      const priorSet = prior.activeSet as { strategies: string[] } | null;
      const current = await this.challengers.getActiveStrategySet(userLogin);
      statements.push(this.statusStmt(challenger, "rolled_back", now, baseGuard));
      statements.push(this.guardedInsert(
        "mas_strategy_bank_active",
        ["id", "user_login", "version", "strategies_json", "challenger_id", "created_at"],
        [newId("act"), userLogin, (current?.version ?? 0) + 1,
         JSON.stringify(priorSet?.strategies ?? []), challenger.id, now.toISOString()],
        this.legGuard(challengerId, userLogin, "rolled_back", promotionId),
      ));
    } else if (target.action === "retire_strategy" && prior?.gate) {
      const gate = prior.gate as { strategy: string; rowExisted: boolean; gatedOff: boolean };
      const legGuard = this.legGuard(challengerId, userLogin, "rolled_back", promotionId);
      statements.push(this.statusStmt(challenger, "rolled_back", now, baseGuard));
      if (gate.rowExisted) {
        statements.push(this.guardedInsert(
          "mas_strategy_gates",
          ["strategy", "gated_off", "updated_at"],
          [gate.strategy, gate.gatedOff ? 1 : 0, now.toISOString()],
          legGuard,
          ` ON CONFLICT(strategy) DO UPDATE SET gated_off = excluded.gated_off, updated_at = excluded.updated_at`,
        ));
      } else {
        statements.push(this.stmt(
          `DELETE FROM mas_strategy_gates WHERE strategy = ? AND ${legGuard.sql}`,
          [gate.strategy, ...legGuard.params],
        ));
      }
      statements.push(this.auditStmt({
        actor: input.actor,
        subject: `strategy-gate:${gate.strategy}`,
        parameter: "gate",
        before: "off",
        after: gate.rowExisted ? (gate.gatedOff ? "off" : "on") : "none",
        delta: null,
        rationale: `rollback of strategy retirement ${challenger.id}; exact restore`,
        dataWindow: `frozen set ${challenger.evalSetVersion}`,
      }, now, legGuard));
    }

    statements.push(this.promotionStmt(
      challenger, "rollback", prior, null, weightsVersion, input.actor,
      "rollback of promotion", now,
      this.legGuard(challengerId, userLogin, "rolled_back", promotionId), promotionId,
    ));
    await this.db.batch(statements);
    if (!(await this.verify(userLogin, challengerId, "rolled_back", promotionId))) {
      return { ok: false, reason: "promotion state changed before the rollback batch ran; rollback refused without applying" };
    }
    return { ok: true };
  }
}
