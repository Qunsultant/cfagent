/**
 * @deprecated Superseded by the capability commercial doors
 * (SupraVia Phase B batch 1, #7388): src/supra/suprasku/doors/,
 * suprasub/doors/, suprapay/doors/, suprasoc/doors/,
 * supramkt/doors/, suprarev/doors/, suprasec/doors/
 * (commercialRoutes.ts in each). Archived lossless per gitops
 * §22 — nothing deleted, no bridge/fallback/alias kept.
 */
/**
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
import { PLATFORM_ROUTES } from "../../../data/platformUrlCatalog";
import { handleCommercialWorkerRoutes } from "../../../server/routes/commercialWorkerApi";
import { handlePaymentsCopilotWorkerRoutes } from "../../../server/routes/paymentsCopilotApi";
import { handlePaymentsWorkerRoutes } from "../../../server/routes/paymentsWorkerApi";
import { handlePlatformAdminWorkerRoutes } from "../../../server/routes/platformAdminApi";
import { handlePlatformPaymentsRoutes } from "../../../server/routes/platform";
import { handlePrivacyChainsRoutes } from "../../../server/routes/privacy";
import type { Env } from "../../../types";
import {
  AdBodySchema,
  AdSaveResponseSchema,
  AdsListResponseSchema,
  CategoriesListResponseSchema,
  CategoryBodySchema,
  CategorySaveResponseSchema,
  ExternalAdBodySchema,
  ExternalAdSaveResponseSchema,
  ExternalAdsListResponseSchema,
  PassthroughResponseSchema,
  PaymentWebhookQuerySchema,
  PaymentWebhookResponseSchema,
  PaymentWebhookStatusResponseSchema,
  PaymentWorkflowStatusQuerySchema,
  PaymentWorkflowStatusResponseSchema,
  ProductCatalogResponseSchema,
  ReferralBodySchema,
  ReferralCreateResponseSchema,
  ReferralsListResponseSchema,
  RevenueSummaryResponseSchema,
  AdClickBodySchema, AdsBannerConfigResponseSchema,
  ClickBeaconBodySchema, ClickBeaconResponseSchema,
  PaymentConfirmBodySchema, PaymentConfirmResponseSchema,
  PaymentCreateBodySchema, PaymentCreateResponseSchema,
  PaymentsStatusResponseSchema, PaymentsTransactionsQuerySchema,
  PaymentsTransactionsResponseSchema,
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
  for (const route of COMMERCIAL_ROUTES) {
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

  // 2. Programmatically register all PLATFORM_ROUTES using shared CBO Zod schemas.
  for (const route of PLATFORM_ROUTES) {
    for (const method of route.methods) {
      const m = method.toLowerCase() as "get" | "post" | "put" | "patch";
      const schemas = cboSchemasFor("platform", route.id, method);
      const path = toOpenApiPath(route.bare, true);
      registerBridgedDomainRoute(app, {
        method: m,
        path,
        tag: TAG,
        summary: `Platform ${method} ${route.id}`,
        requestParams: paramsSchema(route),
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
      path: "/api/revenue",
      summary: "Read marketplace revenue summary",
      handler: wrapCommercial,
      responseSchema: RevenueSummaryResponseSchema,
    },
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
    {
      method: "get",
      path: "/api/payments/webhook",
      summary: "Inspect payment webhook status",
      handler: wrapPaymentsChain,
      // No GET branch serves the webhook (handlers/payments.ts is
      // POST-only); the chain answers 404 {error: "Not found"}.
      responseSchema: PaymentWebhookStatusResponseSchema,
    },
    {
      method: "post",
      path: "/api/payments/webhook",
      summary: "Handle signed Stripe/payment webhook",
      handler: wrapPaymentsChain,
      // The body is raw and signature-verified, so no requestBody
      // is declared; the provider rides the query string.
      requestQuery: PaymentWebhookQuerySchema,
      responseSchema: PaymentWebhookResponseSchema,
    },
    {
      method: "post",
      path: "/payments/webhook",
      summary: "Handle signed payment webhook (bare alias)",
      handler: wrapPaymentsChain,
      requestQuery: PaymentWebhookQuerySchema,
      responseSchema: PaymentWebhookResponseSchema,
    },
    {
      method: "get",
      path: "/api/products/catalog",
      summary: "List marketplace product catalog",
      handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path),
      responseSchema: ProductCatalogResponseSchema,
    },
    {
      method: "get",
      path: "/api/assurance/payment-workflow/status",
      summary: "Read payment assurance workflow live status",
      handler: (req, env, url, path) => handlePaymentsCopilotWorkerRoutes(req, env, url, path),
      requestQuery: PaymentWorkflowStatusQuerySchema,
      responseSchema: PaymentWorkflowStatusResponseSchema,
    },
    {
      method: "post",
      path: "/api/assurance/payment-workflow/run",
      summary: "Trigger payment assurance live check",
      handler: (req, env, url, path) => handlePaymentsCopilotWorkerRoutes(req, env, url, path),
      // Dead route: no handler branch serves it anywhere in
      // src/server (the assurance handler serves start / event /
      // status / check-payment only). Kept declared with the
      // passthrough and no requestBody — the slice-2 dead-route
      // precedent; deleting it is a later slice's decision.
      responseSchema: PassthroughResponseSchema,
    },
    // #7706: live legacy ads/referrals/payments routes registered.
    { method: "get", path: "/api/ads/banner-config", summary: "Read server-resolved ad banner config", handler: wrapCommercial, responseSchema: AdsBannerConfigResponseSchema },
    { method: "post", path: "/api/ads/click", summary: "Record sponsored ad click", handler: wrapCommercial, requestBody: AdClickBodySchema.partial(), responseSchema: ClickBeaconResponseSchema },
    { method: "post", path: "/api/external-ads/impression", summary: "Record external ad impression", handler: wrapCommercial, requestBody: ClickBeaconBodySchema.partial(), responseSchema: ClickBeaconResponseSchema },
    { method: "post", path: "/api/external-ads/click", summary: "Record external ad click", handler: wrapCommercial, requestBody: ClickBeaconBodySchema.partial(), responseSchema: ClickBeaconResponseSchema },
    { method: "post", path: "/api/referrals/click", summary: "Record referral click", handler: wrapCommercial, requestBody: ClickBeaconBodySchema.partial(), responseSchema: ClickBeaconResponseSchema },
    { method: "get", path: "/api/payments/status", summary: "Read payment gateway status and agent DIDs", handler: wrapPaymentsChain, responseSchema: PaymentsStatusResponseSchema },
    { method: "get", path: "/api/payments/transactions", summary: "List payment transaction ledger", handler: wrapPaymentsChain, requestQuery: PaymentsTransactionsQuerySchema, responseSchema: PaymentsTransactionsResponseSchema },
    { method: "post", path: "/api/payments/create", summary: "Create payment draft (HITL) or checkout (immediate)", handler: wrapPaymentsChain, requestBody: PaymentCreateBodySchema.partial(), responseSchema: PaymentCreateResponseSchema },
    { method: "post", path: "/api/payments/confirm", summary: "Confirm or reject a payment draft", handler: wrapPaymentsChain, requestBody: PaymentConfirmBodySchema.partial(), responseSchema: PaymentConfirmResponseSchema },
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
