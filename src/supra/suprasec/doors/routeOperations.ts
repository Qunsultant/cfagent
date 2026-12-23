/**
 * SupraSec route operations (#7877, registry completion under
 * #7666; naming #7843): every /api/v2/sec/* route that was
 * HTTP-only is registered here as an operation — immutable
 * operationId, one zod input schema (composed from the exact
 * body/query/params schemas the API registrar already used,
 * auth-first .partial() bodies preserved) + one output schema,
 * and a direct in-process door-handler binding (handlerRef,
 * resolved by doors/operationHandlers.ts; MCP calls the handler
 * function directly, never HTTP, no command/intermediary).
 * Handler refs keep this registry module light: importing the
 * handler graph here would cycle the v2 app/MCP load graph.
 * Access is descriptive for these operations: the handler's own
 * gates (session, tenant/platform admin, PDP, step-up) remain
 * the enforcement, byte-identical on API and MCP — the doors
 * add no gate and remove none. Extracting per-route service
 * functions from the door handlers is the named follow-on;
 * the binding is the seam it will replace, operation by
 * operation, with no consumer change.
 */
import { z } from "@hono/zod-openapi";
import {
  ApiKeyMintBodySchema,
  ApiKeyMintResponseSchema,
  ApiKeyRevokeResponseSchema,
  ApiKeysResponseSchema,
  ETradeAuthStatusResponseSchema,
  ETradeRenewResponseSchema,
  ETradeRequestTokenResponseSchema,
  ETradeRevokeResponseSchema,
  ETradeStartQuerySchema,
  ETradeVerifierBodySchema,
  ETradeVerifierResponseSchema,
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
  IaaaMembershipIndexRepairResponseSchema,
  IaaaMembershipMutationBodySchema,
  IaaaMembershipRevokeResponseSchema,
  IaaaMembershipsResponseSchema,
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
  PublicConnectBodySchema,
  PublicConnectResponseSchema,
  PublicConnectionStatusResponseSchema,
  PublicDisconnectResponseSchema,
  ROUTE_SCHEMAS,
} from "../../../api/v2/domainSchemas";
import type { SupraSecOperation } from "./operations";

type RouteOperationInput = Omit<SupraSecOperation, "inputSchema" | "handler">;

/** One input schema per operation: body + query + params fields. */
function composeInputSchema(op: RouteOperationInput): z.ZodTypeAny {
  const parts = [op.apiRequest?.body, op.apiRequest?.query, op.apiRequest?.params]
    .filter((s): s is z.ZodTypeAny => Boolean(s));
  if (parts.length === 0) return z.object({}).strict();
  if (parts.length === 1) return parts[0];
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const part of parts) {
    const partShape = (part as { shape?: Record<string, z.ZodTypeAny> }).shape;
    if (!partShape) return parts.reduce((acc, p) => acc.and(p));
    Object.assign(shape, partShape);
  }
  return z.object(shape);
}

type RouteOperationIdentity = Omit<
  RouteOperationInput,
  "apiRequest" | "outputSchema"
>;
type RouteOperationSchemas = Pick<
  RouteOperationInput,
  "apiRequest" | "outputSchema"
>;

function routeOp(
  identity: RouteOperationIdentity,
  defineSchemas: () => RouteOperationSchemas,
): SupraSecOperation {
  // Lazy schema resolution: this registry sits in an import
  // cycle (domainSchemas -> routeSchemas -> capability doors ->
  // operations -> here), so schema consts may be uninitialized
  // when this module first evaluates depending on entry point
  // (shard failure 2026-12-17: ROUTE_SCHEMAS undefined at load
  // via a catalog-test entry point). Identity is static;
  // schemas resolve on first access, after load completes.
  let resolved: RouteOperationSchemas | undefined;
  let input: z.ZodTypeAny | undefined;
  const resolve = () => (resolved ??= defineSchemas());
  const op = { ...identity } as SupraSecOperation;
  Object.defineProperties(op, {
    apiRequest: { enumerable: true, get: () => resolve().apiRequest },
    outputSchema: { enumerable: true, get: () => resolve().outputSchema },
    inputSchema: {
      enumerable: true,
      get: () =>
        (input ??= composeInputSchema({ ...identity, ...resolve() })),
    },
  });
  return op;
}

