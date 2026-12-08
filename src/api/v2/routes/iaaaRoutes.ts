/**
 * Unified OpenAPIHono Access & Identity (IAAA) & Governance routes
 * (Domain #3 of docs/architecture/application/api-domains.md; #7347 / #7352 Wave 3B).
 */
import { OpenAPIHono, z } from "@hono/zod-openapi";
import {
  handleAuthIaaaRoutes,
  handleAuthMeRoutes,
} from "../../../server/routes/auth";
import { handlePlatformAdminWorkerRoutes } from "../../../server/routes/platformAdminApi";
import type { Env } from "../../../types";
import {
  GenericDomainRecordSchema,
  GenericDomainRequestSchema,
  GovernanceSeedHaltResponseSchema,
  IaaaAccessRequestsResponseSchema,
  IaaaMembershipMutationBodySchema,
  ROUTE_SCHEMAS,
} from "../domainSchemas";
import {
  createDomainOpenApiApp,
  dispatchOpenApiDomainApp,
  registerBridgedDomainRoute,
  type DomainHandlerFn,
  type DomainHonoEnv,
} from "./domainBridge";

const TAG = "Access & identity";

const wrapMeIaaa: DomainHandlerFn = (req, env, url, path) =>
  handleAuthMeRoutes(req, env, url, path);

const wrapIaaaLifecycle: DomainHandlerFn = (req, env, url, path) =>
  handleAuthIaaaRoutes(req, env, url, path);

const wrapPlatformAdmin: DomainHandlerFn = (req, env, url, path, waiter) =>
  handlePlatformAdminWorkerRoutes(req, env, url, path, waiter);

