/**
 * SupraSoc public surface — the ONE capability barrel
 * (docs/supra/suprahub.md §4: one barrel per capability,
 * implementation under src/supra/suprasoc/).
 *
 * Owner: BizHub (CBO). Structure created 2026-12-15 so every
 * capability has its folder defined (owner directive);
 * implementation lands with the owning lane's slices.
 * Consumers import via the barrel alias only;
 * no deep imports into capability internals.
 */
export { SUPRASOC_IDENTITY } from "./core/identity";
export {
  SUPRASOC_BIZCOPILOT_OPERATIONS,
  SUPRASOC_MCP_TOOL_METADATA,
  executeSupraSocBizCopilotTool,
  isSupraSocBizCopilotTool,
  registerSupraSocMcpTools,
} from "./doors/bizCopilotMcpTools";

export {
  registerSupraSocCommercialRoutes,
  SUPRASOC_COMMERCIAL_ROUTE_IDS,
} from "./doors/commercialRoutes"; // #7388 Phase B batch 1
// #7793 BIZ/TENANT slice: five operations defined once
// (defineDoor) generating api_soc_*/mcp_soc_* over core.
export {
  SUPRASOC_BIZ_MCP_TOOL_METADATA,
  SUPRASOC_DOOR_DEFINITIONS,
  SUPRASOC_DOOR_OPERATIONS,
  SUPRASOC_SLUG,
  executeSupraSocBizTool,
  isSupraSocBizTool,
  registerSupraSocBizMcpTools,
  registerV2SupraSocRoutes,
  socApiNameFor,
  socMcpNameFor,
  socOutputSchema,
  type SocDoorOperation,
  type SocMcpCaller,
  type SocOutput,
  type SupraSocDoorContext,
} from "./doors/operations";
export {
  BIZCOPILOT_TENANT_TOOL_ACTIONS,
  GetRevenueSummaryInputSchema,
  ManageCategoriesInputSchema,
  ManageExternalAdsInputSchema,
  ManageReferralsInputSchema,
  ManageTenantsInputSchema,
  buildIntent,
  getRevenueSummary,
  manageCategories,
  manageExternalAds,
  manageReferrals,
  manageTenants,
  type ManageTenantsInput,
  type ManageTenantsSeams,
  type SocDoorDeps,
} from "./core/bizService";
/** Seed areas (#7951): SupraReg seeding consumes through the barrel only. */
export { SEED_AREAS as SUPRASOC_SEED_AREAS } from "./seeds/index";

export {
  applyBankedExtensions,
  extendTrialSubscription,
  grantTrialExtension,
  renderShareMessage,
  trialExtensionSummary,
  type GrantOutcome,
  type GrantTrialExtensionResult,
  type TrialExtensionDeps,
} from "./core/referralTrialExtensions"; // #8954 residency: referral engine in SupraSoc home
