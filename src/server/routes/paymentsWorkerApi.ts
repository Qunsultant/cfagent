/**
 * Issue #6882 (Epic #6853) — Worker + D1 router for Payments,
 * AgenticPayments, Commercial, Billing, Subscriptions, CfPay, Store,
 * Products, Bundles, PriceCatalogue, RunsPacks, FreeAccess, and Premium
 * `/api/*` endpoints.
 *
 * Executes statelessly in the Worker using D1 (`env.AGENT_DB`) with zero
 * Durable Object forwarding.
 */
import type { Env } from "../../types";
import { handlePaymentsRoutes } from "../../agents/routes/payments";
import { handleAgenticPaymentsRoutes } from "../../agents/routes/agenticPayments";
import { handlePremiumRoutes } from "../../agents/routes/premium";
import { createEnsuredAuditPolicyAdapter } from "../../data/createAuditPolicyPorts";
import { authenticateWorkerApiRequest, createWorkerAuditFn } from "./workerApiDispatch";

const PAYMENTS_WORKER_PREFIXES = [
  "/api/payments",
  "/api/commercial",
  "/api/billing",
  "/api/subscriptions",
  "/api/cfpay",
  "/api/store",
  "/api/products",
  "/api/bundles",
  "/api/price-catalogue",
  "/api/runs-packs",
  "/api/free-access",
  "/api/premium",
] as const;

function isPaymentsWorkerPath(path: string): boolean {
  return PAYMENTS_WORKER_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

/**
 * Handles `/api/payments*`, `/api/commercial*`, `/api/billing*`,
 * `/api/subscriptions*`, `/api/cfpay*`, `/api/store*`, `/api/products*`,
 * `/api/bundles*`, `/api/price-catalogue*`, `/api/runs-packs*`,
 * `/api/free-access*`, and `/api/premium*` in the Worker + D1.
 */
export async function handlePaymentsWorkerRoutes(
  request: Request,
  env: Env,
  url: URL,
  path: string,
): Promise<Response | null> {
  if (!isPaymentsWorkerPath(path)) return null;

  const auth = await authenticateWorkerApiRequest(request, env, url, path);
  if (!auth.ok) return auth.response;

  const { userLogin, subPath, normalizedRequest } = auth;
  const sessionId = userLogin;
  const normalizedUrl = new URL(normalizedRequest.url);
  const auditFn = createWorkerAuditFn(env, sessionId);

  const paymentsRes = await handlePaymentsRoutes(
    normalizedRequest,
    normalizedUrl,
    subPath,
    sessionId,
    {
      env,
      audit: auditFn,
      getAuditPolicyPort: () => createEnsuredAuditPolicyAdapter(env as { AGENT_DB?: unknown }),
    },
  );
  if (paymentsRes) return paymentsRes;

  const agenticRes = await handleAgenticPaymentsRoutes(
    normalizedRequest,
    normalizedUrl,
    subPath,
    sessionId,
    {
      env,
      audit: auditFn,
      getAuditPolicyPort: () => createEnsuredAuditPolicyAdapter(env as { AGENT_DB?: unknown }),
    } as never,
  );
  if (agenticRes) return agenticRes;

  if (subPath === "/premium" || subPath.startsWith("/premium/")) {
    const premiumRes = await handlePremiumRoutes(
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
      {
        env,
      },
    );
    if (premiumRes) return premiumRes;
  }

  return null;
}
