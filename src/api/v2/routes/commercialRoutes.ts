/**
 * Unified OpenAPIHono Commercial, Billing, Subscriptions & Payments routes
 * (Domain #5 of docs/architecture/application/api-domains.md; #7347 / #7352 Wave 3B).
 *
 * Derives CBO commercial & platform route paths programmatically from
 * `COMMERCIAL_ROUTES` and `PLATFORM_ROUTES` and reuses `cboSchemasFor`
 * (`src/api/commercialSchemas.ts`) with zero literal catalog strings (#2846 / #5610).
 */
import { OpenAPIHono, z } from "@hono/zod-openapi";
import { cboSchemasFor } from "../../commercialSchemas";
import { COMMERCIAL_ROUTES } from "../../../data/commercialUrlCatalog";
import { PLATFORM_ROUTES } from "../../../data/platformUrlCatalog";
import { handleCommercialWorkerRoutes } from "../../../server/routes/commercialWorkerApi";
import { handlePaymentsCopilotWorkerRoutes } from "../../../server/routes/paymentsCopilotApi";
import { handlePaymentsWorkerRoutes } from "../../../server/routes/paymentsWorkerApi";
import { handlePlatformAdminWorkerRoutes } from "../../../server/routes/platformAdminApi";
import { handlePlatformPaymentsRoutes } from "../../../server/routes/platform";
import { handlePrivacyChainsRoutes } from "../../../server/routes/privacy";
import type { Env } from "../../../types";
import { GenericDomainRecordSchema, GenericDomainRequestSchema } from "../domainSchemas";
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
        requestBody: m === "post" ? (schemas?.request as unknown as z.ZodTypeAny) : undefined,
        requestQuery: m === "get" ? (schemas?.request as unknown as z.ZodTypeAny) : undefined,
        responseSchema: (schemas?.response as unknown as z.ZodTypeAny) ?? GenericDomainRecordSchema,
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
        requestBody: m !== "get" ? (schemas?.request as unknown as z.ZodTypeAny) : undefined,
        requestQuery: m === "get" ? (schemas?.request as unknown as z.ZodTypeAny) : undefined,
        responseSchema: (schemas?.response as unknown as z.ZodTypeAny) ?? GenericDomainRecordSchema,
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
  }> = [
    { method: "get", path: "/api/categories", summary: "List marketplace categories", handler: wrapCommercial },
    { method: "post", path: "/api/categories", summary: "Update marketplace categories", handler: wrapCommercial, requestBody: GenericDomainRequestSchema },
    { method: "get", path: "/api/revenue", summary: "Read marketplace revenue summary", handler: wrapCommercial },
    { method: "get", path: "/api/referrals", summary: "List referral codes", handler: wrapCommercial },
    { method: "post", path: "/api/referrals", summary: "Create referral code", handler: wrapCommercial, requestBody: GenericDomainRequestSchema },
    { method: "get", path: "/api/ads", summary: "List ads inventory", handler: wrapCommercial },
    { method: "post", path: "/api/ads", summary: "Create or update ad placement", handler: wrapCommercial, requestBody: GenericDomainRequestSchema },
    { method: "get", path: "/api/external-ads", summary: "List external ad campaigns", handler: wrapCommercial },
    { method: "post", path: "/api/external-ads", summary: "Manage external ad campaign", handler: wrapCommercial, requestBody: GenericDomainRequestSchema },
    { method: "get", path: "/api/payments/webhook", summary: "Inspect payment webhook status", handler: wrapPaymentsChain },
    { method: "post", path: "/api/payments/webhook", summary: "Handle signed Stripe/payment webhook", handler: wrapPaymentsChain },
    { method: "post", path: "/payments/webhook", summary: "Handle signed payment webhook (bare alias)", handler: wrapPaymentsChain },
    {
      method: "get",
      path: "/api/products/catalog",
      summary: "List marketplace product catalog",
      handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path),
    },
    {
      method: "get",
      path: "/api/assurance/payment-workflow/status",
      summary: "Read payment assurance workflow live status",
      handler: (req, env, url, path) => handlePaymentsCopilotWorkerRoutes(req, env, url, path),
    },
    {
      method: "post",
      path: "/api/assurance/payment-workflow/run",
      summary: "Trigger payment assurance live check",
      handler: (req, env, url, path) => handlePaymentsCopilotWorkerRoutes(req, env, url, path),
      requestBody: GenericDomainRequestSchema,
    },
  ];

  for (const r of extraRoutes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG, responseSchema: GenericDomainRecordSchema });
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
