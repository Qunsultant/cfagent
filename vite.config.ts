import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { TEST_TIMEOUTS } from "./config/timeouts";

const configPath = (relativePath: string) => fileURLToPath(new URL(relativePath, import.meta.url));

function rawSqlPlugin() {
  return {
    name: "raw-sql-loader",
    enforce: "pre" as const,
    transform(code: string, id: string) {
      if (!id.split("?")[0].endsWith(".sql")) return null;
      return {
        code: `export default ${JSON.stringify(code)};`,
        map: null,
      };
    },
  };
}

export default defineConfig({
  plugins: [rawSqlPlugin(), react()],
  define: {
    // Issue #3891 — build marker: the short commit sha this bundle was
    // built from. main.tsx exposes it on window.__BUILD_COMMIT__ so
    // post-deploy QA can prove the live bundle is the one this deploy
    // built (a stale deploy serves an older sha). Locally, with no
    // GITHUB_SHA in the environment, it is "dev".
    __BUILD_COMMIT__: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 8) ?? "dev"),
  },
  build: {
    outDir: "dist",
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      // mppx/server is node-only (imports node:util) and is only ever loaded
      // lazily inside server-side MPP payment flows (see
      // src/services/agenticPayments.ts). Keep it out of the browser bundle;
      // the worker build (wrangler/esbuild) ignores this config and bundles
      // it normally. (Issue #290: the trading boundary index is imported by
      // client code, which would otherwise drag mppx into the client graph.)
      // The mppx root is external for the same reason: Credential.fromRequest
      // is loaded lazily from it in the same flows (issue #700).
      external: ["mppx/server", "mppx", /^cloudflare:/],
    },
  },
  resolve: {
    alias: [
      {
        find: /^(\.\/|\.\.\/.*\/)TradeExecutionPreview$/,
        replacement: configPath("./src/client/TradeExecutionPreview.tsx"),
      },
      {
        find: /^(\.\/|\.\.\/.*\/)tradeExecutionPreview$/,
        replacement: configPath("./src/client/tradeExecutionPreview.ts"),
      },
      {
        find: /^(\.\/|\.\.\/.*\/)SchedulesHome$/,
        replacement: configPath("./src/client/SchedulesHome.tsx"),
      },
      {
        find: /^(\.\/|\.\.\/.*\/)schedulesHome$/,
        replacement: configPath("./src/client/schedulesHome.ts"),
      },
      {
        find: "@supra/via/gateway",
        replacement: configPath("./src/supra/supravia/gateway/index.ts"),
      },
      {
        find: "@supra/via/door-identity",
        replacement: configPath("./src/supra/supravia/core/doorIdentity.ts"),
      },
      {
        find: "@supra/via/path-grammar",
        replacement: configPath("./src/supra/supravia/gateway/pathGrammar.ts"),
      },
      {
        find: "@supra/via/define-operation",
        replacement: configPath("./src/supra/supravia/gateway/defineOperation.ts"),
      },
      {
        find: "@supra/via/a2a-projection",
        replacement: configPath("./src/supra/supravia/gateway/registerA2aOperations.ts"),
      },
      {
        find: "@supra/via/copilot-ports",
        replacement: configPath("./src/supra/supravia/core/copilotPorts.ts"),
      },
      {
        find: "@supra/tik/callbacks",
        replacement: configPath("./src/supra/supratik/core/callbackSurface.ts"),
      },
      {
        find: "@supra/res/scheduled",
        replacement: configPath("./src/supra/suprares/core/scheduledSurface.ts"),
      },
      {
        find: "@supra/res/scheduled-handlers",
        replacement: configPath("./src/supra/suprares/core/scheduledHandlersSurface.ts"),
      },
      {
        find: "@supra/flo/gateway-operations",
        replacement: configPath("./src/supra/supraflo/core/gatewaySurface.ts"),
      },
      {
        find: "@supra/flo/workflows/stock-screen-planner",
        replacement: configPath("./src/supra/supraflo/workflows/stockScreenPlanner.ts"),
      },
      {
        find: "@supra/flo/workflows/stock-screen-spec-types",
        replacement: configPath("./src/supra/supraflo/workflows/stockScreenSpecTypes.ts"),
      },
      {
        find: "@supra/flo/workflows/research-screen-engine",
        replacement: configPath("./src/supra/supraflo/workflows/researchScreenEngine.ts"),
      },
      {
        find: "@supra/flo/workflows/screener-workflow-routes",
        replacement: configPath("./src/supra/supraflo/workflows/screenerWorkflowRoutes.ts"),
      },
      {
        find: "@supra/flo/workflows/screen-execution-broker",
        replacement: configPath("./src/supra/supraflo/workflows/screenExecutionBroker.ts"),
      },
      {
        find: "@supra/flo/workflows/run-stock-screen",
        replacement: configPath("./src/supra/supraflo/workflows/runStockScreenViaEngine.ts"),
      },
      {
        find: "@supra/flo/workflows/run-goal-screen",
        replacement: configPath("./src/supra/supraflo/workflows/runGoalScreenViaEngine.ts"),
      },
      {
        find: "@supra/flo/workflows/screen-run-finalize",
        replacement: configPath("./src/supra/supraflo/workflows/screenRunFinalize.ts"),
      },
      {
        find: "@supra/flo/workflows/stock-screen-run-spec",
        replacement: configPath("./src/supra/supraflo/workflows/stockScreenRunSpec.ts"),
      },
      {
        find: "@supra/flo/workflows/options-screen-engine",
        replacement: configPath("./src/supra/supraflo/workflows/optionsScreenEngine.ts"),
      },
      {
        find: "@supra/flo/workflows/broker-chain-source",
        replacement: configPath("./src/supra/supraflo/workflows/brokerChainSourceResidency.ts"),
      },
      {
        find: "@supra/flo/workflows/pareto-frontier",
        replacement: configPath("./src/supra/supraflo/workflows/paretoFrontier.ts"),
      },
      {
        find: "@supra/via/chat-await-budget",
        replacement: configPath("./src/supra/supravia/config/chatAwaitBudget.ts"),
      },
      {
        find: "@supra/res/screener-ports",
        replacement: configPath("./src/supra/suprares/ports/screenerPorts.ts"),
      },
      {
        find: "@supra/reg/stock-screen-providers",
        replacement: configPath("./src/supra/suprareg/client/stockScreenProviders.ts"),
      },
      {
        find: "@supra/exe/scheduled",
        replacement: configPath("./src/supra/supraexe/core/scheduledTokenRenewal.ts"),
      },
      {
        find: "@supra/exp/reply-completeness",
        replacement: configPath("./src/supra/supraexp/core/replyCompleteness.ts"),
      },
      {
        find: "@supra/kno/skill-packs",
        replacement: configPath("./src/supra/suprakno/core/skillPacks.ts"),
      },
      {
        find: "@supra/via",
        replacement: configPath("./src/supra/supravia/index.ts"),
      },
      {
        find: "@supra/tap/doors",
        replacement: configPath("./src/supra/supratap/doors/index.ts"),
      },
      {
        find: "@supra/tap/registry",
        replacement: configPath("./src/supra/supratap/feed/registry.ts"),
      },
      {
        find: "@supra/tap/brokers/alpaca",
        replacement: configPath("./src/supra/supratap/adapters/brokers/alpaca/index.ts"),
      },
      {
        find: "@supra/tap/seed-definitions",
        replacement: configPath("./src/supra/supratap/seeds/definitions.ts"),
      },
      {
        find: "@supra/tap/seeds",
        replacement: configPath("./src/supra/supratap/seeds/index.ts"),
      },
      {
        find: "@supra/tap/client",
        replacement: configPath("./src/supra/supratap/client.ts"),
      },
      {
        find: "@supra/tap",
        replacement: configPath("./src/supra/supratap/index.ts"),
      },
      {
        find: "@supra/flo/vocabulary",
        replacement: configPath("./src/supra/supraflo/seeds/vocabulary.ts"),
      },
      {
        find: "@supra/flo/vocabulary-seed",
        replacement: configPath("./src/supra/supraflo/seeds/vocabularySeed.ts"),
      },
      {
        find: "@supra/flo/client",
        replacement: configPath("./src/supra/supraflo/client.ts"),
      },
      {
        find: "@supra/flo/operations",
        replacement: configPath("./src/supra/supraflo/operations.ts"),
      },
      {
        find: "@supra/flo",
        replacement: configPath("./src/supra/supraflo/index.ts"),
      },
      {
        find: "@supra/exp/doors",
        replacement: configPath("./src/supra/supraexp/doors/index.ts"),
      },
      {
        find: "@supra/exp/config",
        replacement: configPath("./src/supra/supraexp/config/navConfigData.ts"),
      },
      {
        find: "@supra/exp/seeds",
        replacement: configPath("./src/supra/supraexp/seeds/index.ts"),
      },
      {
        find: "@supra/exp",
        replacement: configPath("./src/supra/supraexp/index.ts"),
      },
      {
        find: "@supra/res/client",
        replacement: configPath("./src/supra/suprares/client/index.ts"),
      },
      {
        find: "@supra/res/taxonomy",
        replacement: configPath("./src/supra/suprares/taxonomy/index.ts"),
      },
      {
        find: "@supra/res/research-publish",
        replacement: configPath("./src/supra/suprares/adapters/researchPublish.ts"),
      },
      {
        find: "@supra/res/research-schedule",
        replacement: configPath("./src/supra/suprares/adapters/researchScheduleRun.ts"),
      },
      {
        find: "@supra/res/doors",
        replacement: configPath("./src/supra/suprares/doors/index.ts"),
      },
      {
        find: "@supra/res",
        replacement: configPath("./src/supra/suprares/index.ts"),
      },
      {
        find: "@supra/rsi",
        replacement: configPath("./src/supra/suprarsi/index.ts"),
      },
      {
        find: "@supra/ivv",
        replacement: configPath("./src/supra/supraivv/index.ts"),
      },
      {
        find: "@supra/srv",
        replacement: configPath("./src/supra/suprasrv/index.ts"),
      },
      {
        find: "@supra/ops",
        replacement: configPath("./src/supra/supraops/index.ts"),
      },
      {
        find: "@supra/kit",
        replacement: configPath("./src/supra/suprakit/index.ts"),
      },
      {
        find: "@supra/pub/doors",
        replacement: configPath("./src/supra/suprapub/doors/deliveryDoors.ts"),
      },
      {
        find: "@supra/pub/edge",
        replacement: configPath("./src/supra/suprapub/doors/webhookDoors.ts"),
      },
      {
        find: "@supra/pub/delivery",
        replacement: configPath("./src/supra/suprapub/doors/deliveryEntry.ts"),
      },
      {
        find: "@supra/pub/jobs",
        replacement: configPath("./src/supra/suprapub/doors/jobsEntry.ts"),
      },
      {
        find: "@supra/pub/research",
        replacement: configPath("./src/supra/suprapub/doors/researchEntry.ts"),
      },
      {
        find: "@supra/pub/report",
        replacement: configPath("./src/supra/suprapub/doors/reportEntry.ts"),
      },
      {
        find: "@supra/pub/brief",
        replacement: configPath("./src/supra/suprapub/ports/briefEntry.ts"),
      },
      {
        find: "@supra/pub/screen",
        replacement: configPath("./src/supra/suprapub/doors/screenEntry.ts"),
      },
      {
        find: "@supra/pub/client",
        replacement: configPath("./src/supra/suprapub/client/clientEntry.ts"),
      },
      {
        find: "@supra/pub",
        replacement: configPath("./src/supra/suprapub/index.ts"),
      },
      {
        find: "@supra/tik/data-ports",
        replacement: configPath("./src/supra/supratik/dataPorts.ts"),
      },
      {
        find: "@supra/tik/config/catalogue",
        replacement: configPath("./src/supra/supratik/config/catalogue.ts"),
      },
      {
        find: "@supra/tik/config",
        replacement: configPath("./src/supra/supratik/config/index.ts"),
      },
      {
        find: "@supra/tik/seeds",
        replacement: configPath("./src/supra/supratik/seeds/index.ts"),
      },
      {
        find: "@supra/tik",
        replacement: configPath("./src/supra/supratik/index.ts"),
      },
      {
        find: "@supra/rec/ports",
        replacement: configPath("./src/supra/suprarec/ports/index.ts"),
      },
      {
        find: "@supra/rec",
        replacement: configPath("./src/supra/suprarec/index.ts"),
      },
      {
        find: "@supra/reg/client",
        replacement: configPath("./src/supra/suprareg/client/index.ts"),
      },
      {
        find: "@supra/reg/seeding",
        replacement: configPath("./src/supra/suprareg/seeding/index.ts"),
      },
      {
        find: "@supra/reg/operations",
        replacement: configPath("./src/supra/suprareg/catalogue/operationCatalogue.ts"),
      },
      {
        find: "@supra/reg/catalogue",
        replacement: configPath("./src/supra/suprareg/catalogue/vocabulary.ts"),
      },
      {
        find: "@supra/reg/providers",
        replacement: configPath("./src/supra/suprareg/client/stockScreenProviders.ts"),
      },
      {
        find: "@supra/reg",
        replacement: configPath("./src/supra/suprareg/index.ts"),
      },
      {
        find: "@supra/set/client",
        replacement: configPath("./src/supra/supraset/client.ts"),
      },
      {
        find: "@supra/set/flags",
        replacement: configPath("./src/supra/supraset/flags.ts"),
      },
      {
        find: "@supra/set",
        replacement: configPath("./src/supra/supraset/index.ts"),
      },
      {
        find: "@supra/lin",
        replacement: configPath("./src/supra/supralin/index.ts"),
      },
      {
        find: "@supra/who",
        replacement: configPath("./src/supra/suprawho/index.ts"),
      },
      {
        find: "@supra/rev",
        replacement: configPath("./src/supra/suprarev/index.ts"),
      },
      {
        find: "@supra/mkt/seeds",
        replacement: configPath("./src/supra/supramkt/seeds/index.ts"),
      },
      {
        find: "@supra/mkt",
        replacement: configPath("./src/supra/supramkt/index.ts"),
      },
      {
        find: "@supra/soc/seeds",
        replacement: configPath("./src/supra/suprasoc/seeds/index.ts"),
      },
      {
        find: "@supra/soc",
        replacement: configPath("./src/supra/suprasoc/index.ts"),
      },
      {
        find: "@supra/pay/seeds",
        replacement: configPath("./src/supra/suprapay/seeds/index.ts"),
      },
      {
        find: "@supra/pay",
        replacement: configPath("./src/supra/suprapay/index.ts"),
      },
      {
        find: "@supra/sub/seeds",
        replacement: configPath("./src/supra/suprasub/seeds/index.ts"),
      },
      {
        find: "@supra/sub/tier-plans",
        replacement: configPath("./src/supra/suprasub/seeds/tierPlans.ts"),
      },
      {
        find: "@supra/sub",
        replacement: configPath("./src/supra/suprasub/index.ts"),
      },
      {
        find: "@supra/sku/seeds",
        replacement: configPath("./src/supra/suprasku/seeds/index.ts"),
      },
      {
        find: "@supra/sku",
        replacement: configPath("./src/supra/suprasku/index.ts"),
      },
      {
        find: "@supra/sec/authz/mcpPermissionPorts",
        replacement: configPath("./src/supra/suprasec/core/authz/mcpPermissionPorts.ts"),
      },
      {
        find: "@supra/sec/doors/authPublicRoutes",
        replacement: configPath("./src/supra/suprasec/doors/authPublicRoutes.ts"),
      },
      {
        find: "@supra/sec/doors/callerMiddleware",
        replacement: configPath("./src/supra/suprasec/doors/callerMiddleware.ts"),
      },
      {
        find: "@supra/sec/doors/commercialRoutes",
        replacement: configPath("./src/supra/suprasec/doors/commercialRoutes.ts"),
      },
      {
        find: "@supra/sec/doors/resolveApiCaller",
        replacement: configPath("./src/supra/suprasec/doors/resolveApiCaller.ts"),
      },
      {
        find: "@supra/sec/doors/callerCarrier",
        replacement: configPath("./src/supra/suprasec/doors/callerCarrier.ts"),
      },
      {
        find: "@supra/sec/doors/identityRoutes",
        replacement: configPath("./src/supra/suprasec/doors/identityRoutes.ts"),
      },
      {
        find: "@supra/sec/doors/platformUsers",
        replacement: configPath("./src/supra/suprasec/doors/platformUsers.ts"),
      },
      {
        find: "@supra/sec/doors/authHandlers",
        replacement: configPath("./src/supra/suprasec/doors/authHandlers.ts"),
      },
      {
        find: "@supra/sec/doors/delegations",
        replacement: configPath("./src/supra/suprasec/doors/delegations.ts"),
      },
      {
        find: "@supra/sec/doors/oauthRoutes",
        replacement: configPath("./src/supra/suprasec/doors/oauthRoutes.ts"),
      },
      {
        find: "@supra/sec/doors/securitySettingsRoutes",
        replacement: configPath("./src/supra/suprasec/doors/securitySettingsRoutes.ts"),
      },
      {
        find: "@supra/sec/doors/serviceUser",
        replacement: configPath("./src/supra/suprasec/doors/serviceUser.ts"),
      },
      {
        find: "@supra/sec/doors/iaaaRoutes",
        replacement: configPath("./src/supra/suprasec/doors/iaaaRoutes.ts"),
      },
      {
        find: "@supra/sec/doors/auth",
        replacement: configPath("./src/supra/suprasec/doors/auth.ts"),
      },
      {
        find: "@supra/sec/adapters/d1CredentialAdapter",
        replacement: configPath("./src/supra/suprasec/adapters/d1CredentialAdapter.ts"),
      },
      {
        find: "@supra/sec/adapters/d1SlackLinkAdapter",
        replacement: configPath("./src/supra/suprasec/adapters/d1SlackLinkAdapter.ts"),
      },
      {
        find: "@supra/sec/ports/slackLinkPorts",
        replacement: configPath("./src/supra/suprasec/ports/slackLinkPorts.ts"),
      },
      {
        find: "@supra/sec/doors/sechubClient",
        replacement: configPath("./src/supra/suprasec/doors/sechubClient.ts"),
      },
      {
        find: "@supra/sec/doors/securitySettingsRoutes",
        replacement: configPath("./src/supra/suprasec/doors/securitySettingsRoutes.ts"),
      },
      {
        find: "@supra/sec/seedingDispatch.ts/seedingDispatch",
        replacement: configPath("./src/supra/suprasec/core/seedingDispatch.ts"),
      },
      {
        find: "@supra/sec/membership/storeOperatorMigration",
        replacement: configPath("./src/supra/suprasec/core/membership/storeOperatorMigration.ts"),
      },
      {
        find: "@supra/sec/doors/commercialExecutionContext",
        replacement: configPath("./src/supra/suprasec/doors/commercialExecutionContext.ts"),
      },
      {
        find: "@supra/sec/throttle/promptInjectionSanitize",
        replacement: configPath("./src/supra/suprasec/core/throttle/promptInjectionSanitize.ts"),
      },
      {
        find: "@supra/sec/authz/iaaaPermissionDenialStore",
        replacement: configPath("./src/supra/suprasec/core/authz/iaaaPermissionDenialStore.ts"),
      },
      {
        find: "@supra/sec/doors/platformContextInvalidate",
        replacement: configPath("./src/supra/suprasec/doors/platformContextInvalidate.ts"),
      },
      {
        find: "@supra/sec/throttle/sessionQuotaResilience",
        replacement: configPath("./src/supra/suprasec/core/throttle/sessionQuotaResilience.ts"),
      },
      {
        find: "@supra/sec/identity/backgroundAttribution",
        replacement: configPath("./src/supra/suprasec/core/identity/backgroundAttribution.ts"),
      },
      {
        find: "@supra/sec/membership/iaaaLifecycleWiring",
        replacement: configPath("./src/supra/suprasec/core/membership/iaaaLifecycleWiring.ts"),
      },
      {
        find: "@supra/sec/membership/iaaaMembershipStore",
        replacement: configPath("./src/supra/suprasec/core/membership/iaaaMembershipStore.ts"),
      },
      {
        find: "@supra/sec/identity/brokerTokenRejection",
        replacement: configPath("./src/supra/suprasec/core/identity/brokerTokenRejection.ts"),
      },
      {
        find: "@supra/sec/membership/bootstrapProposals",
        replacement: configPath("./src/supra/suprasec/core/membership/bootstrapProposals.ts"),
      },
      {
        find: "@supra/sec/membership/iaaaAccessRequests",
        replacement: configPath("./src/supra/suprasec/core/membership/iaaaAccessRequests.ts"),
      },
      {
        find: "@supra/sec/membership/tenantQueueMapping",
        replacement: configPath("./src/supra/suprasec/core/membership/tenantQueueMapping.ts"),
      },
      {
        find: "@supra/sec/doors/doRoutePlatformContext",
        replacement: configPath("./src/supra/suprasec/doors/doRoutePlatformContext.ts"),
      },
      {
        find: "@supra/sec/identity/payerWalletIdentity",
        replacement: configPath("./src/supra/suprasec/core/identity/payerWalletIdentity.ts"),
      },
      {
        find: "@supra/sec/membership/iaaaAutoProvision",
        replacement: configPath("./src/supra/suprasec/core/membership/iaaaAutoProvision.ts"),
      },
      {
        find: "@supra/sec/sessions/iaaaSessionActivity",
        replacement: configPath("./src/supra/suprasec/core/sessions/iaaaSessionActivity.ts"),
      },
      {
        find: "@supra/sec/sessions/iaaaSessionRegistry",
        replacement: configPath("./src/supra/suprasec/core/sessions/iaaaSessionRegistry.ts"),
      },
      {
        find: "@supra/sec/throttle/outboundRateLimiter",
        replacement: configPath("./src/supra/suprasec/core/throttle/outboundRateLimiter.ts"),
      },
      {
        find: "@supra/sec/adapters/d1GenesisMarkerKv",
        replacement: configPath("./src/supra/suprasec/adapters/d1GenesisMarkerKv.ts"),
      },
      {
        find: "@supra/sec/identity/appleClientSecret",
        replacement: configPath("./src/supra/suprasec/core/identity/appleClientSecret.ts"),
      },
      {
        find: "@supra/sec/sessions/iaaaLoggedInUsers",
        replacement: configPath("./src/supra/suprasec/core/sessions/iaaaLoggedInUsers.ts"),
      },
      {
        find: "@supra/sec/audit/attributionEnvelope",
        replacement: configPath("./src/supra/suprasec/core/audit/attributionEnvelope.ts"),
      },
      {
        find: "@supra/sec/doors/workerErrorBoundary",
        replacement: configPath("./src/supra/suprasec/doors/workerErrorBoundary.ts"),
      },
      {
        find: "@supra/sec/identity/etradeTokenCache",
        replacement: configPath("./src/supra/suprasec/core/identity/etradeTokenCache.ts"),
      },
      {
        find: "@supra/sec/identity/iaaaStaleCleanup",
        replacement: configPath("./src/supra/suprasec/core/identity/iaaaStaleCleanup.ts"),
      },
      {
        find: "@supra/sec/identity/idpProfileAccess",
        replacement: configPath("./src/supra/suprasec/core/identity/idpProfileAccess.ts"),
      },
      {
        find: "@supra/sec/membership/grantProposals",
        replacement: configPath("./src/supra/suprasec/core/membership/grantProposals.ts"),
      },
      {
        find: "@supra/sec/throttle/userRequestQuota",
        replacement: configPath("./src/supra/suprasec/core/throttle/userRequestQuota.ts"),
      },
      {
        find: "@supra/sec/doors/iaaaGithubEndToEnd",
        replacement: configPath("./src/supra/suprasec/doors/iaaaGithubEndToEnd.ts"),
      },
      {
        find: "@supra/sec/identity/emailPrincipals",
        replacement: configPath("./src/supra/suprasec/core/identity/emailPrincipals.ts"),
      },
      {
        find: "@supra/sec/identity/identityBinding",
        replacement: configPath("./src/supra/suprasec/core/identity/identityBinding.ts"),
      },
      {
        find: "@supra/sec/identity/identityDisplay",
        replacement: configPath("./src/supra/suprasec/core/identity/identityDisplay.ts"),
      },
      {
        find: "@supra/sec/identity/serviceIdentity",
        replacement: configPath("./src/supra/suprasec/core/identity/serviceIdentity.ts"),
      },
      {
        find: "@supra/sec/membership/iaaaBootstrap",
        replacement: configPath("./src/supra/suprasec/core/membership/iaaaBootstrap.ts"),
      },
      {
        find: "@supra/sec/sessions/iaaaEnforcement",
        replacement: configPath("./src/supra/suprasec/core/sessions/iaaaEnforcement.ts"),
      },
      {
        find: "@supra/sec/sessions/sessionRotation",
        replacement: configPath("./src/supra/suprasec/core/sessions/sessionRotation.ts"),
      },
      {
        find: "@supra/sec/throttle/csrf.deprecated",
        replacement: configPath("./src/supra/suprasec/core/throttle/csrf.deprecated.ts"),
      },
      {
        find: "@supra/sec/throttle/webhookSecurity",
        replacement: configPath("./src/supra/suprasec/core/throttle/webhookSecurity.ts"),
      },
      {
        find: "@supra/sec/authz/permissionDenials",
        replacement: configPath("./src/supra/suprasec/core/authz/permissionDenials.ts"),
      },
      {
        find: "@supra/sec/authz/revocationTargets",
        replacement: configPath("./src/supra/suprasec/core/authz/revocationTargets.ts"),
      },
      {
        find: "@supra/sec/authz/runRevocationGate",
        replacement: configPath("./src/supra/suprasec/core/authz/runRevocationGate.ts"),
      },
      {
        find: "@supra/sec/authz/storeOperatorGate",
        replacement: configPath("./src/supra/suprasec/core/authz/storeOperatorGate.ts"),
      },
      {
        find: "@supra/sec/config/idpProfileConfig",
        replacement: configPath("./src/supra/suprasec/config/idpProfileConfig.ts"),
      },
      {
        find: "@supra/sec/doors/apiRequestContext",
        replacement: configPath("./src/supra/suprasec/doors/apiRequestContext.ts"),
      },
      {
        find: "@supra/sec/doors/iaaaAdminOverview",
        replacement: configPath("./src/supra/suprasec/doors/iaaaAdminOverview.ts"),
      },
      {
        find: "@supra/sec/audit/storageRetention",
        replacement: configPath("./src/supra/suprasec/core/audit/storageRetention.ts"),
      },
      {
        find: "@supra/sec/crypto/fieldEncryption",
        replacement: configPath("./src/supra/suprasec/core/crypto/fieldEncryption.ts"),
      },
      {
        find: "@supra/sec/doors/executionContext",
        replacement: configPath("./src/supra/suprasec/doors/executionContext.ts"),
      },
      {
        find: "@supra/sec/identity/iaaaMigration",
        replacement: configPath("./src/supra/suprasec/core/identity/iaaaMigration.ts"),
      },
      {
        find: "@supra/sec/identity/idpAttributes",
        replacement: configPath("./src/supra/suprasec/core/identity/idpAttributes.ts"),
      },
      {
        find: "@supra/sec/identity/serviceTokens",
        replacement: configPath("./src/supra/suprasec/core/identity/serviceTokens.ts"),
      },
      {
        find: "@supra/sec/sessions/sessionPolicy",
        replacement: configPath("./src/supra/suprasec/core/sessions/sessionPolicy.ts"),
      },
      {
        find: "@supra/sec/throttle/webhookReplay",
        replacement: configPath("./src/supra/suprasec/core/throttle/webhookReplay.ts"),
      },
      {
        find: "@supra/sec/authz/policyProposals",
        replacement: configPath("./src/supra/suprasec/core/authz/policyProposals.ts"),
      },
      {
        find: "@supra/sec/authz/serviceDispatch",
        replacement: configPath("./src/supra/suprasec/core/authz/serviceDispatch.ts"),
      },
      {
        find: "@supra/sec/doors/platformContext",
        replacement: configPath("./src/supra/suprasec/doors/platformContext.ts"),
      },
      {
        find: "@supra/sec/identity/iaaaLoginKey",
        replacement: configPath("./src/supra/suprasec/core/identity/iaaaLoginKey.ts"),
      },
      {
        find: "@supra/sec/identity/oidcProvider",
        replacement: configPath("./src/supra/suprasec/core/identity/oidcProvider.ts"),
      },
      {
        find: "@supra/sec/identity/returnTarget",
        replacement: configPath("./src/supra/suprasec/core/identity/returnTarget.ts"),
      },
      {
        find: "@supra/sec/membership/grantRules",
        replacement: configPath("./src/supra/suprasec/core/membership/grantRules.ts"),
      },
      {
        find: "@supra/sec/membership/roleGrants",
        replacement: configPath("./src/supra/suprasec/core/membership/roleGrants.ts"),
      },
      {
        find: "@supra/sec/sessions/sessionCache",
        replacement: configPath("./src/supra/suprasec/core/sessions/sessionCache.ts"),
      },
      {
        find: "@supra/sec/audit/iaaaAuditStore",
        replacement: configPath("./src/supra/suprasec/core/audit/iaaaAuditStore.ts"),
      },
      {
        find: "@supra/sec/config/sessionLimits",
        replacement: configPath("./src/supra/suprasec/config/sessionLimits.ts"),
      },
      {
        find: "@supra/sec/doors/mcpToolContext",
        replacement: configPath("./src/supra/suprasec/doors/mcpToolContext.ts"),
      },
      {
        find: "@supra/sec/identity/authOutcome",
        replacement: configPath("./src/supra/suprasec/core/identity/authOutcome.ts"),
      },
      {
        find: "@supra/sec/identity/etradeOAuth",
        replacement: configPath("./src/supra/suprasec/core/identity/etradeOAuth.ts"),
      },
      {
        find: "@supra/sec/identity/githubOAuth",
        replacement: configPath("./src/supra/suprasec/core/identity/githubOAuth.ts"),
      },
      {
        find: "@supra/sec/identity/oauthClient",
        replacement: configPath("./src/supra/suprasec/core/identity/oauthClient.ts"),
      },
      {
        find: "@supra/sec/identity/publicOAuth",
        replacement: configPath("./src/supra/suprasec/core/identity/publicOAuth.ts"),
      },
      {
        find: "@supra/sec/membership/lifecycle",
        replacement: configPath("./src/supra/suprasec/core/membership/lifecycle.ts"),
      },
      {
        find: "@supra/sec/registry.ts/registry",
        replacement: configPath("./src/supra/suprasec/registry.ts"),
      },
      {
        find: "@supra/sec/throttle/rateLimiter",
        replacement: configPath("./src/supra/suprasec/core/throttle/rateLimiter.ts"),
      },
      {
        find: "@supra/sec/audit/iaaaAuthAudit",
        replacement: configPath("./src/supra/suprasec/core/audit/iaaaAuthAudit.ts"),
      },
      {
        find: "@supra/sec/authz/authorization",
        replacement: configPath("./src/supra/suprasec/core/authz/authorization.ts"),
      },
      {
        find: "@supra/sec/authz/stepUpActions",
        replacement: configPath("./src/supra/suprasec/core/authz/stepUpActions.ts"),
      },
      {
        find: "@supra/sec/crypto/tokenService",
        replacement: configPath("./src/supra/suprasec/core/crypto/tokenService.ts"),
      },
      {
        find: "@supra/sec/identity/oauth2Core",
        replacement: configPath("./src/supra/suprasec/core/identity/oauth2Core.ts"),
      },
      {
        find: "@supra/sec/sessions/sessionCap",
        replacement: configPath("./src/supra/suprasec/core/sessions/sessionCap.ts"),
      },
      {
        find: "@supra/sec/adapters/d1AliasKv",
        replacement: configPath("./src/supra/suprasec/adapters/d1AliasKv.ts"),
      },
      {
        find: "@supra/sec/adapters/envAdapter",
        replacement: configPath("./src/supra/suprasec/adapters/envAdapter.ts"),
      },
      {
        find: "@supra/sec/doors/staticAssets",
        replacement: configPath("./src/supra/suprasec/doors/staticAssets.ts"),
      },
      {
        find: "@supra/sec/identity/iaaaLogin",
        replacement: configPath("./src/supra/suprasec/core/identity/iaaaLogin.ts"),
      },
      {
        find: "@supra/sec/identity/ibkrOAuth",
        replacement: configPath("./src/supra/suprasec/core/identity/ibkrOAuth.ts"),
      },
      {
        find: "@supra/sec/identity/providers",
        replacement: configPath("./src/supra/suprasec/core/identity/providers.ts"),
      },
      {
        find: "@supra/sec/ports/envPort",
        replacement: configPath("./src/supra/suprasec/ports/envPort.ts"),
      },
      {
        find: "@supra/sec/ports/kvResilience",
        replacement: configPath("./src/supra/suprasec/ports/kvResilience.ts"),
      },
      {
        find: "@supra/sec/authz/agentAccess",
        replacement: configPath("./src/supra/suprasec/core/authz/agentAccess.ts"),
      },
      {
        find: "@supra/sec/authz/iaaaPdpSeam",
        replacement: configPath("./src/supra/suprasec/core/authz/iaaaPdpSeam.ts"),
      },
      {
        find: "@supra/sec/authz/obligations",
        replacement: configPath("./src/supra/suprasec/core/authz/obligations.ts"),
      },
      {
        find: "@supra/sec/doors/openapiSpec",
        replacement: configPath("./src/supra/suprasec/doors/openapiSpec.ts"),
      },
      {
        find: "@supra/sec/audit/auditChain",
        replacement: configPath("./src/supra/suprasec/core/audit/auditChain.ts"),
      },
      {
        find: "@supra/sec/authz/delegation",
        replacement: configPath("./src/supra/suprasec/core/authz/delegation.ts"),
      },
      {
        find: "@supra/sec/authz/pepGateway",
        replacement: configPath("./src/supra/suprasec/core/authz/pepGateway.ts"),
      },
      {
        find: "@supra/sec/identity/apiKeys",
        replacement: configPath("./src/supra/suprasec/core/identity/apiKeys.ts"),
      },
      {
        find: "@supra/sec/sessions/session",
        replacement: configPath("./src/supra/suprasec/core/sessions/session.ts"),
      },
      {
        find: "@supra/sec/audit/iaaaAudit",
        replacement: configPath("./src/supra/suprasec/core/audit/iaaaAudit.ts"),
      },
      {
        find: "@supra/sec/authz/iaaaGates",
        replacement: configPath("./src/supra/suprasec/core/authz/iaaaGates.ts"),
      },
      {
        find: "@supra/sec/ports/pdpPorts",
        replacement: configPath("./src/supra/suprasec/ports/pdpPorts.ts"),
      },
      {
        find: "@supra/sec/membership",
        replacement: configPath("./src/supra/suprasec/core/membership/index.ts"),
      },
      {
        find: "@supra/sec/adapters",
        replacement: configPath("./src/supra/suprasec/adapters/index.ts"),
      },
      {
        find: "@supra/sec/identity",
        replacement: configPath("./src/supra/suprasec/core/identity/index.ts"),
      },
      {
        find: "@supra/sec/sessions",
        replacement: configPath("./src/supra/suprasec/core/sessions/index.ts"),
      },
      {
        find: "@supra/sec/throttle",
        replacement: configPath("./src/supra/suprasec/core/throttle/index.ts"),
      },
      {
        find: "@supra/sec/config",
        replacement: configPath("./src/supra/suprasec/config/index.ts"),
      },
      {
        find: "@supra/sec/crypto",
        replacement: configPath("./src/supra/suprasec/core/crypto/index.ts"),
      },
      {
        find: "@supra/sec/audit",
        replacement: configPath("./src/supra/suprasec/core/audit/index.ts"),
      },
      {
        find: "@supra/sec/authz",
        replacement: configPath("./src/supra/suprasec/core/authz/index.ts"),
      },
      {
        find: "@supra/sec/doors",
        replacement: configPath("./src/supra/suprasec/doors/index.ts"),
      },
      {
        find: "@supra/sec/ports",
        replacement: configPath("./src/supra/suprasec/ports/index.ts"),
      },
      {
        find: "@supra/sec/seeds",
        replacement: configPath("./src/supra/suprasec/seeds/index.ts"),
      },
      {
        find: "@supra/sec",
        replacement: configPath("./src/supra/suprasec/index.ts"),
      },
      {
        find: "@supra/pod",
        replacement: configPath("./src/supra/suprapod/index.ts"),
      },
      {
        find: "@supra/pay/seeds",
        replacement: configPath("./src/supra/suprapay/seeds/index.ts"),
      },
      {
        find: "@supra/pay",
        replacement: configPath("./src/supra/suprapay/index.ts"),
      },
      {
        find: "@supra/sku/seeds",
        replacement: configPath("./src/supra/suprasku/seeds/index.ts"),
      },
      {
        find: "@supra/sku",
        replacement: configPath("./src/supra/suprasku/index.ts"),
      },
      {
        find: "@supra/que/client",
        replacement: configPath("./src/supra/supraque/client.ts"),
      },
      {
        find: "@supra/que/consumers",
        replacement: configPath("./src/supra/supraque/consumers.ts"),
      },
      {
        find: "@supra/que",
        replacement: configPath("./src/supra/supraque/index.ts"),
      },
      {
        find: "@supra/cap",
        replacement: configPath("./src/supra/supracap/index.ts"),
      },
      {
        find: "@supra/sim",
        replacement: configPath("./src/supra/suprasim/index.ts"),
      },
      {
        find: "@supra/box",
        replacement: configPath("./src/supra/suprabox/index.ts"),
      },
      {
        find: "@supra/kno/seeds",
        replacement: configPath("./src/supra/suprakno/seeds/index.ts"),
      },
      {
        find: "@supra/kno",
        replacement: configPath("./src/supra/suprakno/index.ts"),
      },
      {
        find: "@supra/rev",
        replacement: configPath("./src/supra/suprarev/index.ts"),
      },
      {
        find: "@supra/sub/seeds",
        replacement: configPath("./src/supra/suprasub/seeds/index.ts"),
      },
      {
        find: "@supra/sub/tier-plans",
        replacement: configPath("./src/supra/suprasub/seeds/tierPlans.ts"),
      },
      {
        find: "@supra/sub",
        replacement: configPath("./src/supra/suprasub/index.ts"),
      },
      {
        find: "@supra/soc/seeds",
        replacement: configPath("./src/supra/suprasoc/seeds/index.ts"),
      },
      {
        find: "@supra/soc",
        replacement: configPath("./src/supra/suprasoc/index.ts"),
      },
      {
        find: "@supra/mkt/seeds",
        replacement: configPath("./src/supra/supramkt/seeds/index.ts"),
      },
      {
        find: "@supra/mkt",
        replacement: configPath("./src/supra/supramkt/index.ts"),
      },
      {
        find: "@supra/exe/seeds",
        replacement: configPath("./src/supra/supraexe/seeds/index.ts"),
      },
      {
        find: "@supra/exe",
        replacement: configPath("./src/supra/supraexe/index.ts"),
      },
      {
        find: "@supra/syn",
        replacement: configPath("./src/supra/suprasyn/index.ts"),
      },
      {
        find: "@supra/pre",
        replacement: configPath("./src/supra/suprapre/index.ts"),
      },
      {
        find: "@supra/aud",
        replacement: configPath("./src/supra/supraaud/index.ts"),
      },
      {
        find: "@supra/doc/client/reports-surface",
        replacement: configPath("./src/supra/supradoc/client/SupraDocReportsSurface.tsx"),
      },
      {
        find: "@supra/doc/publish",
        replacement: configPath("./src/supra/supradoc/publish.ts"),
      },
      {
        find: "@supra/doc/client",
        replacement: configPath("./src/supra/supradoc/client/index.ts"),
      },
      {
        find: "@supra/doc/storage",
        replacement: configPath("./src/supra/supradoc/storage.ts"),
      },
      {
        find: "@supra/doc/seeds",
        replacement: configPath("./src/supra/supradoc/seeds/index.ts"),
      },
      {
        find: "@supra/doc",
        replacement: configPath("./src/supra/supradoc/index.ts"),
      },
      { find: "@", replacement: configPath("./src") },
    ],
  },
  // @ts-expect-error vitest configuration options
  test: {
    // Issue #7446 — the global default + hook budget come from the timeouts
    // catalogue (config/timeouts.ts), never a literal: the operator changes
    // them with TEST_TIMEOUT_DEFAULT_MS / TEST_TIMEOUT_HOOK_MS, no code edit.
    testTimeout: TEST_TIMEOUTS.defaultMs,
    hookTimeout: TEST_TIMEOUTS.hookMs,
    exclude: [
      "**/node_modules/**",
      "**/.git/**",
      "**/.worktrees/**",
      "dist/**",
      "tests/supra/supraivv/playwright/**",
      "archive/**",
    ],
    // #411: hermetic suite — block outbound fetch in tests by default;
    // suites stub the exact responses they need.
    setupFiles: ["./tests/netblock.setup.ts"],
    // `src/server.ts` exports Durable Object classes, so importing the Worker
    // under Node resolves `cloudflare:workers` — a scheme the ESM loader cannot
    // load. The stub only provides the base class; tests never instantiate one.
    alias: {
      "@supra/via/gateway": configPath("./src/supra/supravia/gateway/index.ts"),
      "@supra/via/door-identity": configPath("./src/supra/supravia/core/doorIdentity.ts"),
      "@supra/via/copilot-ports": configPath("./src/supra/supravia/core/copilotPorts.ts"),
      "@supra/tik/callbacks": configPath("./src/supra/supratik/core/callbackSurface.ts"),
      "@supra/res/scheduled": configPath("./src/supra/suprares/core/scheduledSurface.ts"),
      "@supra/res/scheduled-handlers": configPath(
        "./src/supra/suprares/core/scheduledHandlersSurface.ts",
      ),
      "@supra/flo/gateway-operations": configPath("./src/supra/supraflo/core/gatewaySurface.ts"),
      "@supra/flo/workflows/stock-screen-planner": configPath(
        "./src/supra/supraflo/workflows/stockScreenPlanner.ts",
      ),
      "@supra/flo/workflows/stock-screen-spec-types": configPath(
        "./src/supra/supraflo/workflows/stockScreenSpecTypes.ts",
      ),
      "@supra/flo/workflows/research-screen-engine": configPath(
        "./src/supra/supraflo/workflows/researchScreenEngine.ts",
      ),
      "@supra/flo/workflows/screener-workflow-routes": configPath(
        "./src/supra/supraflo/workflows/screenerWorkflowRoutes.ts",
      ),
      "@supra/flo/workflows/screen-execution-broker": configPath(
        "./src/supra/supraflo/workflows/screenExecutionBroker.ts",
      ),
      "@supra/flo/workflows/run-stock-screen": configPath(
        "./src/supra/supraflo/workflows/runStockScreenViaEngine.ts",
      ),
      "@supra/flo/workflows/run-goal-screen": configPath(
        "./src/supra/supraflo/workflows/runGoalScreenViaEngine.ts",
      ),
      "@supra/flo/workflows/screen-run-finalize": configPath(
        "./src/supra/supraflo/workflows/screenRunFinalize.ts",
      ),
      "@supra/flo/workflows/stock-screen-run-spec": configPath(
        "./src/supra/supraflo/workflows/stockScreenRunSpec.ts",
      ),
      "@supra/flo/workflows/options-screen-engine": configPath(
        "./src/supra/supraflo/workflows/optionsScreenEngine.ts",
      ),
      "@supra/flo/workflows/broker-chain-source": configPath(
        "./src/supra/supraflo/workflows/brokerChainSourceResidency.ts",
      ),
      "@supra/flo/workflows/pareto-frontier": configPath(
        "./src/supra/supraflo/workflows/paretoFrontier.ts",
      ),
      "@supra/via/chat-await-budget": configPath("./src/supra/supravia/config/chatAwaitBudget.ts"),
      "@supra/res/screener-ports": configPath("./src/supra/suprares/ports/screenerPorts.ts"),
      "@supra/reg/stock-screen-providers": configPath(
        "./src/supra/suprareg/client/stockScreenProviders.ts",
      ),
      "@supra/exe/scheduled": configPath("./src/supra/supraexe/core/scheduledTokenRenewal.ts"),
      "@supra/exp/reply-completeness": configPath("./src/supra/supraexp/core/replyCompleteness.ts"),
      "@supra/kno/skill-packs": configPath("./src/supra/suprakno/core/skillPacks.ts"),
      "@supra/via/gateway": configPath("./src/supra/supravia/gateway/index.ts"),
      "@supra/via/path-grammar": configPath("./src/supra/supravia/gateway/pathGrammar.ts"),
      "@supra/via/define-operation": configPath("./src/supra/supravia/gateway/defineOperation.ts"),
      "@supra/via/a2a-projection": configPath(
        "./src/supra/supravia/gateway/registerA2aOperations.ts",
      ),
      "@supra/via": configPath("./src/supra/supravia/index.ts"),
      "@supra/tap/doors": configPath("./src/supra/supratap/doors/index.ts"),
      "@supra/tap/registry": configPath("./src/supra/supratap/feed/registry.ts"),
      "@supra/tap/brokers/alpaca": configPath(
        "./src/supra/supratap/adapters/brokers/alpaca/index.ts",
      ),
      "@supra/tap/seed-definitions": configPath("./src/supra/supratap/seeds/definitions.ts"),
      "@supra/tap/seeds": configPath("./src/supra/supratap/seeds/index.ts"),
      "@supra/tap/client": configPath("./src/supra/supratap/client.ts"),
      "@supra/tap": configPath("./src/supra/supratap/index.ts"),
      "@supra/flo/vocabulary": configPath("./src/supra/supraflo/seeds/vocabulary.ts"),
      "@supra/flo/vocabulary-seed": configPath("./src/supra/supraflo/seeds/vocabularySeed.ts"),
      "@supra/flo/client": configPath("./src/supra/supraflo/client.ts"),
      "@supra/flo/operations": configPath("./src/supra/supraflo/operations.ts"),
      "@supra/flo": configPath("./src/supra/supraflo/index.ts"),
      "@supra/exp/doors": configPath("./src/supra/supraexp/doors/index.ts"),
      "@supra/exp/config": configPath("./src/supra/supraexp/config/navConfigData.ts"),
      "@supra/exp/seeds": configPath("./src/supra/supraexp/seeds/index.ts"),
      "@supra/exp": configPath("./src/supra/supraexp/index.ts"),
      "@supra/pub/doors": configPath("./src/supra/suprapub/doors/deliveryDoors.ts"),
      "@supra/pub/edge": configPath("./src/supra/suprapub/doors/webhookDoors.ts"),
      "@supra/pub/delivery": configPath("./src/supra/suprapub/doors/deliveryEntry.ts"),
      "@supra/pub/jobs": configPath("./src/supra/suprapub/doors/jobsEntry.ts"),
      "@supra/pub/research": configPath("./src/supra/suprapub/doors/researchEntry.ts"),
      "@supra/pub/report": configPath("./src/supra/suprapub/doors/reportEntry.ts"),
      "@supra/pub/brief": configPath("./src/supra/suprapub/ports/briefEntry.ts"),
      "@supra/pub/screen": configPath("./src/supra/suprapub/doors/screenEntry.ts"),
      "@supra/pub/client": configPath("./src/supra/suprapub/client/clientEntry.ts"),
      "@supra/pub": configPath("./src/supra/suprapub/index.ts"),
      "@supra/tik/data-ports": configPath("./src/supra/supratik/dataPorts.ts"),
      "@supra/tik/config/catalogue": configPath("./src/supra/supratik/config/catalogue.ts"),
      "@supra/tik/config": configPath("./src/supra/supratik/config/index.ts"),
      "@supra/tik/seeds": configPath("./src/supra/supratik/seeds/index.ts"),
      "@supra/tik": configPath("./src/supra/supratik/index.ts"),
      "@supra/rec/ports": configPath("./src/supra/suprarec/ports/index.ts"),
      "@supra/rec": configPath("./src/supra/suprarec/index.ts"),
      "@supra/res/client": configPath("./src/supra/suprares/client/index.ts"),
      "@supra/res/taxonomy": configPath("./src/supra/suprares/taxonomy/index.ts"),
      "@supra/res/research-publish": configPath("./src/supra/suprares/adapters/researchPublish.ts"),
      "@supra/res/research-schedule": configPath(
        "./src/supra/suprares/adapters/researchScheduleRun.ts",
      ),
      "@supra/res/doors": configPath("./src/supra/suprares/doors/index.ts"),
      "@supra/res": configPath("./src/supra/suprares/index.ts"),
      "@supra/rsi": configPath("./src/supra/suprarsi/index.ts"),
      "@supra/ivv": configPath("./src/supra/supraivv/index.ts"),
      "@supra/srv": configPath("./src/supra/suprasrv/index.ts"),
      "@supra/ops": configPath("./src/supra/supraops/index.ts"),
      "@supra/kit": configPath("./src/supra/suprakit/index.ts"),
      "@supra/reg/client": configPath("./src/supra/suprareg/client/index.ts"),
      "@supra/reg/seeding": configPath("./src/supra/suprareg/seeding/index.ts"),
      "@supra/reg/operations": configPath("./src/supra/suprareg/catalogue/operationCatalogue.ts"),
      "@supra/reg/catalogue": configPath("./src/supra/suprareg/catalogue/vocabulary.ts"),
      "@supra/reg/providers": configPath("./src/supra/suprareg/client/stockScreenProviders.ts"),
      "@supra/reg": configPath("./src/supra/suprareg/index.ts"),
      "@supra/set/client": configPath("./src/supra/supraset/client.ts"),
      "@supra/set/flags": configPath("./src/supra/supraset/flags.ts"),
      "@supra/set": configPath("./src/supra/supraset/index.ts"),
      "@supra/lin": configPath("./src/supra/supralin/index.ts"),
      "@supra/who": configPath("./src/supra/suprawho/index.ts"),
      "@supra/rev": configPath("./src/supra/suprarev/index.ts"),
      "@supra/mkt/seeds": configPath("./src/supra/supramkt/seeds/index.ts"),
      "@supra/mkt": configPath("./src/supra/supramkt/index.ts"),
      "@supra/soc/seeds": configPath("./src/supra/suprasoc/seeds/index.ts"),
      "@supra/soc": configPath("./src/supra/suprasoc/index.ts"),
      "@supra/pay/seeds": configPath("./src/supra/suprapay/seeds/index.ts"),
      "@supra/pay": configPath("./src/supra/suprapay/index.ts"),
      "@supra/sub/seeds": configPath("./src/supra/suprasub/seeds/index.ts"),
      "@supra/sub/tier-plans": configPath("./src/supra/suprasub/seeds/tierPlans.ts"),
      "@supra/sub": configPath("./src/supra/suprasub/index.ts"),
      "@supra/sku/seeds": configPath("./src/supra/suprasku/seeds/index.ts"),
      "@supra/sku": configPath("./src/supra/suprasku/index.ts"),
      "@supra/sec/authz/mcpPermissionPorts": configPath(
        "./src/supra/suprasec/core/authz/mcpPermissionPorts.ts",
      ),
      "@supra/sec/doors/authPublicRoutes": configPath(
        "./src/supra/suprasec/doors/authPublicRoutes.ts",
      ),
      "@supra/sec/doors/callerMiddleware": configPath(
        "./src/supra/suprasec/doors/callerMiddleware.ts",
      ),
      "@supra/sec/doors/commercialRoutes": configPath(
        "./src/supra/suprasec/doors/commercialRoutes.ts",
      ),
      "@supra/sec/doors/resolveApiCaller": configPath(
        "./src/supra/suprasec/doors/resolveApiCaller.ts",
      ),
      "@supra/sec/doors/callerCarrier": configPath("./src/supra/suprasec/doors/callerCarrier.ts"),
      "@supra/sec/doors/identityRoutes": configPath("./src/supra/suprasec/doors/identityRoutes.ts"),
      "@supra/sec/doors/platformUsers": configPath("./src/supra/suprasec/doors/platformUsers.ts"),
      "@supra/sec/doors/authHandlers": configPath("./src/supra/suprasec/doors/authHandlers.ts"),
      "@supra/sec/doors/delegations": configPath("./src/supra/suprasec/doors/delegations.ts"),
      "@supra/sec/doors/oauthRoutes": configPath("./src/supra/suprasec/doors/oauthRoutes.ts"),
      "@supra/sec/doors/securitySettingsRoutes": configPath(
        "./src/supra/suprasec/doors/securitySettingsRoutes.ts",
      ),
      "@supra/sec/doors/serviceUser": configPath("./src/supra/suprasec/doors/serviceUser.ts"),
      "@supra/sec/doors/iaaaRoutes": configPath("./src/supra/suprasec/doors/iaaaRoutes.ts"),
      "@supra/sec/doors/auth": configPath("./src/supra/suprasec/doors/auth.ts"),
      "@supra/sec/adapters/d1CredentialAdapter": configPath(
        "./src/supra/suprasec/adapters/d1CredentialAdapter.ts",
      ),
      "@supra/sec/adapters/d1SlackLinkAdapter": configPath(
        "./src/supra/suprasec/adapters/d1SlackLinkAdapter.ts",
      ),
      "@supra/sec/ports/slackLinkPorts": configPath("./src/supra/suprasec/ports/slackLinkPorts.ts"),
      "@supra/sec/doors/sechubClient": configPath("./src/supra/suprasec/doors/sechubClient.ts"),
      "@supra/sec/doors/securitySettingsRoutes": configPath(
        "./src/supra/suprasec/doors/securitySettingsRoutes.ts",
      ),
      "@supra/sec/seedingDispatch.ts/seedingDispatch": configPath(
        "./src/supra/suprasec/core/seedingDispatch.ts",
      ),
      "@supra/sec/membership/storeOperatorMigration": configPath(
        "./src/supra/suprasec/core/membership/storeOperatorMigration.ts",
      ),
      "@supra/sec/doors/commercialExecutionContext": configPath(
        "./src/supra/suprasec/doors/commercialExecutionContext.ts",
      ),
      "@supra/sec/throttle/promptInjectionSanitize": configPath(
        "./src/supra/suprasec/core/throttle/promptInjectionSanitize.ts",
      ),
      "@supra/sec/authz/iaaaPermissionDenialStore": configPath(
        "./src/supra/suprasec/core/authz/iaaaPermissionDenialStore.ts",
      ),
      "@supra/sec/doors/platformContextInvalidate": configPath(
        "./src/supra/suprasec/doors/platformContextInvalidate.ts",
      ),
      "@supra/sec/throttle/sessionQuotaResilience": configPath(
        "./src/supra/suprasec/core/throttle/sessionQuotaResilience.ts",
      ),
      "@supra/sec/identity/backgroundAttribution": configPath(
        "./src/supra/suprasec/core/identity/backgroundAttribution.ts",
      ),
      "@supra/sec/membership/iaaaLifecycleWiring": configPath(
        "./src/supra/suprasec/core/membership/iaaaLifecycleWiring.ts",
      ),
      "@supra/sec/membership/iaaaMembershipStore": configPath(
        "./src/supra/suprasec/core/membership/iaaaMembershipStore.ts",
      ),
      "@supra/sec/identity/brokerTokenRejection": configPath(
        "./src/supra/suprasec/core/identity/brokerTokenRejection.ts",
      ),
      "@supra/sec/membership/bootstrapProposals": configPath(
        "./src/supra/suprasec/core/membership/bootstrapProposals.ts",
      ),
      "@supra/sec/membership/iaaaAccessRequests": configPath(
        "./src/supra/suprasec/core/membership/iaaaAccessRequests.ts",
      ),
      "@supra/sec/membership/tenantQueueMapping": configPath(
        "./src/supra/suprasec/core/membership/tenantQueueMapping.ts",
      ),
      "@supra/sec/doors/doRoutePlatformContext": configPath(
        "./src/supra/suprasec/doors/doRoutePlatformContext.ts",
      ),
      "@supra/sec/identity/payerWalletIdentity": configPath(
        "./src/supra/suprasec/core/identity/payerWalletIdentity.ts",
      ),
      "@supra/sec/membership/iaaaAutoProvision": configPath(
        "./src/supra/suprasec/core/membership/iaaaAutoProvision.ts",
      ),
      "@supra/sec/sessions/iaaaSessionActivity": configPath(
        "./src/supra/suprasec/core/sessions/iaaaSessionActivity.ts",
      ),
      "@supra/sec/sessions/iaaaSessionRegistry": configPath(
        "./src/supra/suprasec/core/sessions/iaaaSessionRegistry.ts",
      ),
      "@supra/sec/throttle/outboundRateLimiter": configPath(
        "./src/supra/suprasec/core/throttle/outboundRateLimiter.ts",
      ),
      "@supra/sec/adapters/d1GenesisMarkerKv": configPath(
        "./src/supra/suprasec/adapters/d1GenesisMarkerKv.ts",
      ),
      "@supra/sec/identity/appleClientSecret": configPath(
        "./src/supra/suprasec/core/identity/appleClientSecret.ts",
      ),
      "@supra/sec/sessions/iaaaLoggedInUsers": configPath(
        "./src/supra/suprasec/core/sessions/iaaaLoggedInUsers.ts",
      ),
      "@supra/sec/audit/attributionEnvelope": configPath(
        "./src/supra/suprasec/core/audit/attributionEnvelope.ts",
      ),
      "@supra/sec/doors/workerErrorBoundary": configPath(
        "./src/supra/suprasec/doors/workerErrorBoundary.ts",
      ),
      "@supra/sec/identity/etradeTokenCache": configPath(
        "./src/supra/suprasec/core/identity/etradeTokenCache.ts",
      ),
      "@supra/sec/identity/iaaaStaleCleanup": configPath(
        "./src/supra/suprasec/core/identity/iaaaStaleCleanup.ts",
      ),
      "@supra/sec/identity/idpProfileAccess": configPath(
        "./src/supra/suprasec/core/identity/idpProfileAccess.ts",
      ),
      "@supra/sec/membership/grantProposals": configPath(
        "./src/supra/suprasec/core/membership/grantProposals.ts",
      ),
      "@supra/sec/throttle/userRequestQuota": configPath(
        "./src/supra/suprasec/core/throttle/userRequestQuota.ts",
      ),
      "@supra/sec/doors/iaaaGithubEndToEnd": configPath(
        "./src/supra/suprasec/doors/iaaaGithubEndToEnd.ts",
      ),
      "@supra/sec/identity/emailPrincipals": configPath(
        "./src/supra/suprasec/core/identity/emailPrincipals.ts",
      ),
      "@supra/sec/identity/identityBinding": configPath(
        "./src/supra/suprasec/core/identity/identityBinding.ts",
      ),
      "@supra/sec/identity/identityDisplay": configPath(
        "./src/supra/suprasec/core/identity/identityDisplay.ts",
      ),
      "@supra/sec/identity/serviceIdentity": configPath(
        "./src/supra/suprasec/core/identity/serviceIdentity.ts",
      ),
      "@supra/sec/membership/iaaaBootstrap": configPath(
        "./src/supra/suprasec/core/membership/iaaaBootstrap.ts",
      ),
      "@supra/sec/sessions/iaaaEnforcement": configPath(
        "./src/supra/suprasec/core/sessions/iaaaEnforcement.ts",
      ),
      "@supra/sec/sessions/sessionRotation": configPath(
        "./src/supra/suprasec/core/sessions/sessionRotation.ts",
      ),
      "@supra/sec/throttle/csrf.deprecated": configPath(
        "./src/supra/suprasec/core/throttle/csrf.deprecated.ts",
      ),
      "@supra/sec/throttle/webhookSecurity": configPath(
        "./src/supra/suprasec/core/throttle/webhookSecurity.ts",
      ),
      "@supra/sec/authz/permissionDenials": configPath(
        "./src/supra/suprasec/core/authz/permissionDenials.ts",
      ),
      "@supra/sec/authz/revocationTargets": configPath(
        "./src/supra/suprasec/core/authz/revocationTargets.ts",
      ),
      "@supra/sec/authz/runRevocationGate": configPath(
        "./src/supra/suprasec/core/authz/runRevocationGate.ts",
      ),
      "@supra/sec/authz/storeOperatorGate": configPath(
        "./src/supra/suprasec/core/authz/storeOperatorGate.ts",
      ),
      "@supra/sec/config/idpProfileConfig": configPath(
        "./src/supra/suprasec/config/idpProfileConfig.ts",
      ),
      "@supra/sec/doors/apiRequestContext": configPath(
        "./src/supra/suprasec/doors/apiRequestContext.ts",
      ),
      "@supra/sec/doors/iaaaAdminOverview": configPath(
        "./src/supra/suprasec/doors/iaaaAdminOverview.ts",
      ),
      "@supra/sec/audit/storageRetention": configPath(
        "./src/supra/suprasec/core/audit/storageRetention.ts",
      ),
      "@supra/sec/crypto/fieldEncryption": configPath(
        "./src/supra/suprasec/core/crypto/fieldEncryption.ts",
      ),
      "@supra/sec/doors/executionContext": configPath(
        "./src/supra/suprasec/doors/executionContext.ts",
      ),
      "@supra/sec/identity/iaaaMigration": configPath(
        "./src/supra/suprasec/core/identity/iaaaMigration.ts",
      ),
      "@supra/sec/identity/idpAttributes": configPath(
        "./src/supra/suprasec/core/identity/idpAttributes.ts",
      ),
      "@supra/sec/identity/serviceTokens": configPath(
        "./src/supra/suprasec/core/identity/serviceTokens.ts",
      ),
      "@supra/sec/sessions/sessionPolicy": configPath(
        "./src/supra/suprasec/core/sessions/sessionPolicy.ts",
      ),
      "@supra/sec/throttle/webhookReplay": configPath(
        "./src/supra/suprasec/core/throttle/webhookReplay.ts",
      ),
      "@supra/sec/authz/policyProposals": configPath(
        "./src/supra/suprasec/core/authz/policyProposals.ts",
      ),
      "@supra/sec/authz/serviceDispatch": configPath(
        "./src/supra/suprasec/core/authz/serviceDispatch.ts",
      ),
      "@supra/sec/doors/platformContext": configPath(
        "./src/supra/suprasec/doors/platformContext.ts",
      ),
      "@supra/sec/identity/iaaaLoginKey": configPath(
        "./src/supra/suprasec/core/identity/iaaaLoginKey.ts",
      ),
      "@supra/sec/identity/oidcProvider": configPath(
        "./src/supra/suprasec/core/identity/oidcProvider.ts",
      ),
      "@supra/sec/identity/returnTarget": configPath(
        "./src/supra/suprasec/core/identity/returnTarget.ts",
      ),
      "@supra/sec/membership/grantRules": configPath(
        "./src/supra/suprasec/core/membership/grantRules.ts",
      ),
      "@supra/sec/membership/roleGrants": configPath(
        "./src/supra/suprasec/core/membership/roleGrants.ts",
      ),
      "@supra/sec/sessions/sessionCache": configPath(
        "./src/supra/suprasec/core/sessions/sessionCache.ts",
      ),
      "@supra/sec/audit/iaaaAuditStore": configPath(
        "./src/supra/suprasec/core/audit/iaaaAuditStore.ts",
      ),
      "@supra/sec/config/sessionLimits": configPath("./src/supra/suprasec/config/sessionLimits.ts"),
      "@supra/sec/doors/mcpToolContext": configPath("./src/supra/suprasec/doors/mcpToolContext.ts"),
      "@supra/sec/identity/authOutcome": configPath(
        "./src/supra/suprasec/core/identity/authOutcome.ts",
      ),
      "@supra/sec/identity/etradeOAuth": configPath(
        "./src/supra/suprasec/core/identity/etradeOAuth.ts",
      ),
      "@supra/sec/identity/githubOAuth": configPath(
        "./src/supra/suprasec/core/identity/githubOAuth.ts",
      ),
      "@supra/sec/identity/oauthClient": configPath(
        "./src/supra/suprasec/core/identity/oauthClient.ts",
      ),
      "@supra/sec/identity/publicOAuth": configPath(
        "./src/supra/suprasec/core/identity/publicOAuth.ts",
      ),
      "@supra/sec/membership/lifecycle": configPath(
        "./src/supra/suprasec/core/membership/lifecycle.ts",
      ),
      "@supra/sec/registry.ts/registry": configPath("./src/supra/suprasec/registry.ts"),
      "@supra/sec/throttle/rateLimiter": configPath(
        "./src/supra/suprasec/core/throttle/rateLimiter.ts",
      ),
      "@supra/sec/audit/iaaaAuthAudit": configPath(
        "./src/supra/suprasec/core/audit/iaaaAuthAudit.ts",
      ),
      "@supra/sec/authz/authorization": configPath(
        "./src/supra/suprasec/core/authz/authorization.ts",
      ),
      "@supra/sec/authz/stepUpActions": configPath(
        "./src/supra/suprasec/core/authz/stepUpActions.ts",
      ),
      "@supra/sec/crypto/tokenService": configPath(
        "./src/supra/suprasec/core/crypto/tokenService.ts",
      ),
      "@supra/sec/identity/oauth2Core": configPath(
        "./src/supra/suprasec/core/identity/oauth2Core.ts",
      ),
      "@supra/sec/sessions/sessionCap": configPath(
        "./src/supra/suprasec/core/sessions/sessionCap.ts",
      ),
      "@supra/sec/adapters/d1AliasKv": configPath("./src/supra/suprasec/adapters/d1AliasKv.ts"),
      "@supra/sec/adapters/envAdapter": configPath("./src/supra/suprasec/adapters/envAdapter.ts"),
      "@supra/sec/doors/staticAssets": configPath("./src/supra/suprasec/doors/staticAssets.ts"),
      "@supra/sec/identity/iaaaLogin": configPath(
        "./src/supra/suprasec/core/identity/iaaaLogin.ts",
      ),
      "@supra/sec/identity/ibkrOAuth": configPath(
        "./src/supra/suprasec/core/identity/ibkrOAuth.ts",
      ),
      "@supra/sec/identity/providers": configPath(
        "./src/supra/suprasec/core/identity/providers.ts",
      ),
      "@supra/sec/ports/envPort": configPath("./src/supra/suprasec/ports/envPort.ts"),
      "@supra/sec/ports/kvResilience": configPath("./src/supra/suprasec/ports/kvResilience.ts"),
      "@supra/sec/authz/agentAccess": configPath("./src/supra/suprasec/core/authz/agentAccess.ts"),
      "@supra/sec/authz/iaaaPdpSeam": configPath("./src/supra/suprasec/core/authz/iaaaPdpSeam.ts"),
      "@supra/sec/authz/obligations": configPath("./src/supra/suprasec/core/authz/obligations.ts"),
      "@supra/sec/doors/openapiSpec": configPath("./src/supra/suprasec/doors/openapiSpec.ts"),
      "@supra/sec/audit/auditChain": configPath("./src/supra/suprasec/core/audit/auditChain.ts"),
      "@supra/sec/authz/delegation": configPath("./src/supra/suprasec/core/authz/delegation.ts"),
      "@supra/sec/authz/pepGateway": configPath("./src/supra/suprasec/core/authz/pepGateway.ts"),
      "@supra/sec/identity/apiKeys": configPath("./src/supra/suprasec/core/identity/apiKeys.ts"),
      "@supra/sec/sessions/session": configPath("./src/supra/suprasec/core/sessions/session.ts"),
      "@supra/sec/audit/iaaaAudit": configPath("./src/supra/suprasec/core/audit/iaaaAudit.ts"),
      "@supra/sec/authz/iaaaGates": configPath("./src/supra/suprasec/core/authz/iaaaGates.ts"),
      "@supra/sec/ports/pdpPorts": configPath("./src/supra/suprasec/ports/pdpPorts.ts"),
      "@supra/sec/membership": configPath("./src/supra/suprasec/core/membership/index.ts"),
      "@supra/sec/adapters": configPath("./src/supra/suprasec/adapters/index.ts"),
      "@supra/sec/identity": configPath("./src/supra/suprasec/core/identity/index.ts"),
      "@supra/sec/sessions": configPath("./src/supra/suprasec/core/sessions/index.ts"),
      "@supra/sec/throttle": configPath("./src/supra/suprasec/core/throttle/index.ts"),
      "@supra/sec/config": configPath("./src/supra/suprasec/config/index.ts"),
      "@supra/sec/crypto": configPath("./src/supra/suprasec/core/crypto/index.ts"),
      "@supra/sec/audit": configPath("./src/supra/suprasec/core/audit/index.ts"),
      "@supra/sec/authz": configPath("./src/supra/suprasec/core/authz/index.ts"),
      "@supra/sec/doors": configPath("./src/supra/suprasec/doors/index.ts"),
      "@supra/sec/ports": configPath("./src/supra/suprasec/ports/index.ts"),
      "@supra/sec/seeds": configPath("./src/supra/suprasec/seeds/index.ts"),
      "@supra/sec": configPath("./src/supra/suprasec/index.ts"),
      "@supra/pod": configPath("./src/supra/suprapod/index.ts"),
      "@supra/pay/seeds": configPath("./src/supra/suprapay/seeds/index.ts"),
      "@supra/pay": configPath("./src/supra/suprapay/index.ts"),
      "@supra/sku/seeds": configPath("./src/supra/suprasku/seeds/index.ts"),
      "@supra/sku": configPath("./src/supra/suprasku/index.ts"),
      "@supra/que/client": configPath("./src/supra/supraque/client.ts"),
      "@supra/que/consumers": configPath("./src/supra/supraque/consumers.ts"),
      "@supra/que": configPath("./src/supra/supraque/index.ts"),
      "@supra/cap": configPath("./src/supra/supracap/index.ts"),
      "@supra/sim": configPath("./src/supra/suprasim/index.ts"),
      "@supra/box": configPath("./src/supra/suprabox/index.ts"),
      "@supra/kno/seeds": configPath("./src/supra/suprakno/seeds/index.ts"),
      "@supra/kno": configPath("./src/supra/suprakno/index.ts"),
      "@supra/lin": configPath("./src/supra/supralin/index.ts"),
      "@supra/rev": configPath("./src/supra/suprarev/index.ts"),
      "@supra/sub/seeds": configPath("./src/supra/suprasub/seeds/index.ts"),
      "@supra/sub/tier-plans": configPath("./src/supra/suprasub/seeds/tierPlans.ts"),
      "@supra/sub": configPath("./src/supra/suprasub/index.ts"),
      "@supra/soc/seeds": configPath("./src/supra/suprasoc/seeds/index.ts"),
      "@supra/soc": configPath("./src/supra/suprasoc/index.ts"),
      "@supra/mkt/seeds": configPath("./src/supra/supramkt/seeds/index.ts"),
      "@supra/mkt": configPath("./src/supra/supramkt/index.ts"),
      "@supra/exe/seeds": configPath("./src/supra/supraexe/seeds/index.ts"),
      "@supra/exe": configPath("./src/supra/supraexe/index.ts"),
      "@supra/syn": configPath("./src/supra/suprasyn/index.ts"),
      "@supra/pre": configPath("./src/supra/suprapre/index.ts"),
      "@supra/aud": configPath("./src/supra/supraaud/index.ts"),
      "@supra/doc/client/reports-surface": configPath(
        "./src/supra/supradoc/client/SupraDocReportsSurface.tsx",
      ),
      "@supra/doc/publish": configPath("./src/supra/supradoc/publish.ts"),
      "@supra/doc/client": configPath("./src/supra/supradoc/client/index.ts"),
      "@supra/doc/storage": configPath("./src/supra/supradoc/storage.ts"),
      "@supra/doc/seeds": configPath("./src/supra/supradoc/seeds/index.ts"),
      "@supra/doc": configPath("./src/supra/supradoc/index.ts"),
      "cloudflare:workers": configPath("./tests/stubs/cloudflareWorkers.ts"),
      // The /workflows alias stays for tests that import the SDK
      // specifier directly (think-harness-stub); no src/ module
      // imports it since the SupraFlo host decoupling (plain
      // WorkflowEntrypoint via tests/stubs/cloudflareWorkers.ts).
      "@cloudflare/think/workflows": configPath("./tests/stubs/cloudflareThinkWorkflows.ts"),
      // Issue #2003 (tracker #1951): TEST-ONLY bare alias, fully
      // replacing "@cloudflare/think" under Node vitest. The real
      // package's runtime graph reaches workerd-only imports
      // (`cloudflare:email` / `cloudflare:workflows`-adjacent code)
      // the Node ESM loader rejects, which failed 58 suites at load
      // with 0 tests each (Research #1953 / PR #1990 narrowed cause).
      // The stub (tests/stubs/cloudflareThink.ts) imports nothing,
      // so the failing graph never loads; its turn methods throw
      // rather than fake a turn. This is test config only — the
      // production Worker build ignores it and resolves the real
      // package. It restores the bare alias #1738 removed, as a
      // test-only alias, because foundation #1962 reintroduced a
      // bare Think import through src/actors/thinkAdapter.ts.
      "@cloudflare/think": configPath("./tests/stubs/cloudflareThink.ts"),
    },
  },
});
