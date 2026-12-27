// superseded-by: src/supra/suprasub/seeds/index.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * SupraSub seed set (#7951): billing servicing seed data —
 * PROPOSED_SEED_BILLING_POLICY + offer rules
 * (`src/data/billingPolicyPorts.ts`, ensure-seeded by the D1
 * billing adapter), PROPOSED_SEED_POLICY refund policy
 * (`src/data/refundPorts.ts`, ensure-seeded by the D1 refund
 * adapter), and the spine free-run areas (4 allowances +
 * 4 approved quotas + 1 quota-settings row, smart-seeded by
 * suprareg-seeds). One definition each; this module registers
 * and count-verifies, never copies. Ensure-time adapter seeding
 * remains a second seeding path until the seeding job provisions
 * these areas directly (adapter files outside this scope).
 */
import { SPINE_SEED_AREAS } from "@supra/reg/seeding";
import { PROPOSED_SEED_BILLING_POLICY, PROPOSED_SEED_OFFER_RULES } from "../../../data/billingPolicyPorts";
import { PROPOSED_SEED_POLICY } from "../../../data/refundPorts";

export { PROPOSED_SEED_BILLING_POLICY, PROPOSED_SEED_OFFER_RULES } from "../../../data/billingPolicyPorts";
export { PROPOSED_SEED_POLICY } from "../../../data/refundPorts";

export interface SeedAreaCount { name: string; table: string; expected: number; }

const AREA_NAMES: readonly string[] = ["freeRunAllowances", "approvedFreeQuotas", "approvedFreeQuotaSettings"];
export const SEED_AREAS: readonly SeedAreaCount[] = [
  { name: "billingPolicy", table: "agent_billing_policy", expected: Object.keys(PROPOSED_SEED_BILLING_POLICY).length },
  { name: "offerRules", table: "agent_billing_policy", expected: Object.keys(PROPOSED_SEED_OFFER_RULES).length },
  { name: "refundPolicy", table: "agent_refund_policy", expected: Object.keys(PROPOSED_SEED_POLICY).length },
  ...SPINE_SEED_AREAS.filter((a) => AREA_NAMES.includes(a.name))
    .map((a) => ({ name: a.name, table: a.table, expected: a.rows.length })),
];

/** #7951 seed set registration: generated SupraReg index entry. */
export const SEED_SET = {
  id: "suprasub-seeds",
  owner: "suprasub",
  dependencies: ["suprareg"],
  version: 1,
} as const;
