/*
 * ARCHIVED (superseded): SupraSoc remainder of the commercial family,
 * archived lossless path-mirrored when its 24 operations moved to
 * src/supra/suprasoc/gateway/commercialRoutes.ts (Phase B batch 1
 * completion, #7388; reconformed from PR #7813). Zero importers in src.
 * Superseded by: registerSupraSocCommercialRoutes (@supra/soc).
 */
/**
 * SupraSoc remainder of the commercial family (Phase B batch 1 split,
 * #7388): every non-soc slice moved to its capability gateway
 * (SupraSku/Sub/Pay/Mkt/Rev/Sec, 120 operations, projection at the
 * gateway). This module registers ONLY the SupraSoc slice (24
 * operations) until CLO #8008 direct api_soc_/mcp_soc_ gateway land;
 * then it archives lossless with zero importers. Registering a
 * second soc gateway definition before #8008 would duplicate that
 * lane's mechanism.
 *
 * Unified OpenAPIHono Commercial, Billing, Subscriptions & Payments routes
 * (Domain #5 of docs/architecture/application/api-domains.md; #7347 / #7352 Wave 3B).
 *
 * Derives CBO commercial & platform route paths programmatically from
 * `COMMERCIAL_ROUTES` and `PLATFORM_ROUTES` and reuses `cboSchemasFor`
 * (`src/api/commercialSchemas.ts`) with zero literal catalog strings (#2846 / #5610).
 *
 * #7388 slice 3: the catalog loops reuse the already-strict CBO
 * registry schemas (no GenericDomain fallback remains — `cboSchemasFor`
 * throws on a missing entry, so the fallback was dead), declare
 * `requestParams` for every `{param}` route from the catalog's own
 * `params`, and omit `requestBody` where the registry request is the
 * shared empty schema (the handler reads no body). The non-CBO extra
 * routes carry strict per-field z.object schemas from
 * src/api/v2/domainSchemas.ts, derived from the handlers.
 *
 * Auth-first rule (slice 1): route schemas document field names/types
 * but do NOT enforce presence — presence stays with the handler, so
 * POST bodies whose handler 400s a missing field with its own message
 * are `.partial()` at the route site.
 *
 * Verified corrections in this slice:
 * - POST /api/assurance/payment-workflow/run has NO handler branch
 *   anywhere in src/server (the assurance handler serves start /
 *   event / status / check-payment only) and no UI caller. Kept
 *   declared with PassthroughResponseSchema and no requestBody —
 *   the slice-2 dead-route precedent (GET /api/research); deleting
 *   the declaration is a later slice's decision.
 * - GET /api/payments/webhook has no handler branch anywhere (the
 *   webhook listener in handlers/payments.ts is POST-only); the
 *   chain answers 404 `{error: "Not found"}`. Kept declared with
 *   the honest error shape.
 */
import { OpenAPIHono, z } from "@hono/zod-openapi";
import { cboSchemasFor, EMPTY_CBO_REQUEST_SCHEMA } from "../../commercialSchemas";
import { COMMERCIAL_ROUTES, type CatalogRouteParam } from "../../../data/commercialUrlCatalog";
import { handleCommercialWorkerRoutes } from "../../../server/routes/commercialWorkerApi";
import { handlePaymentsWorkerRoutes } from "../../../server/routes/paymentsWorkerApi";
import { handlePlatformAdminWorkerRoutes } from "../../../server/routes/platformAdminApi";
import { handlePlatformPaymentsRoutes } from "../../../server/routes/platform";
import type { Env } from "../../../types";
import {
  ReferralBodySchema,
  ReferralCreateResponseSchema,
  ReferralsListResponseSchema, AdsBannerConfigResponseSchema,
  ClickBeaconBodySchema, ClickBeaconResponseSchema, PaymentConfirmResponseSchema, PaymentCreateResponseSchema, PaymentsTransactionsQuerySchema,
} from "../domainSchemas";
import {
  createDomainOpenApiApp,
  dispatchOpenApiDomainApp,
  registerBridgedDomainRoute,
  type DomainHandlerFn,
  type DomainHonoEnv,
} from "./domainBridge";

