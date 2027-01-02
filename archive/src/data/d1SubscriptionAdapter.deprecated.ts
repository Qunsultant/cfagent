/** @deprecated superseded-by: src/supra/suprasub/adapters/d1SubscriptionAdapter.ts (#7665 residency slice 2; consumers import @supra/sub; zero callers of this path). Archived path-mirrored, content preserved. */
/**
 * Issues #2020/#2127 — Drizzle D1 adapter for the subscription
 * store port. This module is the ONLY place subscription-store
 * code touches a store client: all SQL-adjacent code (the Drizzle
 * query builder) lives here, behind the port interface.
 *
 * Transactions: every operation is a single statement, which is
 * atomic on any store — except the writes a service composes
 * into a pair (createSubscription with the account upsert in
 * activation; moveSubscriptionToVersion with the audit row in a
 * version move). Issue #5605 (G-2): those writes buffer into an
 * ambient D1 batch unit when the caller opened one
 * (bufferD1Statement in transactionRunnerProvider, the client-safe seam over the aspect) and are
 * applied by one D1 batch(); without an ambient unit they
 * execute immediately, exactly as before. No multi-statement
 * transaction is used here, for the reason recorded in
 * migrationRunner.ts (drizzle-orm/d1's `db.transaction()` is
 * sequential BEGIN/COMMIT, not Postgres-equivalent atomicity
 * on D1). The payment-reference uniqueness is a single UNIQUE
 * index: the loser of a race gets a UNIQUE violation and
 * re-checks, never a double activation.
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import type { ForeignKeysEnv } from "./d1ForeignKeys";
import { and, asc, eq, gt } from "drizzle-orm";
import { bufferD1Statement } from "./transactionRunnerProvider";
import { BusinessError } from "../outcomes/outcomeAspects";
import {
  agentSubscriptionPlanFeatures,
  agentSubscriptionPlans,
  agentSubscriptions,
  productVersions,
} from "./drizzleSchema";
import {
  assertApproverId,
  assertPlan,
  assertPlanVersionInput,
  assertSubscriptionStatus,
  type ProviderBillingPatch,
  type SubscriptionPlanRecord,
  type SubscriptionRecord,
  type SubscriptionStore,
} from "./subscriptionPorts";
import { resolveEffectiveVersion, subscriptionProductIdForName } from "./productPorts";

/** Drizzle D1 database object carrying the subscription schema. */
export type SubscriptionDb = DrizzleD1Database<{
  agentSubscriptions: typeof agentSubscriptions;
  agentSubscriptionPlans: typeof agentSubscriptionPlans;
  agentSubscriptionPlanFeatures: typeof agentSubscriptionPlanFeatures;
  // S1 (#6115, §9) — the unified version master; createPlan writes
  // the plan's version row here in the same batch as the plan row.
  productVersions: typeof productVersions;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1SubscriptionDb(d1: D1Database, env?: ForeignKeysEnv): SubscriptionDb {
  return createDrizzleD1Db(
    d1,
    {
      schema: {
        agentSubscriptions,
        agentSubscriptionPlans,
        agentSubscriptionPlanFeatures,
        productVersions,
      },
    },
    { env },
  );
}

/** Idempotent schema-ensure: applies migrations 0008 + 0013 + 0014 + 0041 + 0049 if unapplied (0013 adds the native Stripe id columns; 0014 adds the Billing provider columns + policy table; 0041 adds the plan trial-days column; 0049 adds the plan price-approval columns). Issue #3289: 0058 versions the plans, so its prerequisites ride along — 0007 (accounts/claims), 0008 (plans), 0009 (journal), 0011 + 0027 (catalogue), 0012 (native ledger) — and 0058 itself.
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by drizzle-kit migrate (drizzle.config.ts) (D1 DDL runs pre-deploy only). Do not call from new code.
 */
export async function ensureSubscriptionSchema(db: SubscriptionDb): Promise<number[]> {
  // S1 (#6115): createPlan/deactivatePlan write product_versions in
  // the same batch as the plan row, so the ensure must bring the
  // 0109 shape — and 0109 re-creates 26 tables, so it can only run
  // on the full 0001–0105 shape. The old subset list is replaced by
  // ALL_MIGRATIONS (the chain-schedule and telemetry ensures
  // already do this); _migrations gating keeps it idempotent.
  return []; // D1 DDL runs pre-deployment (#7331)
}

function toPlan(
  raw: typeof agentSubscriptionPlans.$inferSelect,
  features: string[] = [],
): SubscriptionPlanRecord {
  return {
    id: raw.id,
    name: raw.name,
    priceUSD: raw.priceUSD,
    periodDays: raw.periodDays,
    includedRuns: raw.includedRuns,
    trialDays: raw.trialDays ?? null,
    // Issue #3357: pre-0049 rows carry no approval columns in the
    // mapping sense — the migration backfills them to 'approved',
    // so a null here can only mean a row written before the
    // migration ran; treat it as the grandfathered approved state.
    approvalStatus:
      raw.approvalStatus === "approved"
        ? "approved"
        : raw.approvalStatus === "proposed"
          ? "proposed"
          : "approved",
    approvedBy: raw.approvedBy ?? null,
    approvedAtMs: raw.approvedAtMs ?? null,
    active: raw.active === 1,
    createdAtMs: raw.createdAtMs,
    updatedAtMs: raw.updatedAtMs,
    // Issue #3289: pre-0058 rows carry no version columns — the
    // migration backfills them, so a null/empty here can only
    // mean a row written before the migration ran; read it as
    // the backfill would have written it (v1, default segment,
    // effective at creation, period-derived billing period).
    productId:
      raw.productId && raw.productId.length > 0
        ? raw.productId
        : subscriptionProductIdForName(raw.name),
    segment: raw.segment && raw.segment.length > 0 ? raw.segment : "default",
    version: typeof raw.version === "number" && raw.version >= 1 ? raw.version : 1,
    effectiveFromMs:
      typeof raw.effectiveFromMs === "number" && raw.effectiveFromMs > 0
        ? raw.effectiveFromMs
        : raw.createdAtMs,
    effectiveToMs: raw.effectiveToMs ?? null,
    billingPeriod: raw.billingPeriod === "annual" ? "annual" : "monthly",
    featuresJson: features.length > 0 ? JSON.stringify(features) : null,
    stripePriceId: raw.stripePriceId ?? null,
  };
}

function toSubscription(raw: typeof agentSubscriptions.$inferSelect): SubscriptionRecord {
  return {
    id: raw.id,
    userId: raw.userId,
    tenantId: raw.tenantId,
    planId: raw.planId,
    provider: raw.provider,
    providerPaymentRef: raw.providerPaymentRef,
    stripeSessionId: raw.stripeSessionId ?? null,
    stripePaymentIntentId: raw.stripePaymentIntentId ?? null,
    providerSubscriptionId: raw.providerSubscriptionId ?? null,
    providerStatus: raw.providerStatus ?? null,
    status: assertSubscriptionStatus(raw.status),
    periodStartMs: raw.periodStartMs,
    periodEndMs: raw.periodEndMs,
    canceledAtMs: raw.canceledAtMs,
    createdAtMs: raw.createdAtMs,
    updatedAtMs: raw.updatedAtMs,
  };
}

/** Subscription store over D1 via Drizzle. */
export class D1SubscriptionAdapter implements SubscriptionStore {
  constructor(readonly db: SubscriptionDb) {}

  async createPlan(input: {
    id?: unknown;
    name?: unknown;
    priceUSD?: unknown;
    periodDays?: unknown;
    includedRuns?: unknown;
    trialDays?: unknown;
    productId?: unknown;
    segment?: unknown;
    effectiveFromMs?: unknown;
    effectiveToMs?: unknown;
    billingPeriod?: unknown;
    featuresJson?: unknown;
    stripePriceId?: unknown;
  }): Promise<SubscriptionPlanRecord> {
    const plan = assertPlan(input);
    const id = plan.id || `plan-${crypto.randomUUID().slice(0, 8)}`;
    const now = Date.now();
    // Issue #3289: a plan is created PROPOSED — only an operator
    // approval through POST /plans/approve makes its price chargeable.
    // The version fields default per assertPlanVersionInput; the
    // version NUMBER is server-assigned (max existing + 1 for the
    // product+segment). Two versions may share an effectiveFromMs
    // (same-ms creation is a race — see the 0058 header note):
    // the resolver tiebreaks ties by greatest version.
    const versioned = assertPlanVersionInput(input, plan.name, plan.periodDays, now);
    const siblings = await this.listVersions(versioned.productId, versioned.segment);
    const version = siblings.reduce((max, s) => Math.max(max, s.version), 0) + 1;
    const record: SubscriptionPlanRecord = {
      ...plan,
      id,
      approvalStatus: "proposed",
      approvedBy: null,
      approvedAtMs: null,
      active: true,
      createdAtMs: now,
      updatedAtMs: now,
      ...versioned,
      version,
    };
    try {
      // S1 (#6115, §9) — the plan's version row in product_versions
      // rides the same batch as the plan row (id = the plan id, so a
      // version reference to this plan never dangles). The version
      // row carries the plan's price, runs, and active flag as of
      // creation; version is NULL for plans (identified by id, not
      // by a version number) and effective_from/to are NULL (a plan
      // is always effective). Timestamps are ISO text (Q3).
      await this.db.batch([
        this.db.insert(agentSubscriptionPlans).values({
          id: record.id,
          name: record.name,
          priceUSD: record.priceUSD,
          periodDays: record.periodDays,
          includedRuns: record.includedRuns,
          trialDays: record.trialDays,
          approvalStatus: "proposed",
          approvedBy: null,
          approvedAtMs: null,
          active: 1,
          createdAtMs: record.createdAtMs,
          updatedAtMs: record.updatedAtMs,
          productId: record.productId,
          segment: record.segment,
          version: record.version,
          effectiveFromMs: record.effectiveFromMs,
          effectiveToMs: record.effectiveToMs,
          billingPeriod: record.billingPeriod,
          stripePriceId: record.stripePriceId,
        }),
        this.db.insert(productVersions).values({
          id: record.id,
          productId: record.productId,
          family: "subscription-plan",
          segment: record.segment,
          version: null,
          runs: record.includedRuns,
          priceUSD: record.priceUSD,
          effectiveFrom: null,
          effectiveTo: null,
          approvalStatus: null,
          active: 1,
          createdAt: new Date(record.createdAtMs).toISOString(),
        }),
        // ENEO S8 (#6128): features as structured rows, same batch.
        ...(record.featuresJson
          ? (JSON.parse(record.featuresJson) as string[]).map((feature, position) =>
              this.db
                .insert(agentSubscriptionPlanFeatures)
                .values({ planId: record.id, position, feature }),
            )
          : []),
      ]);
    } catch {
      const existing = await this.getPlan(id);
      if (existing) throw new BusinessError("FAILURE_COMMERCIAL_CONFLICT"); // #5606 (G-3)
      throw new BusinessError("FAILURE_UNEXPECTED_ERROR"); // #5606 (G-3)
    }
    return record;
  }

  private async withFeatures(
    rows: Array<typeof agentSubscriptionPlans.$inferSelect>,
  ): Promise<SubscriptionPlanRecord[]> {
    if (rows.length === 0) return [];
    const feats = await this.db
      .select()
      .from(agentSubscriptionPlanFeatures)
      .orderBy(asc(agentSubscriptionPlanFeatures.position));
    const byPlan = new Map<string, string[]>();
    for (const f of feats) byPlan.set(f.planId, [...(byPlan.get(f.planId) ?? []), f.feature]);
    return rows.map((r) => toPlan(r, byPlan.get(r.id) ?? []));
  }

  async listVersions(productId: string, segment?: string): Promise<SubscriptionPlanRecord[]> {
    const rows = segment
      ? await this.db
          .select()
          .from(agentSubscriptionPlans)
          .where(
            and(
              eq(agentSubscriptionPlans.productId, productId),
              eq(agentSubscriptionPlans.segment, segment),
            ),
          )
          .orderBy(
            asc(agentSubscriptionPlans.effectiveFromMs),
            asc(agentSubscriptionPlans.version),
            asc(agentSubscriptionPlans.id),
          )
      : await this.db
          .select()
          .from(agentSubscriptionPlans)
          .where(eq(agentSubscriptionPlans.productId, productId))
          .orderBy(
            asc(agentSubscriptionPlans.effectiveFromMs),
            asc(agentSubscriptionPlans.version),
            asc(agentSubscriptionPlans.id),
          );
    return this.withFeatures(rows);
  }

  async getEffectiveVersion(
    productId: string,
    segment: string,
    nowMs: number,
  ): Promise<SubscriptionPlanRecord | null> {
    return resolveEffectiveVersion(await this.listVersions(productId, segment), segment, nowMs);
  }

  async moveSubscriptionToVersion(
    subscriptionId: string,
    versionId: string,
  ): Promise<SubscriptionRecord> {
    const existing = await this.getSubscription(subscriptionId);
    if (!existing) throw new BusinessError("FAILURE_COMMERCIAL_NOT_FOUND"); // #5606 (G-3)
    const target = await this.getPlan(versionId);
    if (!target) throw new BusinessError("FAILURE_PLAN_NOT_FOUND"); // #5606 (G-3)
    // Issue #5605 (G-2): the update's timestamp is captured once
    // so the buffered and executed paths write the same value —
    // and the buffered path can return the updated record without
    // re-reading (a re-read inside a unit would see pre-batch
    // state and return the old planId). Outside a unit the
    // re-read below stays, exactly as before.
    const nowMs = Date.now();
    const query = this.db
      .update(agentSubscriptions)
      .set({ planId: versionId, updatedAtMs: nowMs })
      .where(eq(agentSubscriptions.id, subscriptionId));
    const { sql, params } = query.toSQL();
    if (bufferD1Statement(sql, ...params)) {
      return { ...existing, planId: versionId, updatedAtMs: nowMs };
    }
    await query;
    const updated = await this.getSubscription(subscriptionId);
    if (!updated) throw new BusinessError("FAILURE_COMMERCIAL_NOT_FOUND"); // #5606 (G-3)
    return updated;
  }

  async approvePlan(planId: string, approverId: string): Promise<SubscriptionPlanRecord> {
    const approver = assertApproverId(approverId);
    const plan = await this.getPlan(planId);
    if (!plan) throw new BusinessError("FAILURE_PLAN_NOT_FOUND", { planId });
    const now = Date.now();
    await this.db
      .update(agentSubscriptionPlans)
      .set({
        approvalStatus: "approved",
        approvedBy: approver,
        approvedAtMs: now,
        updatedAtMs: now,
      })
      .where(eq(agentSubscriptionPlans.id, planId));
    return {
      ...plan,
      approvalStatus: "approved",
      approvedBy: approver,
      approvedAtMs: now,
      updatedAtMs: now,
    };
  }

  async getPlan(planId: string): Promise<SubscriptionPlanRecord | null> {
    const rows = await this.db
      .select()
      .from(agentSubscriptionPlans)
      .where(eq(agentSubscriptionPlans.id, planId))
      .limit(1);
    return rows.length === 0 ? null : (await this.withFeatures(rows))[0];
  }

  async listPlans(activeOnly: boolean): Promise<SubscriptionPlanRecord[]> {
    const rows = activeOnly
      ? await this.db
          .select()
          .from(agentSubscriptionPlans)
          .where(eq(agentSubscriptionPlans.active, 1))
          .orderBy(asc(agentSubscriptionPlans.createdAtMs), asc(agentSubscriptionPlans.id))
      : await this.db
          .select()
          .from(agentSubscriptionPlans)
          .orderBy(asc(agentSubscriptionPlans.createdAtMs), asc(agentSubscriptionPlans.id));
    return this.withFeatures(rows);
  }

  async deactivatePlan(planId: string): Promise<SubscriptionPlanRecord> {
    const plan = await this.getPlan(planId);
    if (!plan) throw new BusinessError("FAILURE_PLAN_NOT_FOUND"); // #5606 (G-3)
    // S1 (#6115, §9) — the version row carries the plan's active
    // flag, so deactivation updates it in the same batch as the
    // plan row; a deactivated plan never reads as active through
    // a version reference. (approvePlan needs no version update:
    // the version row's approval_status is NULL for plans.)
    await this.db.batch([
      this.db
        .update(agentSubscriptionPlans)
        .set({ active: 0, updatedAtMs: Date.now() })
        .where(eq(agentSubscriptionPlans.id, planId)),
      this.db.update(productVersions).set({ active: 0 }).where(eq(productVersions.id, planId)),
    ]);
    return { ...plan, active: false, updatedAtMs: Date.now() };
  }

  async createSubscription(input: {
    id: string;
    userId: string;
    tenantId: string;
    planId: string;
    provider: string;
    providerPaymentRef: string;
    stripeSessionId?: string | null;
    stripePaymentIntentId?: string | null;
    providerSubscriptionId?: string | null;
    providerStatus?: string | null;
    periodStartMs: number;
    periodEndMs: number;
  }): Promise<SubscriptionRecord> {
    if (
      !input.id ||
      !input.userId ||
      !input.tenantId ||
      !input.planId ||
      !input.provider ||
      !input.providerPaymentRef
    ) {
      throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
    }
    if (!(input.periodEndMs > input.periodStartMs)) {
      throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
    }
    const now = Date.now();
    const record: SubscriptionRecord = {
      ...input,
      stripeSessionId: input.stripeSessionId ?? null,
      stripePaymentIntentId: input.stripePaymentIntentId ?? null,
      providerSubscriptionId: input.providerSubscriptionId ?? null,
      providerStatus: input.providerStatus ?? null,
      status: "active",
      canceledAtMs: null,
      createdAtMs: now,
      updatedAtMs: now,
    };
    // Issue #5605 (G-2): when the caller opened a D1 batch
    // unit, the insert buffers into it and the computed record
    // returns — the UNIQUE-violation backstop below cannot fire
    // on a buffered statement (constraint failures surface when
    // the batch applies, after this method returns); the
    // service-level replay check runs before the unit opens, so
    // a batched violation is a genuine race, and it still fails
    // the whole unit with no partial state. Without an ambient
    // unit the insert executes immediately, exactly as before.
    const query = this.db.insert(agentSubscriptions).values({
      id: record.id,
      userId: record.userId,
      tenantId: record.tenantId,
      planId: record.planId,
      provider: record.provider,
      providerPaymentRef: record.providerPaymentRef,
      stripeSessionId: record.stripeSessionId,
      stripePaymentIntentId: record.stripePaymentIntentId,
      providerSubscriptionId: record.providerSubscriptionId,
      providerStatus: record.providerStatus,
      status: record.status,
      periodStartMs: record.periodStartMs,
      periodEndMs: record.periodEndMs,
      canceledAtMs: record.canceledAtMs,
      createdAtMs: record.createdAtMs,
      updatedAtMs: record.updatedAtMs,
    });
    const { sql, params } = query.toSQL();
    if (bufferD1Statement(sql, ...params)) return record;
    try {
      await query;
    } catch {
      const existing = await this.findByPaymentRef(input.providerPaymentRef);
      if (existing) throw new BusinessError("FAILURE_COMMERCIAL_CONFLICT"); // #5606 (G-3)
      throw new BusinessError("FAILURE_UNEXPECTED_ERROR"); // #5606 (G-3)
    }
    return record;
  }

  async getSubscription(subscriptionId: string): Promise<SubscriptionRecord | null> {
    const rows = await this.db
      .select()
      .from(agentSubscriptions)
      .where(eq(agentSubscriptions.id, subscriptionId))
      .limit(1);
    return rows.length === 0 ? null : toSubscription(rows[0]);
  }

  async listSubscriptions(userId: string): Promise<SubscriptionRecord[]> {
    const rows = await this.db
      .select()
      .from(agentSubscriptions)
      .where(eq(agentSubscriptions.userId, userId))
      .orderBy(asc(agentSubscriptions.createdAtMs), asc(agentSubscriptions.id));
    return rows.map(toSubscription);
  }

  async listAllSubscriptions(): Promise<SubscriptionRecord[]> {
    const rows = await this.db
      .select()
      .from(agentSubscriptions)
      .orderBy(asc(agentSubscriptions.userId), asc(agentSubscriptions.id));
    return rows.map(toSubscription);
  }

  async findByProviderSubscriptionId(
    providerSubscriptionId: string,
  ): Promise<SubscriptionRecord | null> {
    if (!providerSubscriptionId) return null;
    const rows = await this.db
      .select()
      .from(agentSubscriptions)
      .where(eq(agentSubscriptions.providerSubscriptionId, providerSubscriptionId))
      .limit(1);
    return rows.length === 0 ? null : toSubscription(rows[0]);
  }

  async updateProviderBilling(
    subscriptionId: string,
    patch: ProviderBillingPatch,
  ): Promise<SubscriptionRecord> {
    const existing = await this.getSubscription(subscriptionId);
    if (!existing) throw new BusinessError("FAILURE_COMMERCIAL_NOT_FOUND"); // #5606 (G-3)
    const now = Date.now();
    const set: Record<string, unknown> = { updatedAtMs: now };
    if (patch.providerSubscriptionId !== undefined)
      set.providerSubscriptionId = patch.providerSubscriptionId;
    if (patch.providerStatus !== undefined) set.providerStatus = patch.providerStatus;
    if (patch.planId !== undefined) set.planId = patch.planId;
    if (patch.periodStartMs !== undefined) set.periodStartMs = patch.periodStartMs;
    if (patch.periodEndMs !== undefined) set.periodEndMs = patch.periodEndMs;
    if (patch.status !== undefined) set.status = patch.status;
    if (patch.canceledAtMs !== undefined) set.canceledAtMs = patch.canceledAtMs;
    await this.db
      .update(agentSubscriptions)
      .set(set as never)
      .where(eq(agentSubscriptions.id, subscriptionId));
    const updated = await this.getSubscription(subscriptionId);
    if (!updated) throw new BusinessError("FAILURE_COMMERCIAL_NOT_FOUND"); // #5606 (G-3)
    return updated;
  }

  async findByPaymentRef(providerPaymentRef: string): Promise<SubscriptionRecord | null> {
    const rows = await this.db
      .select()
      .from(agentSubscriptions)
      .where(eq(agentSubscriptions.providerPaymentRef, providerPaymentRef))
      .limit(1);
    return rows.length === 0 ? null : toSubscription(rows[0]);
  }

  async revokeSubscription(
    subscriptionId: string,
    nowMs: number,
  ): Promise<SubscriptionRecord | null> {
    const rows = await this.db
      .select()
      .from(agentSubscriptions)
      .where(eq(agentSubscriptions.id, subscriptionId))
      .limit(1);
    if (rows.length === 0) return null;
    await this.db
      .update(agentSubscriptions)
      .set({ status: "canceled", canceledAtMs: nowMs, periodEndMs: nowMs, updatedAtMs: nowMs })
      .where(eq(agentSubscriptions.id, subscriptionId));
    return {
      ...toSubscription(rows[0]),
      status: "canceled",
      canceledAtMs: nowMs,
      periodEndMs: nowMs,
      updatedAtMs: nowMs,
    };
  }

  async cancelUnexpiredSubscriptions(userId: string, nowMs: number): Promise<SubscriptionRecord[]> {
    const rows = await this.db
      .select()
      .from(agentSubscriptions)
      .where(
        and(
          eq(agentSubscriptions.userId, userId),
          eq(agentSubscriptions.status, "active"),
          gt(agentSubscriptions.periodEndMs, nowMs),
        ),
      )
      .orderBy(asc(agentSubscriptions.createdAtMs), asc(agentSubscriptions.id));
    if (rows.length === 0) return [];
    await this.db
      .update(agentSubscriptions)
      .set({ status: "canceled", canceledAtMs: nowMs, updatedAtMs: nowMs })
      .where(
        and(
          eq(agentSubscriptions.userId, userId),
          eq(agentSubscriptions.status, "active"),
          gt(agentSubscriptions.periodEndMs, nowMs),
        ),
      );
    return rows.map((r) => ({
      ...toSubscription(r),
      status: "canceled" as const,
      canceledAtMs: nowMs,
      updatedAtMs: nowMs,
    }));
  }

  async cancelSubscription(
    subscriptionId: string,
    nowMs: number,
  ): Promise<SubscriptionRecord | null> {
    const rows = await this.db
      .select()
      .from(agentSubscriptions)
      .where(eq(agentSubscriptions.id, subscriptionId))
      .limit(1);
    if (rows.length === 0) return null;
    await this.db
      .update(agentSubscriptions)
      .set({ status: "canceled", canceledAtMs: nowMs, updatedAtMs: nowMs })
      .where(eq(agentSubscriptions.id, subscriptionId));
    return {
      ...toSubscription(rows[0]),
      status: "canceled" as const,
      canceledAtMs: nowMs,
      updatedAtMs: nowMs,
    };
  }
}
