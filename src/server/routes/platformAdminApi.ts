/**
 * Issue #6855 (Epic #6853, Slice 2 — Platform, Admin, Tenant, Account & Ops APIs):
 * Stateless Worker router for all Platform/Admin/Ops `/api/*` endpoints that
 * previously fell through `src/server/routes/core.ts` into `ORCHESTRATOR_AGENT` DO.
 *
 * Mounted before the `/api/*` DO catch-all so 100% of traffic for these
 * endpoints executes directly in the Worker against D1 (`AGENT_DB`) with zero
 * Durable Object dependency.
 */
import type { Env } from "../../types";
import {
  authenticateWorkerApiRequest,
  createWorkerAuditFn,
} from "./workerApiDispatch";
import { handlePlatformUsersRoutes } from "../../agents/routes/platformUsers";
import { handlePlatformTenantRoutes } from "../../agents/routes/platformTenants";
import { handlePlatformAccountRoutes } from "../../agents/routes/platformAccounts";
import { handlePlatformChannelRoutes } from "../../agents/routes/platformChannels";
import { handleServiceUserRoutes } from "../../agents/routes/serviceUser";
import { handleDelegationRoutes } from "../../agents/routes/delegations";
import { handleAdminTenantQueueRoutes } from "../../agents/routes/adminTenantQueues";
import { handleKvWipeRoutes } from "../../agents/routes/kvWipe";
import { handleDataLifecycleRoutes } from "../../agents/routes/dataLifecycle";
import { handleDlqRoutes } from "../../agents/routes/dlq";
import { handleAccountBindingRoutes } from "../../agents/routes/accountBindings";

const PLATFORM_ADMIN_PREFIXES = [
  "/api/platform/",
  "/api/admin/service-user",
  "/api/admin/tenants",
  "/api/queues/",
  "/api/iaaa/delegations",
  "/api/maintenance/kv-wipe",
  "/api/data-lifecycle/",
  "/api/ops/dlq/",
  "/api/broker/account-binding",
] as const;

export function isPlatformAdminWorkerApiPath(path: string): boolean {
  return PLATFORM_ADMIN_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(prefix),
  );
}

/**
 * Handles Platform, Admin, Tenant, Account, Service-User, Delegation,
 * Queue-Admin, KV-Wipe, Data-Lifecycle, DLQ, and Account-Binding `/api/*`
 * routes statelessly in the Worker. Returns `null` for non-matching paths.
 */
export async function handlePlatformAdminWorkerRoutes(
  request: Request,
  env: Env,
  url: URL,
  path: string,
  executionWaiter?: (promise: Promise<unknown>) => void,
): Promise<Response | null> {
  if (!isPlatformAdminWorkerApiPath(path)) return null;

  const auth = await authenticateWorkerApiRequest(request, env, url, path);
  if (!auth.ok) return auth.response;

  const { userLogin, subPath, normalizedRequest } = auth;
  const audit = createWorkerAuditFn(env, userLogin, executionWaiter);
  const subUrl = new URL(normalizedRequest.url);

  const handlers: Array<() => Promise<Response | null>> = [
    () =>
      handleDlqRoutes(normalizedRequest, subUrl, subPath, userLogin, { env }),
    () =>
      handlePlatformUsersRoutes(normalizedRequest, subUrl, subPath, userLogin, {
        env,
        audit,
      }),
    () =>
      handlePlatformTenantRoutes(normalizedRequest, subUrl, subPath, userLogin, {
        env,
        audit,
      }),
    () =>
      handlePlatformAccountRoutes(
        normalizedRequest,
        subUrl,
        subPath,
        userLogin,
        { env, audit },
      ),
    () =>
      handlePlatformChannelRoutes(
        normalizedRequest,
        subUrl,
        subPath,
        userLogin,
        { env, audit },
      ),
    () =>
      handleAccountBindingRoutes(
        normalizedRequest,
        subUrl,
        subPath,
        userLogin,
        { env, legacySessionId: userLogin },
      ),
    () =>
      handleServiceUserRoutes(normalizedRequest, subUrl, subPath, userLogin, {
        env,
        audit,
      }),
    () =>
      // delegations.ts matches `/api/iaaa/delegations*` unstripped.
      handleDelegationRoutes(normalizedRequest, url, path, userLogin, {
        env,
        audit,
      }),
    () =>
      handleAdminTenantQueueRoutes(
        normalizedRequest,
        subUrl,
        subPath,
        userLogin,
        { env, audit },
      ),
    () =>
      handleKvWipeRoutes(normalizedRequest, subUrl, subPath, userLogin, {
        env,
        audit,
      }),
    () =>
      handleDataLifecycleRoutes(normalizedRequest, subUrl, subPath, userLogin, {
        env,
        audit,
      }),
  ];

  for (const run of handlers) {
    const res = await run();
    if (res) return res;
  }

  return null;
}
