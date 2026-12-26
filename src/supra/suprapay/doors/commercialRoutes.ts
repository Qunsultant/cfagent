/**
 * SupraPay commercial doors (SupraVia Phase B batch 1, #7388;
 * programme #7677). This capability's slice of the former
 * commercial/billing/payments route family, categorized under
 * SupraPay in the catalogue with response projection enforced at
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
import { handlePaymentsCopilotWorkerRoutes } from "../../../server/routes/paymentsCopilotApi";
import {
  PassthroughResponseSchema,
  PaymentConfirmBodySchema,
  PaymentConfirmResponseSchema,
  PaymentCreateBodySchema,
  PaymentCreateResponseSchema,
  PaymentWebhookQuerySchema,
  PaymentWebhookResponseSchema,
  PaymentWebhookStatusResponseSchema,
  PaymentWorkflowStatusQuerySchema,
  PaymentWorkflowStatusResponseSchema,
  PaymentsStatusResponseSchema,
  PaymentsTransactionsQuerySchema,
  PaymentsTransactionsResponseSchema,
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

/** Commercial catalog ids owned by SupraPay. */
export const SUPRAPAY_COMMERCIAL_ROUTE_IDS = ["accountCredits", "submit", "submissionStatus", "bundleCheckout", "bundlePurchase", "topUpCheckout", "topUpConfirm", "channelCheckout", "channelPurchase", "channelPurchases", "channelReconcile", "submissionCheckPayment", "goalCommand", "runsPackCheckout", "runsPackConfirm"] as const;

export function registerSupraPayCommercialRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  registerCatalogDoorRoutes(app, {
    tag: "SupraPay",
    kind: "Commercial",
    entries: COMMERCIAL_ROUTES.filter((r) =>
      (SUPRAPAY_COMMERCIAL_ROUTE_IDS as readonly string[]).includes(r.id),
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
    { method: "get", path: "/api/payments/status", summary: "Read payment gateway status and agent DIDs", handler: wrapPaymentsChain, responseSchema: PaymentsStatusResponseSchema },
    { method: "get", path: "/api/payments/transactions", summary: "List payment transaction ledger", handler: wrapPaymentsChain, requestQuery: PaymentsTransactionsQuerySchema, responseSchema: PaymentsTransactionsResponseSchema },
    { method: "post", path: "/api/payments/create", summary: "Create payment draft (HITL) or checkout (immediate)", handler: wrapPaymentsChain, requestBody: PaymentCreateBodySchema.partial(), responseSchema: PaymentCreateResponseSchema },
    { method: "post", path: "/api/payments/confirm", summary: "Confirm or reject a payment draft", handler: wrapPaymentsChain, requestBody: PaymentConfirmBodySchema.partial(), responseSchema: PaymentConfirmResponseSchema },
  ];
  for (const r of extraRoutes) {
    registerBridgedDomainRoute(app, { ...r, tag: "SupraPay", projectResponse: true });
  }
}