export const SUPRASEC_ROUTE_OPERATIONS: readonly SupraSecOperation[] = [
  routeOp({ operationId: "suprasec:op:get-iaaa-overview", name: "iaaa/overview.get", method: "get", description: "Caller identity overview, memberships, genesis, and recent audit events", access: "handler-gated", handlerRef: "auth-me", registrar: "iaaa" }, () => ({ apiRequest: {}, outputSchema: ROUTE_SCHEMAS.IaaaOverviewResponse as unknown as z.ZodTypeAny })),
  routeOp({ operationId: "suprasec:op:governed-seed-halt", name: "governance/seed-halt.seed-halt", method: "post", description: "Seed governance halt cutover state", access: "handler-gated", handlerRef: "auth-me", registrar: "iaaa" }, () => ({ apiRequest: {}, outputSchema: GovernanceSeedHaltResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-access-request-create", name: "iaaa/access-request.create", method: "post", description: "Submit an IAAA access request", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaAccessRequestBodySchema.partial() }, outputSchema: IaaaAccessRequestResponseSchema })),
  routeOp({ operationId: "suprasec:op:get-iaaa-access-requests", name: "iaaa/access-requests.get", method: "get", description: "List IAAA access requests", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: {}, outputSchema: IaaaAccessRequestsResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-access-request-decision", name: "iaaa/access-request/decision.decision", method: "post", description: "Decide an IAAA access request", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaAccessRequestDecisionBodySchema.partial() }, outputSchema: IaaaAccessRequestResponseSchema })),
  routeOp({ operationId: "suprasec:op:get-iaaa-memberships", name: "iaaa/memberships.get", method: "get", description: "List IAAA memberships", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: {}, outputSchema: IaaaMembershipsResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-membership-grant", name: "iaaa/membership/grant.grant", method: "post", description: "Grant an IAAA membership", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaMembershipMutationBodySchema.partial() }, outputSchema: IaaaMembershipGrantResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-membership-revoke", name: "iaaa/membership/revoke.revoke", method: "post", description: "Revoke an IAAA membership", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaMembershipMutationBodySchema.partial() }, outputSchema: IaaaMembershipRevokeResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-membership-edit", name: "iaaa/membership/edit.edit", method: "post", description: "Edit an IAAA membership", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaMembershipMutationBodySchema.partial() }, outputSchema: IaaaMembershipEditResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-permission-deny", name: "iaaa/permission/deny.deny", method: "post", description: "Add an explicit permission denial", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaPermissionDenialBodySchema.partial() }, outputSchema: IaaaPermissionDenyResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-permission-clear", name: "iaaa/permission/clear.clear", method: "post", description: "Clear an explicit permission denial", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaPermissionDenialBodySchema.partial() }, outputSchema: IaaaPermissionClearResponseSchema })),
  routeOp({ operationId: "suprasec:op:get-iaaa-role-grants", name: "iaaa/role-grants.get", method: "get", description: "List role grants", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { query: IaaaRoleGrantsQuerySchema }, outputSchema: IaaaRoleGrantsResponseSchema })),
  routeOp({ operationId: "suprasec:op:get-iaaa-logged-in-users", name: "iaaa/logged-in-users.get", method: "get", description: "List logged-in principals", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: {}, outputSchema: IaaaLoggedInUsersResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-logged-in-users-revoke", name: "iaaa/logged-in-users/revoke.revoke", method: "post", description: "Revoke active logged-in session", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaLoggedInUsersRevokeBodySchema.partial() }, outputSchema: IaaaLoggedInUsersRevokeResponseSchema })),
  routeOp({ operationId: "suprasec:op:get-iaaa-quota-usage", name: "iaaa/quota-usage.get", method: "get", description: "Read caller or tenant quota usage", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { query: IaaaQuotaUsageQuerySchema }, outputSchema: IaaaQuotaUsageResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-quota-usage-override", name: "iaaa/quota-usage/override.override", method: "post", description: "Override tenant quota usage limit", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaQuotaOverrideBodySchema.partial() }, outputSchema: IaaaQuotaOverrideResponseSchema })),
  routeOp({ operationId: "suprasec:op:get-iaaa-policy-proposals", name: "iaaa/policy-proposals.get", method: "get", description: "List policy proposals", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: {}, outputSchema: IaaaPolicyProposalsResponseSchema })),
  routeOp({ operationId: "suprasec:op:get-iaaa-policy-proposals-active", name: "iaaa/policy-proposals/active.get", method: "get", description: "Read active policy version", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: {}, outputSchema: IaaaActivePolicyResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-policy-proposals-preview", name: "iaaa/policy-proposals/preview.preview", method: "post", description: "Preview policy proposal impact", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaPolicyProposeBodySchema.partial() }, outputSchema: IaaaPolicyPreviewResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-policy-proposals-propose", name: "iaaa/policy-proposals/propose.propose", method: "post", description: "Create a policy proposal", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaPolicyProposeBodySchema.partial() }, outputSchema: IaaaPolicyProposalResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-policy-proposals-approve", name: "iaaa/policy-proposals/approve.approve", method: "post", description: "Approve a policy proposal", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaPolicyDecisionBodySchema.partial() }, outputSchema: IaaaPolicyProposalResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-policy-proposals-reject", name: "iaaa/policy-proposals/reject.reject", method: "post", description: "Reject a policy proposal", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaPolicyDecisionBodySchema.partial() }, outputSchema: IaaaPolicyProposalResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-policy-proposals-promote", name: "iaaa/policy-proposals/promote.promote", method: "post", description: "Promote an approved policy proposal", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaPolicyDecisionBodySchema.partial() }, outputSchema: IaaaPolicyPromoteResponseSchema })),
  routeOp({ operationId: "suprasec:op:get-iaaa-bootstrap-proposals", name: "iaaa/bootstrap-proposals.get", method: "get", description: "List bootstrap proposals", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: {}, outputSchema: IaaaBootstrapProposalsResponseSchema })),
  routeOp({ operationId: "suprasec:op:get-iaaa-bootstrap-proposals-current", name: "iaaa/bootstrap-proposals/current.get", method: "get", description: "Read current bootstrap state", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: {}, outputSchema: IaaaBootstrapCurrentResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-bootstrap-proposals-propose", name: "iaaa/bootstrap-proposals/propose.propose", method: "post", description: "Submit a bootstrap proposal", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaBootstrapProposeBodySchema.partial() }, outputSchema: IaaaBootstrapProposalResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-bootstrap-proposals-approve", name: "iaaa/bootstrap-proposals/approve.approve", method: "post", description: "Approve a bootstrap proposal", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaBootstrapDecisionBodySchema.partial() }, outputSchema: IaaaBootstrapProposalResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-bootstrap-proposals-reject", name: "iaaa/bootstrap-proposals/reject.reject", method: "post", description: "Reject a bootstrap proposal", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaBootstrapDecisionBodySchema.partial() }, outputSchema: IaaaBootstrapProposalResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-bootstrap-proposals-confirm-applied", name: "iaaa/bootstrap-proposals/confirm-applied.confirm-applied", method: "post", description: "Confirm bootstrap proposal applied", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaBootstrapDecisionBodySchema.partial() }, outputSchema: IaaaBootstrapProposalResponseSchema })),
  routeOp({ operationId: "suprasec:op:get-iaaa-stale-identities", name: "iaaa/stale-identities.get", method: "get", description: "List stale identity records", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: {}, outputSchema: IaaaStaleIdentitiesResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-stale-identities-cleanup", name: "iaaa/stale-identities/cleanup.cleanup", method: "post", description: "Clean up stale identity records", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: {}, outputSchema: IaaaStaleIdentitiesResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-membership-index-repair", name: "iaaa/membership-index/repair.repair", method: "post", description: "Repair membership index", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: {}, outputSchema: IaaaMembershipIndexRepairResponseSchema })),
  routeOp({ operationId: "suprasec:op:get-iaaa-identity-lookup", name: "iaaa/identity/lookup.get", method: "get", description: "Look up canonical identity", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { query: IaaaIdentityLookupQuerySchema }, outputSchema: IaaaIdentityLookupResponseSchema })),
  routeOp({ operationId: "suprasec:op:get-iaaa-identity-profile", name: "iaaa/identity/profile.get", method: "get", description: "Read identity profile", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { query: IaaaIdentityProfileQuerySchema }, outputSchema: IaaaIdentityProfileResponseSchema })),
  routeOp({ operationId: "suprasec:op:get-iaaa-identity-profile-config", name: "iaaa/identity-profile/config.get", method: "get", description: "Read identity profile configuration", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: {}, outputSchema: IaaaIdentityProfileConfigResponseSchema })),
  routeOp({ operationId: "suprasec:op:write-iaaa-identity-profile-config", name: "iaaa/identity-profile/config.write", method: "post", description: "Update identity profile configuration", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaIdpProfileConfigSchema.partial() }, outputSchema: IaaaIdentityProfileConfigResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-deactivate", name: "iaaa/deactivate.deactivate", method: "post", description: "Self-service deactivate account", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaDeactivateBodySchema.partial() }, outputSchema: IaaaDeactivateResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-offboard", name: "iaaa/offboard.offboard", method: "post", description: "Admin offboard principal", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaOffboardBodySchema.partial() }, outputSchema: IaaaOffboardResponseSchema })),
  routeOp({ operationId: "suprasec:op:get-pdp", name: "pdp.get", method: "get", description: "Evaluate policy decision point (PDP)", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: {}, outputSchema: IaaaPdpResponseSchema })),
  routeOp({ operationId: "suprasec:op:get-pep", name: "pep.get", method: "get", description: "Inspect policy enforcement point (PEP)", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: {}, outputSchema: IaaaPepResponseSchema })),
  routeOp({ operationId: "suprasec:op:get-pip", name: "pip.get", method: "get", description: "Inspect policy information point (PIP)", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: {}, outputSchema: IaaaPipResponseSchema })),
  routeOp({ operationId: "suprasec:op:get-iaaa-delegations", name: "iaaa/delegations.get", method: "get", description: "List active IAAA delegations", access: "handler-gated", handlerRef: "platform-admin", registrar: "iaaa" }, () => ({ apiRequest: {}, outputSchema: IaaaDelegationsResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-delegations-create", name: "iaaa/delegations/create.create", method: "post", description: "Create an IAAA delegation", access: "handler-gated", handlerRef: "platform-admin", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaDelegationCreateBodySchema.partial() }, outputSchema: IaaaDelegationCreateResponseSchema })),
  routeOp({ operationId: "suprasec:op:iaaa-delegations-revoke", name: "iaaa/delegations/revoke.revoke", method: "post", description: "Revoke an IAAA delegation", access: "handler-gated", handlerRef: "platform-admin", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaDelegationRevokeBodySchema.partial() }, outputSchema: IaaaDelegationRevokeResponseSchema })),
  routeOp({ operationId: "suprasec:op:get-admin-service-user-status", name: "admin/service-user/status.get", method: "get", description: "Read service-user status and provisioning checklist", access: "platform-admin", handlerRef: "platform-admin", registrar: "iaaa" }, () => ({ apiRequest: {}, outputSchema: IaaaServiceUserStatusResponseSchema })),
  routeOp({ operationId: "suprasec:op:admin-service-user-provision", name: "admin/service-user/provision.provision", method: "post", description: "Provision the service-user tier", access: "platform-admin", handlerRef: "platform-admin", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaServiceUserProvisionBodySchema.partial() }, outputSchema: IaaaServiceUserProvisionResponseSchema })),
  routeOp({ operationId: "suprasec:op:get-admin-service-user-tokens", name: "admin/service-user/tokens.get", method: "get", description: "List service tokens", access: "platform-admin", handlerRef: "platform-admin", registrar: "iaaa" }, () => ({ apiRequest: {}, outputSchema: IaaaServiceTokensResponseSchema })),
  routeOp({ operationId: "suprasec:op:admin-service-user-tokens-create", name: "admin/service-user/tokens.create", method: "post", description: "Mint a service token", access: "platform-admin", handlerRef: "platform-admin", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaServiceTokenMintBodySchema.partial() }, outputSchema: IaaaServiceTokenSecretResponseSchema })),
  routeOp({ operationId: "suprasec:op:admin-service-user-tokens-rotate", name: "admin/service-user/tokens/rotate.rotate", method: "post", description: "Rotate a service token", access: "platform-admin", handlerRef: "platform-admin", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaServiceTokenRotateBodySchema.partial() }, outputSchema: IaaaServiceTokenSecretResponseSchema })),
  routeOp({ operationId: "suprasec:op:admin-service-user-tokens-revoke", name: "admin/service-user/tokens/revoke.revoke", method: "post", description: "Revoke a service token", access: "platform-admin", handlerRef: "platform-admin", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaServiceTokenRevokeBodySchema.partial() }, outputSchema: IaaaServiceTokenRevokeResponseSchema })),
  routeOp({ operationId: "suprasec:op:admin-service-user-etrade-start", name: "admin/service-user/etrade/start.start", method: "post", description: "Start service-login E*TRADE authorization", access: "platform-admin", handlerRef: "platform-admin", registrar: "iaaa" }, () => ({ apiRequest: {}, outputSchema: IaaaEtradeStartResponseSchema })),
  routeOp({ operationId: "suprasec:op:admin-service-user-etrade-verifier", name: "admin/service-user/etrade/verifier.verifier", method: "post", description: "Complete service-login E*TRADE authorization with verifier PIN", access: "platform-admin", handlerRef: "platform-admin", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaEtradeVerifierBodySchema.partial() }, outputSchema: IaaaEtradeVerifierResponseSchema })),
  routeOp({ operationId: "suprasec:op:admin-service-user-etrade-revoke", name: "admin/service-user/etrade/revoke.revoke", method: "post", description: "Revoke the service login's stored E*TRADE token", access: "platform-admin", handlerRef: "platform-admin", registrar: "iaaa" }, () => ({ apiRequest: {}, outputSchema: IaaaEtradeRevokeResponseSchema })),
  routeOp({ operationId: "suprasec:op:admin-service-user-revoke", name: "admin/service-user/revoke.revoke", method: "post", description: "Revoke service-user tier memberships", access: "platform-admin", handlerRef: "platform-admin", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaServiceUserProvisionBodySchema.partial() }, outputSchema: IaaaServiceUserRevokeResponseSchema })),
  routeOp({ operationId: "suprasec:op:get-api-keys", name: "api-keys.get", method: "get", description: "List user API keys", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: {}, outputSchema: ApiKeysResponseSchema })),
  routeOp({ operationId: "suprasec:op:api-keys-create", name: "api-keys.create", method: "post", description: "Mint a new per-user API key", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: ApiKeyMintBodySchema.partial() }, outputSchema: ApiKeyMintResponseSchema })),
  routeOp({ operationId: "suprasec:op:api-keys-id-delete", name: "api-keys/{id}.delete", method: "delete", description: "Revoke a per-user API key", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { params: z.object({ id: z.string() }) }, outputSchema: ApiKeyRevokeResponseSchema })),
  routeOp({ operationId: "suprasec:op:public-connect", name: "public/connect.connect", method: "post", description: "Connect public API provider", access: "handler-gated", handlerRef: "auth-login", registrar: "auth-public" }, () => ({ apiRequest: { body: PublicConnectBodySchema }, outputSchema: PublicConnectResponseSchema })),
  routeOp({ operationId: "suprasec:op:get-public-status", name: "public/status.get", method: "get", description: "Read public provider connection status", access: "handler-gated", handlerRef: "auth-login", registrar: "auth-public" }, () => ({ apiRequest: {}, outputSchema: PublicConnectionStatusResponseSchema })),
  routeOp({ operationId: "suprasec:op:public-disconnect", name: "public/disconnect.disconnect", method: "post", description: "Disconnect public provider", access: "handler-gated", handlerRef: "auth-login", registrar: "auth-public" }, () => ({ apiRequest: {}, outputSchema: PublicDisconnectResponseSchema })),
  routeOp({ operationId: "suprasec:op:etrade-oauth-start", name: "etrade/oauth/start.start", method: "get", description: "Begin E*TRADE OAuth flow (API)", access: "handler-gated", handlerRef: "auth-login", registrar: "auth-public" }, () => ({ apiRequest: { query: ETradeStartQuerySchema }, outputSchema: ETradeRequestTokenResponseSchema })),
  routeOp({ operationId: "suprasec:op:get-etrade-oauth-status", name: "etrade/oauth/status.get", method: "get", description: "Read E*TRADE OAuth connection status", access: "handler-gated", handlerRef: "auth-login", registrar: "auth-public" }, () => ({ apiRequest: {}, outputSchema: ETradeAuthStatusResponseSchema })),
  routeOp({ operationId: "suprasec:op:etrade-oauth-verifier", name: "etrade/oauth/verifier.verifier", method: "post", description: "Submit E*TRADE OAuth verifier code", access: "handler-gated", handlerRef: "auth-login", registrar: "auth-public" }, () => ({ apiRequest: { body: ETradeVerifierBodySchema }, outputSchema: ETradeVerifierResponseSchema })),
  routeOp({ operationId: "suprasec:op:etrade-oauth-renew", name: "etrade/oauth/renew.renew", method: "post", description: "Renew E*TRADE OAuth access token", access: "handler-gated", handlerRef: "auth-login", registrar: "auth-public" }, () => ({ apiRequest: {}, outputSchema: ETradeRenewResponseSchema })),
  routeOp({ operationId: "suprasec:op:etrade-oauth-revoke", name: "etrade/oauth/revoke.revoke", method: "post", description: "Revoke E*TRADE OAuth session token", access: "handler-gated", handlerRef: "auth-login", registrar: "auth-public" }, () => ({ apiRequest: {}, outputSchema: ETradeRevokeResponseSchema })),
];

