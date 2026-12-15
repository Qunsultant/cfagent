/**
 * Unified OpenAPIHono Access & Identity (IAAA) & Governance routes
 * (Domain #3 of docs/architecture/application/api-domains.md; #7347 / #7352 Wave 3B).
 *
 * #7388 slice 7 (the LAST slice): every route carries strict per-field
 * z.object request and response schemas from src/api/v2/domainSchemas.ts
 * (responses strict + `.catchall(z.unknown())`), derived from the handlers
 * (src/supra/suprasec/doors/authHandlers.ts handleAuthMeRoutes/handleAuthIaaaRoutes,
 * src/supra/suprasec/doors/serviceUser.ts,
 * src/supra/suprasec/doors/delegations.ts).
 * Request bodies are `.partial()` at the route site (the slice-1
 * auth-first pattern): each handler authenticates first and enforces
 * presence with its own statuses and messages, so the route schema
 * documents field names/types but does not enforce presence.
 *
 * Verified corrections in this slice (handler code, not docs):
 * - POST /api/v2/sec/iaaa/delegations as declared is wrong: the handler treats
 *   the bare path as list-only and 405s POST. It becomes POST
 *   /api/v2/sec/iaaa/delegations/create, with POST /api/v2/sec/iaaa/delegations/revoke
 *   added as its pair.
 * - Nine handler-served + UI-called service-user sub-paths are added
 *   (status, provision, tokens, tokens/rotate, tokens/revoke,
 *   etrade/start, etrade/verifier, etrade/revoke).
 * - GET + POST /api/v2/sec/admin/service-user are dead declarations — no
 *   handler branch serves the bare path anywhere in src/. Kept declared
 *   with PassthroughResponseSchema and no requestBody, the slice-2
 *   dead-route precedent; deletion is Phase C.
 *
 * DO inventory (verified from live code; two legs flagged for Venus's
 * ruling, nothing moved): POST /api/v2/sec/governance/seed-halt and GET|POST
 * /api/v2/sec/iaaa/identity-profile/config thread the ORCHESTRATOR_AGENT DO
 * stub; everything else in this area is Worker + D1/KV.
 */
