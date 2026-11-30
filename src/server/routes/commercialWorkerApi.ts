/**
 * Issue #6871 (Epic #6853, Slice 4C — Commercial, Categories, Revenue, Ads & Referrals APIs):
 * Stateless Worker router for `/api/categories*`, `/api/revenue`, `/api/external-ads*`,
 * `/api/referrals*`, and `/api/ads*` backed by D1 (`AGENT_DB`) via `buildMarketplacePorts`.
 */
import type { Env } from "../../types";
import {
  authenticateWorkerApiRequest,
  createWorkerAuditFn,
} from "./workerApiDispatch";
import {
  handleAdsRevenueReferralsRoutes,
  handleReferralsAdsRoutes,
} from "../../agents/routes/adsRevenueReferrals";

const COMMERCIAL_WORKER_PREFIXES = [
  "/api/categories",
  "/api/revenue",
  "/api/external-ads",
  "/api/referrals",
  "/api/ads",
] as const;

export function isCommercialWorkerApiPath(path: string): boolean {
  return COMMERCIAL_WORKER_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(prefix + "/"),
  );
}

export async function handleCommercialWorkerRoutes(
  request: Request,
  env: Env,
  url: URL,
  path: string,
  executionWaiter?: (promise: Promise<unknown>) => void,
): Promise<Response | null> {
  if (!isCommercialWorkerApiPath(path)) return null;

  const auth = await authenticateWorkerApiRequest(request, env, url, path);
  if (!auth.ok) return auth.response;

  const { userLogin, subPath, normalizedRequest } = auth;
  const audit = createWorkerAuditFn(env, userLogin, executionWaiter);
  const subUrl = new URL(normalizedRequest.url);

  const inventoryRes = await handleAdsRevenueReferralsRoutes(
    normalizedRequest,
    subUrl,
    subPath,
    userLogin,
    { env, audit },
  );
  if (inventoryRes) return inventoryRes;

  const communityRes = await handleReferralsAdsRoutes(
    normalizedRequest,
    subUrl,
    subPath,
    userLogin,
    { env, audit },
  );
  if (communityRes) return communityRes;

  return null;
}
