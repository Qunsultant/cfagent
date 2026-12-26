/**
 * SupraRev commercial doors (SupraVia Phase B batch 1, #7388;
 * programme #7677). This capability's slice of the former
 * commercial/billing/payments route family, categorized under
 * SupraRev in the catalogue with response projection enforced at
 * the door (declared fields only). Paths stay single-sourced in
 * the commercial/platform catalogs; schemas stay in the one CBO
 * registry / domain schema home. No bridge, fallback, or alias:
 * the old module retains only the SupraSoc remainder pending #8008.
 */
import type { OpenAPIHono, z } from "@hono/zod-openapi";
import { handleCommercialWorkerRoutes } from "../../../server/routes/commercialWorkerApi";
import {
  RevenueSummaryResponseSchema,
} from "../../../api/v2/domainSchemas";
import {
  registerBridgedDomainRoute,
  type DomainHandlerFn,
  type DomainHonoEnv,
} from "../../../api/v2/routes/domainBridge";

const wrapCommercial: DomainHandlerFn = (req, env, url, path, waiter) =>
  handleCommercialWorkerRoutes(req, env, url, path, waiter);

export function registerSupraRevCommercialRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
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
          path: "/api/revenue",
          summary: "Read marketplace revenue summary",
          handler: wrapCommercial,
          responseSchema: RevenueSummaryResponseSchema,
        },
  ];
  for (const r of extraRoutes) {
    registerBridgedDomainRoute(app, { ...r, tag: "SupraRev", projectResponse: true });
  }
}
