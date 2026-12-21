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
// #7793 BIZ/TENANT slice: one operations array deriving api_soc_*
// REST routes + mcp_soc_* MCP tools over the core biz service.
export * from "./doors/operations";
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
  type SocDoorContext,
} from "./core/bizService";
