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
import { PLATFORM_ROUTES } from "../../data/platformUrlCatalog";

/**
 * Family prefixes for the platform catalog routes, derived from the
 * catalog — never hardcoded here. A hardcoded platform path literal
 * anywhere in `src/` outside the catalog module fails the #5610 pin
 * (`tests/platform_url_catalog_5610.test.ts`), so the router reads the
 * families out of `PLATFORM_ROUTES` instead of spelling them.
 *
 * For each route, the family is the bare path with the template tail
 * stripped ("/:tenantId" onward) and, for suffix routes with more than
 * one segment, the last segment dropped. #6978: the users, tenants, and
 * channels families were not matched by the prefixes below, so they fell
 * through to core.ts's 404 after #6858 retired the DO forwarder.
 */
function catalogFamilyPrefix(bare: string): string {
  const withoutTemplate = bare.split("/:")[0];
  const segments = withoutTemplate.split("/").filter(Boolean);
  const family = segments.length > 1 ? segments.slice(0, -1) : segments;
  return `/api/${family.join("/")}`;
}

const PLATFORM_CATALOG_PREFIXES: readonly string[] = [
  ...new Set(PLATFORM_ROUTES.map((r) => catalogFamilyPrefix(r.bare))),
];

const PLATFORM_ADMIN_PREFIXES = [
  "/api/platform/",
  "/api/admin/service-user",
  "/api/admin/tenants",
  ...PLATFORM_CATALOG_PREFIXES,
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
        { env },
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