const TAG = "Commercial, billing & payments";

const wrapCommercial: DomainHandlerFn = (req, env, url, path, waiter) =>
  handleCommercialWorkerRoutes(req, env, url, path, waiter);

const wrapPaymentsChain: DomainHandlerFn = async (req, env, url, path, waiter) => {
  const edgeRes = await handlePlatformPaymentsRoutes(req, env, url, path);
  if (edgeRes) return edgeRes;
  const workerRes = await handlePaymentsWorkerRoutes(req, env, url, path);
  if (workerRes) return workerRes;
  return handlePlatformAdminWorkerRoutes(req, env, url, path, waiter);
};

function toOpenApiPath(bare: string, withApiPrefix: boolean): string {
  const normalized = bare.replace(/:([A-Za-z0-9_]+)/g, "{$1}");
  return withApiPrefix ? `/api${normalized}` : normalized;
}

/**
 * The catalog's own `params` as a strict path-parameter schema —
 * one definition (the catalog), not a second one in this file.
 * Undefined when the route has no path parameters.
 */
function paramsSchema(route: { params?: CatalogRouteParam[] }): z.ZodTypeAny | undefined {
  if (!route.params?.length) return undefined;
  return z.object(Object.fromEntries(route.params.map((p) => [p.name, z.string()])));
}

export function registerCommercialRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  // 1. Programmatically register all COMMERCIAL_ROUTES using shared CBO Zod schemas.
  const SOC_ROUTE_IDS = new Set(["referralBalance", "referralRecordEarn", "referralRules", "referralAttribute", "lifecyclePreferences", "lifecycleWelcome", "lifecycleDigestSend", "lifecycleDigestRunDue", "lifecycleUnsubscribe", "referralCodeRules", "referralCodeIssue", "referralCodes", "referralCodeRevoke", "referralCodeRedeem", "referralCodesMine", "referralCodesMineRevoke", "referralCodesBalance"]);
  for (const route of COMMERCIAL_ROUTES.filter((r) => SOC_ROUTE_IDS.has(r.id))) {
    for (const method of route.methods) {
      const m = method.toLowerCase() as "get" | "post";
      const schemas = cboSchemasFor("commercial", route.id, method);
      const path = toOpenApiPath(route.bare, true);
      registerBridgedDomainRoute(app, {
        method: m,
        path,
        tag: TAG,
        summary: `Commercial ${method} ${route.id}`,
        requestParams: paramsSchema(route),
        // The registry request is the body for a POST and the query
        // for a GET. An empty registry request means the handler
        // reads no body — no requestBody is declared (slice-2
        // seed-canonical precedent; versionApprove /
        // versionDeactivate carry the shared empty schema).
        requestBody:
          m !== "get" && schemas.request !== EMPTY_CBO_REQUEST_SCHEMA
            ? (schemas.request as unknown as z.ZodTypeAny)
            : undefined,
        requestQuery: m === "get" ? (schemas.request as unknown as z.ZodTypeAny) : undefined,
        responseSchema: schemas.response as unknown as z.ZodTypeAny,
        handler: wrapPaymentsChain,
      });
    }
  }

  // 3. Non-CBO commercial, ads, referrals & assurance endpoints.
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
    // #7706: live legacy ads/referrals/payments routes registered.
    { method: "post", path: "/api/referrals/click", summary: "Record referral click", handler: wrapCommercial, requestBody: ClickBeaconBodySchema.partial(), responseSchema: ClickBeaconResponseSchema },
  ];

  for (const r of extraRoutes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG });
  }
}

const commercialApp = createDomainOpenApiApp();
registerCommercialRoutes(commercialApp);

export async function handleUnifiedCommercialRoutes(
  request: Request,
  env: Env,
  _url: URL,
  _path: string,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  return dispatchOpenApiDomainApp(commercialApp, request, env, ctx);
}
