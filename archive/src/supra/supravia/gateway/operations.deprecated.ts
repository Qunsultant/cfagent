// @deprecated superseded-by: scripts/generate/operations/generate-operations.mjs (superseded delta from #8072 preserved path-mirrored zero-live, #7793)
/**
 * #7469/#7793 — SupraVia gateway operations: dispatch groups and
 * registry entries in the gateway home (moved from gatewayCatalogue.ts;
 * no catalogue file between a definition and its gateway). One zod
 * schema feeds BOTH the v2 Hono API and the MCP tool so the
 * surfaces cannot drift (SW-40 API/MCP generation way).
 */
import { z } from "zod";

/** #7469: dispatch handler groups in load-bearing order (gateway catalogue; standalone so API/MCP surfaces stay light). */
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
  "handleOrchestratorMigrationRoutes",
  "handleSchedulesRoutes",
  "handleStockCopilotRoutes",
  "handleCopilotChannelsRoutes"
];

export const SupraViaGatewayCatalogueSchema = z.object({
  capability: z.literal("supravia"),
  alias: z.literal("@supra/via"),
  surfaces: z.array(z.enum(["api", "mcp"])),
  dispatchGroups: z.array(z.string()),
  dispatchGroupCount: z.number(),
});
export type SupraViaGatewayCatalogue = z.infer<typeof SupraViaGatewayCatalogueSchema>;

export function supraViaGatewayCatalogue(): SupraViaGatewayCatalogue {
  return SupraViaGatewayCatalogueSchema.parse({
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
 * 2026-12-12): registered here — no second catalogue/registry. Operation schema lives with the capability
 * (src/supra/suprapub/gateway/deliveryGateways.ts, supravia-SW-2).
 */
export const SUPRAPUB_REGISTRY_ENTRY = {
  name: "suprapub",
  alias: "@supra/pub",
  module: "src/supra/suprapub/index.ts",
  surfaces: ["api", "mcp"],
} as const;

/** SupraSet gateway registration (#7627): settings read/write gateway,
 * one schema feeding REST + MCP (supravia-SW-2). */
export const SUPRASET_GATEWAY_ENTRY = {
  name: "supraset",
  alias: "@supra/set",
  module: "src/supra/supraset/index.ts",
  surfaces: ["api", "mcp"],
  gateway: [
    { method: "GET", path: "/api/v2/set/settings/{family}", mcpTool: "set_settings_read" },
    { method: "POST", path: "/api/v2/set/settings/{family}", mcpTool: "set_settings_write" },
  ],
} as const;
