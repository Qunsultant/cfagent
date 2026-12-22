/**
 * SupraMkt commercial doors (SupraVia Phase B batch 1, #7388;
 * programme #7677). This capability's slice of the former
 * commercial/billing/payments route family, categorized under
 * SupraMkt in the catalogue with response projection enforced at
 * the door (declared fields only). Paths stay single-sourced in
 * the commercial/platform catalogs; schemas stay in the one CBO
 * registry / domain schema home. No bridge, fallback, or alias:
 * the old module retains only the SupraSoc remainder pending #8008.
 */
import type { OpenAPIHono, z } from "@hono/zod-openapi";
import { handleCommercialWorkerRoutes } from "../../../server/routes/commercialWorkerApi";
import {
  AdBodySchema,
  AdClickBodySchema,
  AdSaveResponseSchema,
  AdsBannerConfigResponseSchema,
  AdsListResponseSchema,
  CategoriesListResponseSchema,
  CategoryBodySchema,
  CategorySaveResponseSchema,
  ClickBeaconBodySchema,
  ClickBeaconResponseSchema,
  ExternalAdBodySchema,
  ExternalAdSaveResponseSchema,
  ExternalAdsListResponseSchema,
} from "../../../api/v2/domainSchemas";
import {
  registerBridgedDomainRoute,
  type DomainHandlerFn,
  type DomainHonoEnv,
} from "../../../api/v2/routes/domainBridge";

const wrapCommercial: DomainHandlerFn = (req, env, url, path, waiter) =>
  handleCommercialWorkerRoutes(req, env, url, path, waiter);

export function registerSupraMktCommercialRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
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
          path: "/api/categories",
          summary: "List marketplace categories",
          handler: wrapCommercial,
          responseSchema: CategoriesListResponseSchema,
        },
    {
          method: "post",
          path: "/api/categories",
          summary: "Update marketplace categories",
          handler: wrapCommercial,
          // Auth-first: the handler 400s a missing name with its own message.
          requestBody: CategoryBodySchema.partial(),
          responseSchema: CategorySaveResponseSchema,
        },
    {
          method: "get",
          path: "/api/ads",
          summary: "List ads inventory",
          handler: wrapCommercial,
          responseSchema: AdsListResponseSchema,
        },
    {
          method: "post",
          path: "/api/ads",
          summary: "Create or update ad placement",
          handler: wrapCommercial,
          // Auth-first: the handler 400s a missing title/url with its own message.
          requestBody: AdBodySchema.partial(),
          responseSchema: AdSaveResponseSchema,
        },
    {
          method: "get",
          path: "/api/external-ads",
          summary: "List external ad campaigns",
          handler: wrapCommercial,
          responseSchema: ExternalAdsListResponseSchema,
        },
    {
          method: "post",
          path: "/api/external-ads",
          summary: "Manage external ad campaign",
          handler: wrapCommercial,
          // Auth-first: the handler 400s a missing title/targetUrl with its own message.
          requestBody: ExternalAdBodySchema.partial(),
          responseSchema: ExternalAdSaveResponseSchema,
        },
    { method: "get", path: "/api/ads/banner-config", summary: "Read server-resolved ad banner config", handler: wrapCommercial, responseSchema: AdsBannerConfigResponseSchema },
    { method: "post", path: "/api/ads/click", summary: "Record sponsored ad click", handler: wrapCommercial, requestBody: AdClickBodySchema.partial(), responseSchema: ClickBeaconResponseSchema },
    { method: "post", path: "/api/external-ads/impression", summary: "Record external ad impression", handler: wrapCommercial, requestBody: ClickBeaconBodySchema.partial(), responseSchema: ClickBeaconResponseSchema },
    { method: "post", path: "/api/external-ads/click", summary: "Record external ad click", handler: wrapCommercial, requestBody: ClickBeaconBodySchema.partial(), responseSchema: ClickBeaconResponseSchema },
  ];
  for (const r of extraRoutes) {
    registerBridgedDomainRoute(app, { ...r, tag: "SupraMkt", projectResponse: true });
  }
}
