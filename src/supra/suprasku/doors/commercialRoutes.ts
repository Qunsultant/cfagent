/**
 * SupraSku commercial doors (SupraVia Phase B batch 1, #7388;
 * programme #7677). This capability's slice of the former
 * commercial/billing/payments route family, categorized under
 * SupraSku in the catalogue with response projection enforced at
 * the door (declared fields only). Paths stay single-sourced in
 * the commercial/platform catalogs; schemas stay in the one CBO
 * registry / domain schema home. No bridge, fallback, or alias:
 * the old module retains only the SupraSoc remainder pending #8008.
 */
import type { OpenAPIHono, z } from "@hono/zod-openapi";
import { cboSchemasFor, EMPTY_CBO_REQUEST_SCHEMA } from "../../../api/commercialSchemas";
import { COMMERCIAL_ROUTES } from "../../../data/commercialUrlCatalog";
import { handlePaymentsWorkerRoutes } from "../../../server/routes/paymentsWorkerApi";
import { handlePlatformAdminWorkerRoutes } from "../../../server/routes/platformAdminApi";
import { handlePlatformPaymentsRoutes } from "../../../server/routes/platform";
import { handlePrivacyChainsRoutes } from "../../../server/routes/privacy";
import {
  ProductCatalogResponseSchema,
} from "../../../api/v2/domainSchemas";
import {
  registerBridgedDomainRoute,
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

/** Commercial catalog ids owned by SupraSku. */
export const SUPRASKU_COMMERCIAL_ROUTE_IDS = ["plans", "plansApprove", "plansDeactivate", "bundles", "bundlesApprove", "bundlesDeactivate", "products", "offer", "offerCompare", "offerDismiss", "catalogueVersions", "productRank", "productVersions", "versionApprove", "versionDeactivate", "productBulkMove", "productBulkMoves", "productBulkMoveDetail", "pricing", "prices"] as const;

export function registerSupraSkuCommercialRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  registerCatalogDoorRoutes(app, {
    tag: "SupraSku",
    kind: "Commercial",
    entries: COMMERCIAL_ROUTES.filter((r) =>
      (SUPRASKU_COMMERCIAL_ROUTE_IDS as readonly string[]).includes(r.id),
    ),
    schemasFor: (id, method) => cboSchemasFor("commercial", id, method as never) as never,
    emptyRequestSchema: EMPTY_CBO_REQUEST_SCHEMA as never,
    handler: wrapPaymentsChain,
  });
  const extraRoutes: Array<{
    method: "get" | "post" | "delete";
    path: string;
    summary: string;
    handler: DomainHandlerFn;
    requestBody?: z.ZodTypeAny;
    requestQuery?: z.ZodTypeAny;
    responseSchema: z.ZodTypeAny;
  }> = [
    {
          method: "get",
          path: "/api/products/catalog",
          summary: "List marketplace product catalog",
          handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path),
          responseSchema: ProductCatalogResponseSchema,
        },
  ];
  for (const r of extraRoutes) {
    registerBridgedDomainRoute(app, { ...r, tag: "SupraSku", projectResponse: true });
  }
}