/**
 * Named exclusions (#7877): sec routes that are deliberately
 * NOT operations. They keep serving on the API exactly as
 * before (the registrar registers them from this list) and
 * have no MCP tool. Parity pin: every /api/v2/sec/* route is
 * a registered operation or listed here with its reason.
 */
export interface SupraSecExcludedRoute {
  method: "get" | "post" | "delete";
  path: string;
  reason: string;
  operation: SupraSecOperation;
}

const DEPRECATED_ALIAS_REASON =
  "Deprecated alias (#6165): superseded by POST /api/v2/sec/iaaa/membership/grant|revoke; registering it would perpetuate a legacy alias (no aliases rule). Route keeps serving until #6165 removal; no MCP tool.";

export const SUPRASEC_EXCLUDED_SEC_ROUTES: readonly SupraSecExcludedRoute[] = [
  { method: "post", path: "/api/v2/sec/iaaa/role-grants/grant", reason: DEPRECATED_ALIAS_REASON, operation: routeOp({ operationId: "suprasec:op:iaaa-role-grants-grant", name: "iaaa/role-grants/grant.grant", method: "post", description: "Grant role binding", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaRoleGrantBodySchema.partial() }, outputSchema: IaaaRoleGrantGrantResponseSchema })) },
  { method: "post", path: "/api/v2/sec/iaaa/role-grants/revoke", reason: DEPRECATED_ALIAS_REASON, operation: routeOp({ operationId: "suprasec:op:iaaa-role-grants-revoke", name: "iaaa/role-grants/revoke.revoke", method: "post", description: "Revoke role binding", access: "handler-gated", handlerRef: "auth-iaaa", registrar: "iaaa" }, () => ({ apiRequest: { body: IaaaRoleGrantRevokeBodySchema.partial() }, outputSchema: IaaaRoleGrantRevokeResponseSchema })) },
];