import { OpenAPIHono, z } from "@hono/zod-openapi";
import {
  handleAuthIaaaRoutes,
  handleAuthMeRoutes,
} from "./authHandlers";
import { handlePlatformAdminWorkerRoutes } from "../../../server/routes/platformAdminApi";
import type { Env } from "../../../types";
import {
  ApiKeyMintBodySchema,
  ApiKeyRevokeResponseSchema,
  ApiKeyMintResponseSchema,
  ApiKeysResponseSchema,
  GovernanceSeedHaltResponseSchema,
  IaaaAccessRequestBodySchema,
  IaaaAccessRequestDecisionBodySchema,
  IaaaAccessRequestResponseSchema,
  IaaaAccessRequestsResponseSchema,
  IaaaActivePolicyResponseSchema,
  IaaaBootstrapCurrentResponseSchema,
  IaaaBootstrapDecisionBodySchema,
  IaaaBootstrapProposalResponseSchema,
  IaaaBootstrapProposalsResponseSchema,
  IaaaBootstrapProposeBodySchema,
  IaaaDeactivateBodySchema,
  IaaaDeactivateResponseSchema,
  IaaaDelegationCreateBodySchema,
  IaaaDelegationCreateResponseSchema,
  IaaaDelegationRevokeBodySchema,
  IaaaDelegationRevokeResponseSchema,
  IaaaDelegationsResponseSchema,
  IaaaEtradeRevokeResponseSchema,
  IaaaEtradeStartResponseSchema,
  IaaaEtradeVerifierBodySchema,
  IaaaEtradeVerifierResponseSchema,
  IaaaIdentityLookupQuerySchema,
  IaaaIdentityLookupResponseSchema,
  IaaaIdentityProfileConfigResponseSchema,
  IaaaIdentityProfileQuerySchema,
  IaaaIdentityProfileResponseSchema,
  IaaaIdpProfileConfigSchema,
  IaaaLoggedInUsersResponseSchema,
  IaaaLoggedInUsersRevokeBodySchema,
  IaaaLoggedInUsersRevokeResponseSchema,
  IaaaMembershipEditResponseSchema,
  IaaaMembershipGrantResponseSchema,
  IaaaMembershipMutationBodySchema,
  IaaaMembershipRevokeResponseSchema,
  IaaaMembershipsResponseSchema,
  IaaaMembershipIndexRepairResponseSchema,
  IaaaOffboardBodySchema,
  IaaaOffboardResponseSchema,
  IaaaPdpResponseSchema,
  IaaaPepResponseSchema,
  IaaaPermissionClearResponseSchema,
  IaaaPermissionDenialBodySchema,
  IaaaPermissionDenyResponseSchema,
  IaaaPipResponseSchema,
  IaaaPolicyDecisionBodySchema,
  IaaaPolicyPreviewResponseSchema,
  IaaaPolicyPromoteResponseSchema,
  IaaaPolicyProposalResponseSchema,
  IaaaPolicyProposalsResponseSchema,
  IaaaPolicyProposeBodySchema,
  IaaaQuotaOverrideBodySchema,
  IaaaQuotaOverrideResponseSchema,
  IaaaQuotaUsageQuerySchema,
  IaaaQuotaUsageResponseSchema,
  IaaaRoleGrantBodySchema,
  IaaaRoleGrantGrantResponseSchema,
  IaaaRoleGrantRevokeBodySchema,
  IaaaRoleGrantRevokeResponseSchema,
  IaaaRoleGrantsQuerySchema,
  IaaaRoleGrantsResponseSchema,
  IaaaServiceTokenMintBodySchema,
  IaaaServiceTokenRevokeBodySchema,
  IaaaServiceTokenRevokeResponseSchema,
  IaaaServiceTokenRotateBodySchema,
  IaaaServiceTokenSecretResponseSchema,
  IaaaServiceTokensResponseSchema,
  IaaaServiceUserProvisionBodySchema,
  IaaaServiceUserProvisionResponseSchema,
  IaaaServiceUserRevokeResponseSchema,
  IaaaServiceUserStatusResponseSchema,
  IaaaStaleIdentitiesResponseSchema,
  PassthroughResponseSchema,
  ROUTE_SCHEMAS,
} from "../../../api/v2/domainSchemas";
import {
  createDomainOpenApiApp,
  dispatchOpenApiDomainApp,
  registerBridgedDomainRoute,
  type DomainHandlerFn,
  type DomainHonoEnv,
} from "../../../api/v2/routes/domainBridge";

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
    requestParams?: z.ZodTypeAny;
    requestQuery?: z.ZodTypeAny;
    requestBody?: z.ZodTypeAny;
    responseSchema: z.ZodTypeAny;
  }> = [
    {
      method: "get",
      path: "/api/v2/sec/iaaa/overview",
      summary: "Caller identity overview, memberships, genesis, and recent audit events",
      handler: wrapMeIaaa,
      responseSchema: ROUTE_SCHEMAS.IaaaOverviewResponse as unknown as z.ZodTypeAny,
    },
    {
      method: "post",
      path: "/api/v2/sec/governance/seed-halt",
      summary: "Seed governance halt cutover state",
      handler: wrapMeIaaa,
      // No requestBody: the handler reads no body (seedGovernanceRoute.ts).
      responseSchema: GovernanceSeedHaltResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/access-request",
      summary: "Submit an IAAA access request",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body and 400s a non-tenant-admin role with its own message.
      requestBody: IaaaAccessRequestBodySchema.partial(),
      responseSchema: IaaaAccessRequestResponseSchema,
    },
    {
      method: "get",
      path: "/api/v2/sec/iaaa/access-requests",
      summary: "List IAAA access requests",
      handler: wrapIaaaLifecycle,
      responseSchema: IaaaAccessRequestsResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/access-request/decision",
      summary: "Decide an IAAA access request",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body and 400s a missing requestId/decision with its own message.
      requestBody: IaaaAccessRequestDecisionBodySchema.partial(),
      responseSchema: IaaaAccessRequestResponseSchema,
    },
    {
      method: "get",
      path: "/api/v2/sec/iaaa/memberships",
      summary: "List IAAA memberships",
      handler: wrapIaaaLifecycle,
      responseSchema: IaaaMembershipsResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/membership/grant",
      summary: "Grant an IAAA membership",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body, enforces no-self-grant + the PDP obligation channel,
      // and 400s an unresolvable login with its own messages. The
      // roleBindings items are presence-free too (slice-5 lesson).
      requestBody: IaaaMembershipMutationBodySchema.partial(),
      responseSchema: IaaaMembershipGrantResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/membership/revoke",
      summary: "Revoke an IAAA membership",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body and 404s an unknown membership with its own message.
      requestBody: IaaaMembershipMutationBodySchema.partial(),
      responseSchema: IaaaMembershipRevokeResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/membership/edit",
      summary: "Edit an IAAA membership",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body and 404s an unknown membership with its own message.
      requestBody: IaaaMembershipMutationBodySchema.partial(),
      responseSchema: IaaaMembershipEditResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/permission/deny",
      summary: "Add an explicit permission denial",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body and 400s a missing permission with its own message.
      requestBody: IaaaPermissionDenialBodySchema.partial(),
      responseSchema: IaaaPermissionDenyResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/permission/clear",
      summary: "Clear an explicit permission denial",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body and 400s a missing permission with its own message.
      requestBody: IaaaPermissionDenialBodySchema.partial(),
      responseSchema: IaaaPermissionClearResponseSchema,
    },
    {
      method: "get",
      path: "/api/v2/sec/iaaa/role-grants",
      summary: "List role grants",
      handler: wrapIaaaLifecycle,
      requestQuery: IaaaRoleGrantsQuerySchema,
      responseSchema: IaaaRoleGrantsResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/role-grants/grant",
      summary: "Grant role binding",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): deprecated alias (#6165); the handler
      // 401s/403s before reading the body and 400s an unresolvable
      // target with its own messages.
      requestBody: IaaaRoleGrantBodySchema.partial(),
      responseSchema: IaaaRoleGrantGrantResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/role-grants/revoke",
      summary: "Revoke role binding",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): deprecated alias (#6165); the handler
      // 401s/403s before reading the body and 404s an unknown
      // membership with its own message.
      requestBody: IaaaRoleGrantRevokeBodySchema.partial(),
      responseSchema: IaaaRoleGrantRevokeResponseSchema,
    },
    {
      method: "get",
      path: "/api/v2/sec/iaaa/logged-in-users",
      summary: "List logged-in principals",
      handler: wrapIaaaLifecycle,
      responseSchema: IaaaLoggedInUsersResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/logged-in-users/revoke",
      summary: "Revoke active logged-in session",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body and 404s an unknown session with its own message.
      requestBody: IaaaLoggedInUsersRevokeBodySchema.partial(),
      responseSchema: IaaaLoggedInUsersRevokeResponseSchema,
    },
    {
      method: "get",
      path: "/api/v2/sec/iaaa/quota-usage",
      summary: "Read caller or tenant quota usage",
      handler: wrapIaaaLifecycle,
      requestQuery: IaaaQuotaUsageQuerySchema,
      responseSchema: IaaaQuotaUsageResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/quota-usage/override",
      summary: "Override tenant quota usage limit",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body and 400s a missing userLogin/windowKind/extraRuns/
      // reason with its own messages.
      requestBody: IaaaQuotaOverrideBodySchema.partial(),
      responseSchema: IaaaQuotaOverrideResponseSchema,
    },
    {
      method: "get",
      path: "/api/v2/sec/iaaa/policy-proposals",
      summary: "List policy proposals",
      handler: wrapIaaaLifecycle,
      responseSchema: IaaaPolicyProposalsResponseSchema,
    },
    {
      method: "get",
      path: "/api/v2/sec/iaaa/policy-proposals/active",
      summary: "Read active policy version",
      handler: wrapIaaaLifecycle,
      responseSchema: IaaaActivePolicyResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/policy-proposals/preview",
      summary: "Preview policy proposal impact",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body; createProposal validates the snapshot structurally
      // with its own 400. The nested snapshot is presence-free too
      // (slice-5 lesson).
      requestBody: IaaaPolicyProposeBodySchema.partial(),
      responseSchema: IaaaPolicyPreviewResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/policy-proposals/propose",
      summary: "Create a policy proposal",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body; createProposal validates the snapshot structurally
      // with its own 400. The nested snapshot is presence-free too
      // (slice-5 lesson).
      requestBody: IaaaPolicyProposeBodySchema.partial(),
      responseSchema: IaaaPolicyProposalResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/policy-proposals/approve",
      summary: "Approve a policy proposal",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body and 404s an unknown proposal with its own message.
      requestBody: IaaaPolicyDecisionBodySchema.partial(),
      responseSchema: IaaaPolicyProposalResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/policy-proposals/reject",
      summary: "Reject a policy proposal",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body and 404s an unknown proposal with its own message.
      requestBody: IaaaPolicyDecisionBodySchema.partial(),
      responseSchema: IaaaPolicyProposalResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/policy-proposals/promote",
      summary: "Promote an approved policy proposal",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body and 404s an unknown proposal with its own message.
      requestBody: IaaaPolicyDecisionBodySchema.partial(),
      responseSchema: IaaaPolicyPromoteResponseSchema,
    },
    {
      method: "get",
      path: "/api/v2/sec/iaaa/bootstrap-proposals",
      summary: "List bootstrap proposals",
      handler: wrapIaaaLifecycle,
      responseSchema: IaaaBootstrapProposalsResponseSchema,
    },
    {
      method: "get",
      path: "/api/v2/sec/iaaa/bootstrap-proposals/current",
      summary: "Read current bootstrap state",
      handler: wrapIaaaLifecycle,
      responseSchema: IaaaBootstrapCurrentResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/bootstrap-proposals/propose",
      summary: "Submit a bootstrap proposal",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body and 400s an action other than add|remove with its
      // own message.
      requestBody: IaaaBootstrapProposeBodySchema.partial(),
      responseSchema: IaaaBootstrapProposalResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/bootstrap-proposals/approve",
      summary: "Approve a bootstrap proposal",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body and 404s an unknown proposal with its own message.
      requestBody: IaaaBootstrapDecisionBodySchema.partial(),
      responseSchema: IaaaBootstrapProposalResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/bootstrap-proposals/reject",
      summary: "Reject a bootstrap proposal",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body and 404s an unknown proposal with its own message.
      requestBody: IaaaBootstrapDecisionBodySchema.partial(),
      responseSchema: IaaaBootstrapProposalResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/bootstrap-proposals/confirm-applied",
      summary: "Confirm bootstrap proposal applied",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body and 404s an unknown proposal with its own message.
      requestBody: IaaaBootstrapDecisionBodySchema.partial(),
      responseSchema: IaaaBootstrapProposalResponseSchema,
    },
    {
      method: "get",
      path: "/api/v2/sec/iaaa/stale-identities",
      summary: "List stale identity records",
      handler: wrapIaaaLifecycle,
      responseSchema: IaaaStaleIdentitiesResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/stale-identities/cleanup",
      summary: "Clean up stale identity records",
      handler: wrapIaaaLifecycle,
      // No requestBody: the mode never comes from the request body
      // (configured mode; unset or invalid fails closed to dry-run).
      responseSchema: IaaaStaleIdentitiesResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/membership-index/repair",
      summary: "Repair membership index",
      handler: wrapIaaaLifecycle,
      // No requestBody: the mode never comes from the request body
      // (GET is always a dry-run report; POST runs in the configured mode).
      responseSchema: IaaaMembershipIndexRepairResponseSchema,
    },
    {
      method: "get",
      path: "/api/v2/sec/iaaa/identity/lookup",
      summary: "Look up canonical identity",
      handler: wrapIaaaLifecycle,
      requestQuery: IaaaIdentityLookupQuerySchema,
      responseSchema: IaaaIdentityLookupResponseSchema,
    },
    {
      method: "get",
      path: "/api/v2/sec/iaaa/identity/profile",
      summary: "Read identity profile",
      handler: wrapIaaaLifecycle,
      requestQuery: IaaaIdentityProfileQuerySchema,
      responseSchema: IaaaIdentityProfileResponseSchema,
    },
    {
      method: "get",
      path: "/api/v2/sec/iaaa/identity-profile/config",
      summary: "Read identity profile configuration",
      handler: wrapIaaaLifecycle,
      responseSchema: IaaaIdentityProfileConfigResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/identity-profile/config",
      summary: "Update identity profile configuration",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): the handler 403s a non-platform
      // caller before reading the body; validateIdpProfileConfig
      // 400s a bad value with its own coded message. DO leg: the
      // config lives in the orchestrator's mas_settings (flagged
      // for Venus's ruling — see the file header).
      requestBody: IaaaIdpProfileConfigSchema.partial(),
      responseSchema: IaaaIdentityProfileConfigResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/deactivate",
      summary: "Self-service deactivate account",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): the handler 401s before reading the
      // body and 400s anything but { confirm: "deactivate" } with its
      // own message.
      requestBody: IaaaDeactivateBodySchema.partial(),
      responseSchema: IaaaDeactivateResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/offboard",
      summary: "Admin offboard principal",
      handler: wrapIaaaLifecycle,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body and 400s a call naming neither internalUserId nor
      // login with its own message.
      requestBody: IaaaOffboardBodySchema.partial(),
      responseSchema: IaaaOffboardResponseSchema,
    },
    {
      method: "get",
      path: "/api/v2/sec/pdp",
      summary: "Evaluate policy decision point (PDP)",
      handler: wrapIaaaLifecycle,
      responseSchema: IaaaPdpResponseSchema,
    },
    {
      method: "get",
      path: "/api/v2/sec/pep",
      summary: "Inspect policy enforcement point (PEP)",
      handler: wrapIaaaLifecycle,
      responseSchema: IaaaPepResponseSchema,
    },
    {
      method: "get",
      path: "/api/v2/sec/pip",
      summary: "Inspect policy information point (PIP)",
      handler: wrapIaaaLifecycle,
      responseSchema: IaaaPipResponseSchema,
    },
    {
      method: "get",
      path: "/api/v2/sec/iaaa/delegations",
      summary: "List active IAAA delegations",
      handler: wrapPlatformAdmin,
      responseSchema: IaaaDelegationsResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/delegations/create",
      summary: "Create an IAAA delegation",
      handler: wrapPlatformAdmin,
      // Verified correction: the declared POST /api/v2/sec/iaaa/delegations
      // was wrong — the handler treats the bare path as list-only
      // and 405s POST. Auth-first (.partial()): the handler 401s/403s
      // before reading the body and 400s a missing delegate with its
      // own message. The nested budget is presence-free too
      // (slice-5 lesson).
      requestBody: IaaaDelegationCreateBodySchema.partial(),
      responseSchema: IaaaDelegationCreateResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/iaaa/delegations/revoke",
      summary: "Revoke an IAAA delegation",
      handler: wrapPlatformAdmin,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body and 404s an unknown delegation with its own message.
      requestBody: IaaaDelegationRevokeBodySchema.partial(),
      responseSchema: IaaaDelegationRevokeResponseSchema,
    },
    {
      method: "get",
      path: "/api/v2/sec/admin/service-user/status",
      summary: "Read service-user status and provisioning checklist",
      handler: wrapPlatformAdmin,
      responseSchema: IaaaServiceUserStatusResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/admin/service-user/provision",
      summary: "Provision the service-user tier",
      handler: wrapPlatformAdmin,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body and 400s an unknown tier with its own message.
      requestBody: IaaaServiceUserProvisionBodySchema.partial(),
      responseSchema: IaaaServiceUserProvisionResponseSchema,
    },
    {
      method: "get",
      path: "/api/v2/sec/admin/service-user/tokens",
      summary: "List service tokens",
      handler: wrapPlatformAdmin,
      responseSchema: IaaaServiceTokensResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/admin/service-user/tokens",
      summary: "Mint a service token",
      handler: wrapPlatformAdmin,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body and 400s an ungrantable role with its own message.
      // The plaintext secret is returned exactly once, by this call.
      requestBody: IaaaServiceTokenMintBodySchema.partial(),
      responseSchema: IaaaServiceTokenSecretResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/admin/service-user/tokens/rotate",
      summary: "Rotate a service token",
      handler: wrapPlatformAdmin,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body and 404s an unknown token with its own message.
      requestBody: IaaaServiceTokenRotateBodySchema.partial(),
      responseSchema: IaaaServiceTokenSecretResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/admin/service-user/tokens/revoke",
      summary: "Revoke a service token",
      handler: wrapPlatformAdmin,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body and 404s an unknown token with its own message.
      requestBody: IaaaServiceTokenRevokeBodySchema.partial(),
      responseSchema: IaaaServiceTokenRevokeResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/admin/service-user/etrade/start",
      summary: "Start service-login E*TRADE authorization",
      handler: wrapPlatformAdmin,
      // No requestBody: the handler reads no body (the start call
      // carries no input; the server resolves the service login).
      responseSchema: IaaaEtradeStartResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/admin/service-user/etrade/verifier",
      summary: "Complete service-login E*TRADE authorization with verifier PIN",
      handler: wrapPlatformAdmin,
      // Auth-first (.partial()): the handler 401s/403s before reading
      // the body and 400s a missing verifier PIN with its own message.
      requestBody: IaaaEtradeVerifierBodySchema.partial(),
      responseSchema: IaaaEtradeVerifierResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/admin/service-user/etrade/revoke",
      summary: "Revoke the service login's stored E*TRADE token",
      handler: wrapPlatformAdmin,
      // No requestBody: the handler reads no body (the server resolves
      // the service login; the owner's token is untouched).
      responseSchema: IaaaEtradeRevokeResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/admin/service-user/revoke",
      summary: "Revoke service-user tier memberships",
      handler: wrapPlatformAdmin,
      // #7780: handler-served since #2681 but previously undeclared.
      // Auth-first (.partial()): presence stays with the handler.
      requestBody: IaaaServiceUserProvisionBodySchema.partial(),
      responseSchema: IaaaServiceUserRevokeResponseSchema,
    },
    {
      method: "get",
      path: "/api/v2/sec/api-keys",
      summary: "List user API keys",
      handler: wrapIaaaLifecycle,
      responseSchema: ApiKeysResponseSchema,
    },
    {
      method: "post",
      path: "/api/v2/sec/api-keys",
      summary: "Mint a new per-user API key",
      handler: wrapIaaaLifecycle,
      requestBody: ApiKeyMintBodySchema.partial(),
      responseSchema: ApiKeyMintResponseSchema,
    },
    {
      method: "delete",
      path: "/api/v2/sec/api-keys/{id}",
      summary: "Revoke a per-user API key",
      handler: wrapIaaaLifecycle,
      // #7780: handler-served but previously undeclared.
      requestParams: z.object({ id: z.string() }),
      responseSchema: ApiKeyRevokeResponseSchema,
    },
  ];

  for (const r of routes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG });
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
