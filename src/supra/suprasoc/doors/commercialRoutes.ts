/**
 * SupraSoc commercial doors (SupraVia Phase B batch 1, #7388;
 * programme #7677). This capability's slice of the former
 * commercial/billing/payments route family, categorized under
 * SupraSoc in the catalogue with response projection enforced at
 * the door (declared fields only). Paths stay single-sourced in
 * the commercial/platform catalogs; schemas stay in the one CBO
 * registry / domain schema home. No bridge, fallback, or alias:
 * the emptied remainder route module is archived lossless.
 * Reconformed from PR #7813 onto latest main after the non-soc
 * split merged in PR #8242; CLO #8008 covers biz/tenant doors,
 * not these referral/lifecycle operations (no id overlap).
 */
import type { OpenAPIHono, z } from "@hono/zod-openapi";
import { cboSchemasFor, EMPTY_CBO_REQUEST_SCHEMA } from "../../../api/commercialSchemas";
import { COMMERCIAL_ROUTES } from "../../../data/commercialUrlCatalog";
import { handleCommercialWorkerRoutes } from "../../../server/routes/commercialWorkerApi";
import { handlePaymentsWorkerRoutes } from "../../../server/routes/paymentsWorkerApi";
import { handlePlatformAdminWorkerRoutes } from "../../../server/routes/platformAdminApi";
import { handlePlatformPaymentsRoutes } from "../../../server/routes/platform";
import {
  ClickBeaconBodySchema,
  ClickBeaconResponseSchema,
  ReferralBodySchema,
  ReferralCreateResponseSchema,
  ReferralsListResponseSchema,
} from "../../../api/v2/domainSchemas";
import {
  registerBridgedDomainRoute,
  registerCatalogDoorRoutes,
  type DomainHandlerFn,
  type DomainHonoEnv,
} from "../../../api/v2/routes/domainBridge";

const wrapCommercial: DomainHandlerFn = (req, env, url, path, waiter) =>
  handleCommercialWorkerRoutes(req, env, url, path, waiter);

const wrapPaymentsChain: DomainHandlerFn = async (req, env, url, path, waiter) => {
  const edgeRes = await handlePlatformPaymentsRoutes(req, env, url, path);
  if (edgeRes) return edgeRes;
  const workerRes = await handlePaymentsWorkerRoutes(req, env, url, path);
  if (workerRes) return workerRes;
  return handlePlatformAdminWorkerRoutes(req, env, url, path, waiter);
};

/** Commercial catalog ids owned by SupraSoc. */
export const SUPRASOC_COMMERCIAL_ROUTE_IDS = ["referralBalance", "referralRecordEarn", "referralRules", "referralAttribute", "lifecyclePreferences", "lifecycleWelcome", "lifecycleDigestSend", "lifecycleDigestRunDue", "lifecycleUnsubscribe", "referralCodeRules", "referralCodeIssue", "referralCodes", "referralCodeRevoke", "referralCodeRedeem", "referralCodesMine", "referralCodesMineRevoke", "referralCodesBalance"] as const;

export function registerSupraSocCommercialRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  registerCatalogDoorRoutes(app, {
    tag: "SupraSoc",
    kind: "Commercial",
    entries: COMMERCIAL_ROUTES.filter((r) =>
      (SUPRASOC_COMMERCIAL_ROUTE_IDS as readonly string[]).includes(r.id),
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
          path: "/api/referrals",
          summary: "List referral codes",
          handler: wrapCommercial,
          responseSchema: ReferralsListResponseSchema,
        },
    {
          method: "post",
          path: "/api/referrals",
          summary: "Create referral code",
          handler: wrapCommercial,
          // Auth-first: the handler 400s a missing title/url with its own message.
          requestBody: ReferralBodySchema.partial(),
          responseSchema: ReferralCreateResponseSchema,
        },
    { method: "post", path: "/api/referrals/click", summary: "Record referral click", handler: wrapCommercial, requestBody: ClickBeaconBodySchema.partial(), responseSchema: ClickBeaconResponseSchema },
  ];
  for (const r of extraRoutes) {
    registerBridgedDomainRoute(app, { ...r, tag: "SupraSoc", projectResponse: true });
  }
}
