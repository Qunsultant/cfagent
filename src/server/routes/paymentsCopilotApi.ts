/**
 * Issue #6857 (Epic #6853, Slice 4 — Payments, Assurance & Copilot Worker APIs):
 * Stateless Worker router for `/api/assurance/payment-workflow/*` (and
 * sibling Worker-ready endpoints) that previously fell through
 * `src/server/routes/core.ts` into `ORCHESTRATOR_AGENT` DO.
 */
import type { Env } from "../../types";
import { authenticateWorkerApiRequest } from "./workerApiDispatch";
import { handlePaymentAssuranceLiveRoutes } from "../../agents/routes/paymentAssuranceLive";

const PAYMENTS_COPILOT_PREFIXES = [
  "/api/assurance/payment-workflow/",
] as const;

export function isPaymentsCopilotWorkerApiPath(path: string): boolean {
  return PAYMENTS_COPILOT_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(prefix),
  );
}

export async function handlePaymentsCopilotWorkerRoutes(
  request: Request,
  env: Env,
  url: URL,
  path: string,
): Promise<Response | null> {
  if (!isPaymentsCopilotWorkerApiPath(path)) return null;

  const auth = await authenticateWorkerApiRequest(request, env, url, path);
  if (!auth.ok) return auth.response;

  const { userLogin, normalizedRequest } = auth;
  // paymentAssuranceLive.ts matches `/api/assurance/payment-workflow/*` unstripped.
  return handlePaymentAssuranceLiveRoutes(
    normalizedRequest,
    url,
    path,
    userLogin,
    { env },
  );
}
