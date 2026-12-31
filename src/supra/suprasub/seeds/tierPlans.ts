/**
 * Tier-plan picker seed definitions — SupraSub home (subscription
 * owning capability), moved from SupraReg seeds/pickers.ts
 * (owner audit 2026-12-29: manual definitions live with their
 * owning capability; SupraReg catalogue/tierPlans.ts is the
 * derived picker projection only). Values unchanged.
 */
export interface TierPlanSeedDefinition {
  readonly id: string;
  readonly shortName: string;
  readonly description: string;
  readonly capability: string;
}

export const TIER_PLAN_DEFINITIONS: readonly TierPlanSeedDefinition[] = [
  {
    id: "free",
    shortName: "Free",
    description: "Free plan.",
    capability: "plan",
  },
  {
    id: "pay-per-use",
    shortName: "PayPerUse",
    description: "Pay per use / credits.",
    capability: "plan",
  },
  {
    id: "subscribed",
    shortName: "Subscribed",
    description: "Subscription plan.",
    capability: "plan",
  },
];
