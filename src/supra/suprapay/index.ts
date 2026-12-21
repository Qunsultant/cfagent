/**
 * SupraPay public surface — the ONE capability barrel
 * (docs/supra/suprahub.md §4: one barrel per capability,
 * implementation under src/supra/suprapay/).
 *
 * Owner: FinHub (CFO). Payment operations landed here in the
 * #7793 payment slice: core/paymentOperations.ts holds the one
 * implementation, doors/operations.ts the one operations array
 * generating the MCP tools + v2 API routes. Consumers import via
 * the barrel alias only; no deep imports into capability internals.
 */
export { SUPRAPAY_IDENTITY } from "./core/identity";
export {
  SUPRAPAY_SLUG,
  SUPRAPAY_DOOR_OPERATIONS,
  SUPRAPAY_DOOR_CATALOGUE,
  SUPRAPAY_MCP_TOOL_METADATA,
  payOperationByServedName,
  registerSupraPayMcpTools,
  executeSupraPayApiOperation,
  payOutputSchema,
  type PayDoorOperation,
  type PayOutput,
  type SupraPayCaller,
} from "./doors/operations";
export {
  SUPRAPAY_HANDLERS,
  isSupraPayToolName,
  executeSupraPayTool,
  executeDraftPayment,
  executeConfirmPaymentDraft,
  executeGetPaymentGateways,
  executeGetTransactions,
  executePaidOptionsScreener,
  executePaidMarketResearch,
  executeAgenticWalletStatus,
  executeCheckPaymentBudget,
  executeGetPaymentBudget,
  executeGetPaymentsOverview,
  type SupraPayExecutionInput,
} from "./core/paymentOperations";
