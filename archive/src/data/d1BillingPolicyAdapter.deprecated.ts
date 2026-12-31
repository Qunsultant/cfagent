/** @deprecated superseded-by: src/supra/suprasub/adapters/d1BillingPolicyAdapter.ts (#7665 residency slice 2; consumers import @supra/sub; zero callers of this path). Archived path-mirrored, content preserved. */
/**
 * ENEO S8 (#6128): billing policy over typed tables.
 * Singleton agent_billing_policy row + child tables for periods,
 * dunning schedule, and Stripe price maps. Replaces EAV value_json.
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { asc, eq, isNotNull } from "drizzle-orm";
import {
  agentBillingPolicy,
  agentBillingPolicyDunning,
  agentBillingPolicyPeriods,
  agentBillingPolicyStripePrices,
} from "./drizzleSchema";
import {
  assertBillingPolicy,
  PROPOSED_SEED_BILLING_POLICY,
  type BillingPeriod,
  type BillingPolicy,
  type BillingPolicyStore,
} from "./billingPolicyPorts";

const schema = {
  agentBillingPolicy,
  agentBillingPolicyDunning,
  agentBillingPolicyPeriods,
  agentBillingPolicyStripePrices,
};
export type BillingPolicyDb = DrizzleD1Database<typeof schema>;

export function createD1BillingPolicyDb(d1: D1Database): BillingPolicyDb {
  return createDrizzleD1Db(d1, { schema });
}

function policyRow(policy: BillingPolicy, now: number) {
  const o = policy.offerRules;
  return {
    id: 1,
    billingPeriodDefault: policy.billingPeriodDefault,
    gracePeriodDays: policy.gracePeriodDays,
    downgradeTiming: policy.downgradeTiming,
    prorationBehavior: policy.prorationBehavior,
    repurchaseMigration: policy.repurchaseMigration,
    cfpayChannelFixedPriceUSD: policy.cfpayChannelFixedPriceUSD,
    topUpMinUSD: policy.topUpMinUSD,
    topUpMaxUSD: policy.topUpMaxUSD,
    annualDiscountPct: policy.annualDiscountPct,
    offerEnabled: o.enabled ? 1 : 0,
    offerTriggerManual402: o.triggersEnabled.manual402 ? 1 : 0,
    offerTriggerSkipNotice: o.triggersEnabled.skipNotice ? 1 : 0,
    offerTriggerTrialEnd: o.triggersEnabled.trialEnd ? 1 : 0,
    offerTriggerQuotaExhausted: o.triggersEnabled.quotaExhausted ? 1 : 0,
    offerTriggerAmbient: o.triggersEnabled.ambient ? 1 : 0,
    offerDismissCooldownDays: o.dismissCooldownDays,
    offerShowProposed: o.showProposed ? 1 : 0,
    offerDowngradesEnabled: o.downgradesEnabled ? 1 : 0,
    offerRunsPacksEnabled: o.runsPacksEnabled ? 1 : 0,
    offerMentionReferral: o.mentionsEnabled.referral ? 1 : 0,
    offerMentionFreeAccess: o.mentionsEnabled.freeAccess ? 1 : 0,
    updatedAtMs: now,
  };
}

/** Seed proposed policy if absent; operator edits survive. */
export async function ensureBillingPolicySchema(db: BillingPolicyDb): Promise<number[]> {
  const existing = await db.select().from(agentBillingPolicy).where(eq(agentBillingPolicy.id, 1));
  if (existing.length === 0) {
    const adapter = new D1BillingPolicyAdapter(db);
    await adapter.writePolicy(PROPOSED_SEED_BILLING_POLICY);
    return [];
  }
  // #7827 item 2: the S8 rebuild migration carries no seed
  // VALUES, so a singleton rebuilt from an EAV store with no
  // billing_periods_allowed / dunning_retry_schedule rows has
  // empty child tables (an invalid policy: both lists must be
  // non-empty). Seed the proposed defaults for the empty child
  // tables only; operator rows are never touched.
  const periods = await db.select().from(agentBillingPolicyPeriods);
  if (periods.length === 0) {
    for (const period of PROPOSED_SEED_BILLING_POLICY.billingPeriodsAllowed) {
      await db.insert(agentBillingPolicyPeriods).values({ period }).onConflictDoNothing();
    }
  }
  const dunning = await db.select().from(agentBillingPolicyDunning);
  if (dunning.length === 0) {
    for (const [
      position,
      delayDays,
    ] of PROPOSED_SEED_BILLING_POLICY.dunningRetryDelayDays.entries()) {
      await db
        .insert(agentBillingPolicyDunning)
        .values({ position, delayDays })
        .onConflictDoNothing();
    }
  }
  return [];
}

