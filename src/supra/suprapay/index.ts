/**
 * SupraPay public surface — the ONE capability barrel
 * (docs/supra/suprahub.md §4: one barrel per capability,
 * implementation under src/supra/suprapay/).
 *
 * Owner: FinHub (CFO). Structure created 2026-12-15 so every
 * capability has its folder defined (owner directive);
 * implementation lands with the owning lane's slices.
 * Consumers import via the barrel alias only;
 * no deep imports into capability internals.
 */
export { registerSupraPayCommercialRoutes } from "./doors/commercialRoutes"; // #7388 Phase B batch 1
export { SUPRAPAY_COMMERCIAL_ROUTE_IDS } from "./doors/commercialRoutes";
export { SUPRAPAY_IDENTITY } from "./core/identity";
/** Seed areas (#7951): SupraReg seeding consumes through the barrel only. */
export { SEED_AREAS as SUPRAPAY_SEED_AREAS } from "./seeds/index";
export {
  SUPRAPAY_OPERATIONS,
  SUPRAPAY_CATALOGUE,
  SUPRAPAY_MCP_TOOL_METADATA,
  SUPRAPAY_SLUG,
  registerSupraPayMcpTools,
  registerV2SupraPayRoutes,
  payOperationByServedName,
  payOutputSchema,
  type PayOutput,
} from "./operations";
export {
  SUPRAPAY_HANDLERS,
  executeSupraPayTool,
  isSupraPayToolName,
  type SupraPayExecutionInput,
} from "./core/paymentOperations";

// FinHub residency (#7665 slice 2): owned finance logic resident
// here; consumers import the barrel only.
export * from "./adapters/createBillingCheckoutPorts";
export * from "./adapters/createCfpayChannelPorts";
export * from "./adapters/createCheckoutPorts";
export * from "./adapters/d1CfpayChannelAdapter";
export * from "./adapters/inMemoryCfpayChannelAdapter";
export * from "./adapters/inMemoryCheckoutAdapter";
export * from "./adapters/stripeBillingCheckoutAdapter";
export * from "./adapters/stripeCheckoutAdapter";
export * from "./adapters/x402CheckoutAdapter";
export * from "./adapters/x402Networks";
export * from "./adapters/x402PaymentPath";
export * from "./adapters/x402Verifier";
export * from "./config/agenticPaymentsModes";
export * from "./config/paymentsFlowModes";
export * from "./core/agenticPayments";
export * from "./core/budget-guard";
export * from "./core/cfpayA2A";
export * from "./core/cfpayChannel";
export * from "./core/cfpayLedger";
export * from "./core/checkoutDisplay";
export * from "./core/checkoutPortErrors";
export * from "./core/checkoutPortGuard";
export * from "./core/draftOwners";
export * from "./core/ledger";
export * from "./core/meteredPaymentGate";
export * from "./core/paymentStrategies";
export * from "./core/payments";
export * from "./core/referralCredits";
export * from "./core/refundPaymentIntent";
export * from "./ports/billingCheckoutPorts";
export * from "./ports/cfpayChannelPorts";
export * from "./ports/checkoutPorts";
