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
  SUPRAPAY_MCP_TOOLS,
  SUPRAPAY_SLUG,
  registerSupraPayMcpTools,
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
export { registerV2SupraPayRoutes } from "./routes";