export class D1BillingPolicyAdapter implements BillingPolicyStore {
  constructor(readonly db: BillingPolicyDb) {}

  async writePolicy(policy: BillingPolicy): Promise<void> {
    const now = Date.now();
    const statements: unknown[] = [
      this.db
        .insert(agentBillingPolicy)
        .values(policyRow(policy, now))
        .onConflictDoUpdate({ target: agentBillingPolicy.id, set: policyRow(policy, now) }),
      this.db.delete(agentBillingPolicyPeriods).where(isNotNull(agentBillingPolicyPeriods.period)),
      this.db
        .delete(agentBillingPolicyDunning)
        .where(isNotNull(agentBillingPolicyDunning.position)),
      this.db
        .delete(agentBillingPolicyStripePrices)
        .where(isNotNull(agentBillingPolicyStripePrices.kind)),
    ];
    for (const period of policy.billingPeriodsAllowed) {
      statements.push(this.db.insert(agentBillingPolicyPeriods).values({ period }));
    }
    policy.dunningRetryDelayDays.forEach((delayDays, position) => {
      statements.push(this.db.insert(agentBillingPolicyDunning).values({ position, delayDays }));
    });
    for (const [itemId, stripePriceId] of Object.entries(policy.stripePriceByPlan)) {
      statements.push(
        this.db
          .insert(agentBillingPolicyStripePrices)
          .values({ kind: "plan", itemId, stripePriceId }),
      );
    }
    for (const [itemId, stripePriceId] of Object.entries(policy.stripePriceByBundle)) {
      statements.push(
        this.db
          .insert(agentBillingPolicyStripePrices)
          .values({ kind: "bundle", itemId, stripePriceId }),
      );
    }
    // One batch: policy and children change atomically or not at all.
    await (this.db as unknown as { batch(s: unknown[]): Promise<unknown> }).batch(statements);
  }

  async getPolicy(): Promise<BillingPolicy> {
    const rows = await this.db
      .select()
      .from(agentBillingPolicy)
      .where(eq(agentBillingPolicy.id, 1));
    if (rows.length === 0) return assertBillingPolicy({ ...PROPOSED_SEED_BILLING_POLICY });
    const r = rows[0];
    const periods = await this.db.select().from(agentBillingPolicyPeriods);
    const dunning = await this.db
      .select()
      .from(agentBillingPolicyDunning)
      .orderBy(asc(agentBillingPolicyDunning.position));
    const prices = await this.db.select().from(agentBillingPolicyStripePrices);
    const byKind = (kind: string) =>
      Object.fromEntries(
        prices.filter((p) => p.kind === kind).map((p) => [p.itemId, p.stripePriceId]),
      );
    return assertBillingPolicy({
      billingPeriodDefault: r.billingPeriodDefault,
      billingPeriodsAllowed: periods.map((p) => p.period as BillingPeriod),
      dunningRetryDelayDays: dunning.map((d) => d.delayDays),
      gracePeriodDays: r.gracePeriodDays,
      downgradeTiming: r.downgradeTiming,
      prorationBehavior: r.prorationBehavior,
      repurchaseMigration: r.repurchaseMigration,
      stripePriceByPlan: byKind("plan"),
      stripePriceByBundle: byKind("bundle"),
      cfpayChannelFixedPriceUSD: r.cfpayChannelFixedPriceUSD,
      topUpMinUSD: r.topUpMinUSD,
      topUpMaxUSD: r.topUpMaxUSD,
      annualDiscountPct: r.annualDiscountPct,
      offerRules: {
        enabled: r.offerEnabled === 1,
        triggersEnabled: {
          manual402: r.offerTriggerManual402 === 1,
          skipNotice: r.offerTriggerSkipNotice === 1,
          trialEnd: r.offerTriggerTrialEnd === 1,
          quotaExhausted: r.offerTriggerQuotaExhausted === 1,
          ambient: r.offerTriggerAmbient === 1,
        },
        dismissCooldownDays: r.offerDismissCooldownDays,
        showProposed: r.offerShowProposed === 1,
        downgradesEnabled: r.offerDowngradesEnabled === 1,
        runsPacksEnabled: r.offerRunsPacksEnabled === 1,
        mentionsEnabled: {
          referral: r.offerMentionReferral === 1,
          freeAccess: r.offerMentionFreeAccess === 1,
        },
      },
    });
  }

  async updatePolicy(partial: Partial<BillingPolicy>): Promise<BillingPolicy> {
    const validated = assertBillingPolicy({ ...(await this.getPolicy()), ...partial });
    await this.writePolicy(validated);
    return validated;
  }
}
