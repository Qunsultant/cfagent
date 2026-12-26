/**
 * SupraSec commercial doors (SupraVia Phase B batch 1, #7388;
 * programme #7677). This capability's slice of the former
 * commercial/billing/payments route family, categorized under
 * SupraSec in the catalogue with response projection enforced at
 * the door (declared fields only). Paths stay single-sourced in
 * the commercial/platform catalogs; schemas stay in the one CBO
 * registry / domain schema home. No bridge, fallback, or alias:
 * the old module retains only the SupraSoc remainder pending #8008.
 */
import type { OpenAPIHono, z } from "@hono/zod-openapi";
import { cboSchemasFor, EMPTY_CBO_REQUEST_SCHEMA } from "../../../api/commercialSchemas";
import { COMMERCIAL_ROUTES } from "../../../data/commercialUrlCatalog";
import { PLATFORM_ROUTES } from "../../../data/platformUrlCatalog";
import { handlePaymentsWorkerRoutes } from "../../../server/routes/paymentsWorkerApi";
import { handlePlatformAdminWorkerRoutes } from "../../../server/routes/platformAdminApi";
import { handlePlatformPaymentsRoutes } from "../../../server/routes/platform";
import {
  registerCatalogDoorRoutes,
  type DomainHandlerFn,
  type DomainHonoEnv,
} from "../../../api/v2/routes/domainBridge";

const wrapPaymentsChain: DomainHandlerFn = async (req, env, url, path, waiter) => {
  const edgeRes = await handlePlatformPaymentsRoutes(req, env, url, path);
  if (edgeRes) return edgeRes;
  const workerRes = await handlePaymentsWorkerRoutes(req, env, url, path);
  if (workerRes) return workerRes;
  return handlePlatformAdminWorkerRoutes(req, env, url, path, waiter);
};

/** Commercial catalog ids owned by SupraSec. */
export const SUPRASEC_COMMERCIAL_ROUTE_IDS = ["account", "identity", "freeRunAllowance", "tenantSettings", "operators", "operatorsAdd", "operatorsRemove", "approvedFreeQuota", "freeAccessGrant", "freeAccessRevoke", "freeAccess", "accountSegment"] as const;

/** Platform catalog ids owned by SupraSec. */
export const SUPRASEC_PLATFORM_ROUTE_IDS = ["accountSelf", "accountSetup", "accountLookup", "onboardingState", "accountProfile", "tenants", "tenantDetail", "tenantSettings", "channelRead", "channelPatch", "channelSlackChannel", "channelWebhookUrl", "userMe", "userLookup"] as const;

export function registerSupraSecCommercialRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  registerCatalogDoorRoutes(app, {
    tag: "SupraSec",
    kind: "Commercial",
    entries: COMMERCIAL_ROUTES.filter((r) =>
      (SUPRASEC_COMMERCIAL_ROUTE_IDS as readonly string[]).includes(r.id),
    ),
    schemasFor: (id, method) => cboSchemasFor("commercial", id, method as never) as never,
    emptyRequestSchema: EMPTY_CBO_REQUEST_SCHEMA as never,
    handler: wrapPaymentsChain,
  });
  registerCatalogDoorRoutes(app, {
    tag: "SupraSec",
    kind: "Platform",
    entries: PLATFORM_ROUTES.filter((r) =>
      (SUPRASEC_PLATFORM_ROUTE_IDS as readonly string[]).includes(r.id),
    ),
    schemasFor: (id, method) => cboSchemasFor("platform", id, method as never) as never,
    emptyRequestSchema: EMPTY_CBO_REQUEST_SCHEMA as never,
    handler: wrapPaymentsChain,
  });
}