export function registerIaaaRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  const routes: Array<{
    method: "get" | "post" | "put" | "patch" | "delete";
    path: string;
    summary: string;
    handler: DomainHandlerFn;
    requestBody?: z.ZodTypeAny;
    responseSchema?: z.ZodTypeAny;
  }> = [
    {
      method: "get",
      path: "/api/iaaa/overview",
      summary: "Caller identity overview, memberships, genesis, and recent audit events",
      handler: wrapMeIaaa,
      responseSchema: ROUTE_SCHEMAS.IaaaOverviewResponse as unknown as z.ZodTypeAny,
    },
    {
      method: "post",
      path: "/api/governance/seed-halt",
      summary: "Seed governance halt cutover state",
      handler: wrapMeIaaa,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GovernanceSeedHaltResponseSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/access-request",
      summary: "Submit an IAAA access request",
      handler: wrapIaaaLifecycle,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/iaaa/access-requests",
      summary: "List IAAA access requests",
      handler: wrapIaaaLifecycle,
      responseSchema: IaaaAccessRequestsResponseSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/access-request/decision",
      summary: "Decide an IAAA access request",
      handler: wrapIaaaLifecycle,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/iaaa/memberships",
      summary: "List IAAA memberships",
      handler: wrapIaaaLifecycle,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/membership/grant",
      summary: "Grant an IAAA membership",
      handler: wrapIaaaLifecycle,
      requestBody: IaaaMembershipMutationBodySchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/membership/revoke",
      summary: "Revoke an IAAA membership",
      handler: wrapIaaaLifecycle,
      requestBody: IaaaMembershipMutationBodySchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/membership/edit",
      summary: "Edit an IAAA membership",
      handler: wrapIaaaLifecycle,
      requestBody: IaaaMembershipMutationBodySchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/permission/deny",
      summary: "Add an explicit permission denial",
      handler: wrapIaaaLifecycle,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/permission/clear",
      summary: "Clear an explicit permission denial",
      handler: wrapIaaaLifecycle,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/iaaa/role-grants",
      summary: "List role grants",
      handler: wrapIaaaLifecycle,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/role-grants/grant",
      summary: "Grant role binding",
      handler: wrapIaaaLifecycle,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/role-grants/revoke",
      summary: "Revoke role binding",
      handler: wrapIaaaLifecycle,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/iaaa/logged-in-users",
      summary: "List logged-in principals",
      handler: wrapIaaaLifecycle,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/logged-in-users/revoke",
      summary: "Revoke active logged-in session",
      handler: wrapIaaaLifecycle,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/iaaa/quota-usage",
      summary: "Read caller or tenant quota usage",
      handler: wrapIaaaLifecycle,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/quota-usage/override",
      summary: "Override tenant quota usage limit",
      handler: wrapIaaaLifecycle,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/iaaa/policy-proposals",
      summary: "List policy proposals",
      handler: wrapIaaaLifecycle,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/iaaa/policy-proposals/active",
      summary: "Read active policy version",
      handler: wrapIaaaLifecycle,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/policy-proposals/preview",
      summary: "Preview policy proposal impact",
      handler: wrapIaaaLifecycle,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/policy-proposals/propose",
      summary: "Create a policy proposal",
      handler: wrapIaaaLifecycle,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/policy-proposals/approve",
      summary: "Approve a policy proposal",
      handler: wrapIaaaLifecycle,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/policy-proposals/reject",
      summary: "Reject a policy proposal",
      handler: wrapIaaaLifecycle,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/policy-proposals/promote",
      summary: "Promote an approved policy proposal",
      handler: wrapIaaaLifecycle,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/iaaa/bootstrap-proposals",
      summary: "List bootstrap proposals",
      handler: wrapIaaaLifecycle,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/iaaa/bootstrap-proposals/current",
      summary: "Read current bootstrap state",
      handler: wrapIaaaLifecycle,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/bootstrap-proposals/propose",
      summary: "Submit a bootstrap proposal",
      handler: wrapIaaaLifecycle,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/bootstrap-proposals/approve",
      summary: "Approve a bootstrap proposal",
      handler: wrapIaaaLifecycle,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/bootstrap-proposals/reject",
      summary: "Reject a bootstrap proposal",
      handler: wrapIaaaLifecycle,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/bootstrap-proposals/confirm-applied",
      summary: "Confirm bootstrap proposal applied",
      handler: wrapIaaaLifecycle,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/iaaa/stale-identities",
      summary: "List stale identity records",
      handler: wrapIaaaLifecycle,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/stale-identities/cleanup",
      summary: "Clean up stale identity records",
      handler: wrapIaaaLifecycle,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/membership-index/repair",
      summary: "Repair membership index",
      handler: wrapIaaaLifecycle,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/iaaa/identity/lookup",
      summary: "Look up canonical identity",
      handler: wrapIaaaLifecycle,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/iaaa/identity/profile",
      summary: "Read identity profile",
      handler: wrapIaaaLifecycle,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/iaaa/identity-profile/config",
      summary: "Read identity profile configuration",
      handler: wrapIaaaLifecycle,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/identity-profile/config",
      summary: "Update identity profile configuration",
      handler: wrapIaaaLifecycle,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/deactivate",
      summary: "Self-service deactivate account",
      handler: wrapIaaaLifecycle,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/offboard",
      summary: "Admin offboard principal",
      handler: wrapIaaaLifecycle,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/security/pdp",
      summary: "Evaluate policy decision point (PDP)",
      handler: wrapIaaaLifecycle,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/security/pep",
      summary: "Inspect policy enforcement point (PEP)",
      handler: wrapIaaaLifecycle,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/security/pip",
      summary: "Inspect policy information point (PIP)",
      handler: wrapIaaaLifecycle,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/iaaa/delegations",
      summary: "List active IAAA delegations",
      handler: wrapPlatformAdmin,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/iaaa/delegations",
      summary: "Create an IAAA delegation",
      handler: wrapPlatformAdmin,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/admin/service-user",
      summary: "List or read service users",
      handler: wrapPlatformAdmin,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/admin/service-user",
      summary: "Create or update service user",
      handler: wrapPlatformAdmin,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
  ];

  for (const r of routes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG, responseSchema: r.responseSchema ?? GenericDomainRecordSchema });
  }
}

const iaaaApp = createDomainOpenApiApp();
registerIaaaRoutes(iaaaApp);

export async function handleUnifiedIaaaRoutes(
  request: Request,
  env: Env,
  _url: URL,
  _path: string,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  return dispatchOpenApiDomainApp(iaaaApp, request, env, ctx);
}
