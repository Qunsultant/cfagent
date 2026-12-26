/**
 * @deprecated Superseded by SupraVia routeDispatch handler references + SupraReg capabilityBindings; SUPRASET_DOOR_ENTRY derived in SupraSet doors/operations.ts (#7827 item 6 / #7829, 2026-12-18).
 * Archived path-mirrored per gitops §22 / deprecation lifecycle;
 * zero callers both ways (no imports of this module remain in src/
 * or tests/, and it calls nothing). Never a fallback or bridge.
 */
/**
 * #7469 — SupraVia door catalogue: one zod schema feeding BOTH the
 * v2 Hono API (@hono/zod-openapi) and the MCP tool (@hono/mcp), so
 * the surfaces cannot drift (SW-40 API/MCP generation way).
 */
import { z } from "zod";

/** #7469: dispatch handler groups in load-bearing order (door catalogue; standalone so API/MCP surfaces stay light). */
export const SUPRAVIA_DISPATCH_GROUPS: readonly string[] = [
  "handleReportsRoutes",
  "handleMcpChatNlqRoutes",
  "handleSchemaRoutes",
  "handleAdsRevenueReferralsRoutes",
  "handleAuditRoutes",
  "handleIdResolveRoutes",
  "handleMeterRoutes",
  "handleDlqRoutes",
  "handleDataProviderRoutes",
  "handleEnrichmentRoutes",
  "handleWorkflowRunsRoutes",
  "handleKnowledgeCorpusRoutes",
  "handleSearchHubRoutes",
  "handleAutopilotRoutes",
  "handleMemoryResetRoutes",
  "handleReferralsAdsRoutes",
  "handlePaymentsRoutes",
  "handlePaymentAssuranceLiveRoutes",
  "handleAgenticPaymentsRoutes",
  "handlePlatformUsersRoutes",
  "handlePlatformTenantRoutes",
  "handlePlatformAccountRoutes",
  "handlePlatformChannelRoutes",
  "handlePremiumRoutes",
  "handleBrokerOptionsRoutes",
  "handleBrokerReadsRoutes",
  "handleBrokerRiskRoutes",
  "handleBrokerScreenRoutes",
  "handleBrokerConnectRoutes",
  "handleAccountBindingRoutes",
  "handleBrokerGateRoutes",
  "handleEtradeBrokerRoutes",
  "handleBrokerOrderRoutes",
  "handleTradingIntegrationsRoutes",
  "handleEtradeBrokerActivityRoutes",
  "handleOptionsProviderGateRoutes",
  "handleEtradeOptionsRoutes",
  "handleWatchlistsRoutes",
  "handleAlpacaTradingRoutes",
  "handleMarketDataQuoteResearchRoutes",
  "handleAlpacaMarketDataRoutes",
  "handleMarketDataCompareScreenRoutes",
  "handleScreenerResearchRoutes",
  "handleOpportunityHuntRoutes",
  "handleMaintenanceRoutes",
  "handleServiceUserRoutes",
  "handleDelegationRoutes",
  "handleAdminTenantQueueRoutes",
  "handleKvWipeRoutes",
  "handleDataLifecycleRoutes",
  "handleSchedulesRoutes",
  "handleStockCopilotRoutes",
  "handleCopilotChannelsRoutes",
];

export const SupraViaDoorCatalogueSchema = z.object({
  capability: z.literal("supravia"),
  alias: z.literal("@supra/via"),
  surfaces: z.array(z.enum(["api", "mcp"])),
  dispatchGroups: z.array(z.string()),
  dispatchGroupCount: z.number(),
});
export type SupraViaDoorCatalogue = z.infer<typeof SupraViaDoorCatalogueSchema>;

export function supraViaDoorCatalogue(): SupraViaDoorCatalogue {
  return SupraViaDoorCatalogueSchema.parse({
    capability: "supravia",
    alias: "@supra/via",
    surfaces: ["api", "mcp"],
    dispatchGroups: [...SUPRAVIA_DISPATCH_GROUPS],
    dispatchGroupCount: SUPRAVIA_DISPATCH_GROUPS.length,
  });
}

/** SupraReg registry entry (name -> module binding, SW-45 proposed). */
export const SUPRAVIA_REGISTRY_ENTRY = {
  name: "supravia",
  alias: "@supra/via",
  module: "src/supra/supravia/index.ts",
  surfaces: ["api", "mcp"],
} as const;

/**
 * SupraPub registry entry (#7579 slice 2, CTO confirmation
 * 2026-12-12): registered in the one door catalogue — no second
 * catalogue/registry. Operation schema lives with the capability
 * (src/supra/suprapub/doors/deliveryDoors.ts, supravia-SW-2).
 */
export const SUPRAPUB_REGISTRY_ENTRY = {
  name: "suprapub",
  alias: "@supra/pub",
  module: "src/supra/suprapub/index.ts",
  surfaces: ["api", "mcp", "generated-section"],
  // #7889: operations registered mechanically from the doors
  // registry (SUPRAPUB_OPERATION_REGISTRATIONS); the SupraExp
  // generated section renders this surface — no second generator.
  generatedSurface: "platform-admin:suprapub",
} as const;

/** SupraSet door registration (#7627): settings read/write doors,
 * one schema feeding REST + MCP (supravia-SW-2). */
export const SUPRASET_DOOR_ENTRY = {
  name: "supraset",
  alias: "@supra/set",
  module: "src/supra/supraset/index.ts",
  surfaces: ["api", "mcp"],
  doors: [
    { method: "GET", path: "/api/v2/set/settings/{family}", mcpTool: "set_settings_read" },
    { method: "POST", path: "/api/v2/set/settings/{family}", mcpTool: "set_settings_write" },
  ],
} as const;
