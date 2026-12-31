/**
 * SupraSub public surface — the ONE capability barrel
 * (docs/supra/suprahub.md §4: one barrel per capability,
 * implementation under src/supra/suprasub/).
 *
 * Owner: FinHub (CFO). Structure created 2026-12-15 so every
 * capability has its folder defined (owner directive);
 * implementation lands with the owning lane's slices.
 * Consumers import via the barrel alias only;
 * no deep imports into capability internals.
 */
export { registerSupraSubCommercialRoutes } from "./doors/commercialRoutes"; // #7388 Phase B batch 1
export { SUPRASUB_COMMERCIAL_ROUTE_IDS } from "./doors/commercialRoutes";
export { SUPRASUB_IDENTITY } from "./core/identity";
/** Seed areas (#7951): SupraReg seeding consumes through the barrel only. */
export { SEED_AREAS as SUPRASUB_SEED_AREAS } from "./seeds/index";

// FinHub residency (#7665 slice 2): owned finance logic resident
// here; consumers import the barrel only.
export * from "./adapters/createBillingCustomerPorts";
export * from "./adapters/createBillingPolicyPorts";
export * from "./adapters/createBillingPorts";
export * from "./adapters/createSubscriptionPorts";
export * from "./adapters/d1BillingCustomerAdapter";
export * from "./adapters/d1BillingPolicyAdapter";
export * from "./adapters/d1SubscriptionAdapter";
export * from "./adapters/inMemoryBillingAdapter";
export * from "./adapters/inMemoryBillingCustomerAdapter";
export * from "./adapters/inMemoryBillingPolicyAdapter";
export * from "./adapters/inMemorySubscriptionAdapter";
export * from "./adapters/stripeBillingAdapter";
export * from "./core/billingService";
export * from "./core/billingServicing";
export * from "./core/premiumQuota";
export * from "./core/subscriptionActivation";
export * from "./core/trialSubscriptionActivation";
export * from "./core/usageBilling";
export * from "./core/usageBillingSurface";
export * from "./ports/billingCustomerPorts";
export * from "./ports/billingPolicyPorts";
export * from "./ports/billingPorts";
export * from "./ports/subscriptionPorts";
